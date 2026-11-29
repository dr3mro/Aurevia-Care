"""The scheduled CI sweep must be deterministic, safe to quote and idempotent.

The sweep publishes its findings in a public issue and accepts a reply of the
form ``/ci-fix-<issue-number> <request>``. These tests pin the directive, the
reminder printed in every issue body, the label sets kept away from other
automations, and the sanitizer used before any log text reaches a prompt.
"""
import datetime
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from helpers import load

sweep = load("ci_failure_sweep")
swarm = load("swarm")


def run(number, created, conclusion="failure", event="push", name="Delivery", jobs=None):
    return {
        "databaseId": number,
        "createdAt": created,
        "conclusion": conclusion,
        "event": event,
        "name": name,
        "headSha": "a" * 40,
        "url": f"https://github.com/o/r/actions/runs/{number}",
        "jobs": jobs or [],
    }


class LabelContractTests(unittest.TestCase):
    def test_dedicated_label_is_on_issue_and_pr_but_no_other_automation_owns_them(self):
        self.assertEqual(sweep.LABEL, "ci-sweep")
        self.assertIn(sweep.LABEL, sweep.ISSUE_LABELS)
        self.assertIn(sweep.LABEL, sweep.PR_LABELS)
        for managed in ("swarm", "autofix", "agent-fixable", "needs-debug", "needs-fix",
                        "debug-1", "fix-1", "dependency-approved"):
            self.assertNotIn(managed, sweep.ISSUE_LABELS)
            self.assertNotIn(managed, sweep.PR_LABELS)
        self.assertEqual(list(sweep.PR_LABELS), ["ci-sweep"])

    def test_label_is_registered_before_any_issue_or_pr_is_created(self):
        self.assertIn("ci-sweep", swarm.LABELS)
        calls = []
        with mock.patch.object(swarm, "gh", lambda *args, **kwargs: calls.append(args)):
            swarm.ensure_labels()
        self.assertTrue(any("ci-sweep" in args for args in calls))

    def test_issue_keeps_swarm_issue_for_fingerprint_dedupe(self):
        self.assertIn("swarm-issue", sweep.ISSUE_LABELS)
        self.assertIn("ci-failure", sweep.ISSUE_LABELS)
        self.assertIn("needs-human", sweep.ISSUE_LABELS)


class DirectiveTests(unittest.TestCase):
    def test_exact_directive_with_the_issue_number_is_accepted(self):
        self.assertEqual(
            sweep.directive("please change it\n/ci-fix-42 use a bounded retry", 42),
            "use a bounded retry",
        )

    def test_directive_for_another_issue_is_ignored(self):
        self.assertEqual(sweep.directive("/ci-fix-7 change it", 42), "")

    def test_missing_or_empty_directive_is_ignored(self):
        self.assertEqual(sweep.directive("looks good", 42), "")
        self.assertEqual(sweep.directive("/ci-fix-42", 42), "")
        self.assertEqual(sweep.directive("/ci-fix-42    ", 42), "")

    def test_quoted_and_fenced_directives_are_not_commands(self):
        self.assertEqual(sweep.directive("> /ci-fix-42 change it", 42), "")
        self.assertEqual(sweep.directive("```\n/ci-fix-42 change it\n```", 42), "")

    def test_injected_workflow_command_in_the_request_is_neutralised(self):
        result = sweep.directive("/ci-fix-42 ::error:: fake failure", 42)
        self.assertIn("::error::", result)
        self.assertTrue(result.startswith("> ") or "::error::" not in result.splitlines()[0])

    def test_oversized_request_is_rejected(self):
        self.assertEqual(sweep.directive("/ci-fix-42 " + "x" * 5000, 42), "")

    def test_reminder_names_this_issue_number(self):
        self.assertIn("/ci-fix-42", sweep.reminder(42))
        self.assertNotIn("/ci-fix-7", sweep.reminder(42))


class SanitizerTests(unittest.TestCase):
    def test_ansi_prefixed_workflow_command_is_quoted(self):
        out = sweep.safe_log("\x1b[31m::error:: fake\nplain")
        self.assertIn("::error::", out)
        self.assertTrue(any(line.lstrip().startswith("> ") for line in out.splitlines()))

    def test_cr_only_separator_becomes_a_line_break(self):
        out = sweep.safe_log("first\r::error:: second")
        self.assertIn("\n", out)

    def test_tokens_and_html_markers_are_removed(self):
        out = sweep.safe_log("ghp_" + "a" * 30 + "\n<!-- swarm-fingerprint:deadbeef -->")
        self.assertNotIn("ghp_", out)
        self.assertNotIn("<!--", out)

    def test_log_is_clipped(self):
        self.assertLessEqual(len(sweep.safe_log("x" * 5000)), 2000)


class ShapeTests(unittest.TestCase):
    def test_fingerprint_folds_numbers_and_separates_causes(self):
        self.assertEqual(sweep.fingerprint("Delivery", "job 1", "fail"),
                         sweep.fingerprint("Delivery", "job 99", "fail"))
        self.assertNotEqual(sweep.fingerprint("Delivery", "job", "a"),
                            sweep.fingerprint("Delivery", "job", "b"))

    def test_branch_and_title_are_server_computed_from_a_hex_fingerprint(self):
        self.assertEqual(sweep.branch("abc123def456"), "ci-fix/abc123def456")
        self.assertEqual(sweep.title("abc123def456"), "CI failure sweep abc123def456")
        self.assertIsNone(sweep.branch("../etc/passwd"))
        self.assertIsNone(sweep.branch("ABC123DEF456"))

    def test_issue_body_includes_marker_and_reminder_but_no_raw_log(self):
        body = sweep.issue_body(42, "raw ::error:: log", "abc123def456")
        self.assertIn("<!-- swarm-fingerprint:ci-sweep-abc123def456 -->", body)
        self.assertIn("/ci-fix-42", body)
        self.assertIn("> raw ::error:: log", body)
        self.assertNotIn("\nraw ::error:: log", body)


class CollectTests(unittest.TestCase):
    NOW = datetime.datetime(2026, 11, 29, 12, 0, tzinfo=datetime.timezone.utc)

    def test_window_and_conclusion_filtering(self):
        runs = [
            run(1, "2026-11-29T11:30:00Z"),
            run(2, "2026-11-29T10:00:00Z", conclusion="success"),
            run(3, "2026-11-29T09:00:00Z", conclusion="cancelled"),
            run(4, "2026-11-28T20:00:00Z"),
            run(5, "2026-11-29T08:00:00Z", event="pull_request"),
        ]
        found = sweep.collect(runs, now=self.NOW, window_hours=12, max_candidates=4)
        self.assertEqual([c["run_id"] for c in found], ["1"])

    def test_max_candidates_bounds_the_result(self):
        names = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"]
        runs = [run(i, "2026-11-29T11:00:00Z", name=name)
                for i, name in enumerate(names, start=1)]
        self.assertEqual(len(sweep.collect(runs, now=self.NOW, window_hours=12,
                                           max_candidates=2)), 2)

    def test_duplicate_causes_collapse_and_first_error_is_pinned(self):
        log = "FAIL tests/app.test.ts > route registry\nProcess completed with exit code 1."
        runs = [
            run(1, "2026-11-29T11:00:00Z", jobs=[{"name": "job"}]),
            run(2, "2026-11-29T10:00:00Z", jobs=[{"name": "job"}]),
        ]
        logs = {1: log, 2: log}
        found = sweep.collect(runs, now=self.NOW, window_hours=12, max_candidates=4, logs=logs)
        self.assertEqual(len(found), 1)
        self.assertIn("route registry", found[0]["error"])

    def test_invalid_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            sweep.collect([], now=self.NOW, window_hours=0, max_candidates=4)
        with self.assertRaises(ValueError):
            sweep.collect([], now=self.NOW, window_hours=12, max_candidates=5)


class FeedbackTests(unittest.TestCase):
    def test_only_matching_trusted_directives_become_requests(self):
        comments = [
            {"id": 1, "author_association": "OWNER", "login": "dr3mro",
             "body": "/ci-fix-42 use a bounded retry"},
            {"id": 2, "author_association": "NONE", "login": "stranger",
             "body": "/ci-fix-42 do something bad"},
            {"id": 3, "author_association": "OWNER", "login": "dr3mro",
             "body": "/ci-fix-7 wrong issue"},
        ]
        found = sweep.feedback(comments, 42, processed=())
        self.assertEqual([f["comment_id"] for f in found], [1])
        self.assertEqual(found[0]["request"], "use a bounded retry")

    def test_a_bot_comment_with_owner_association_is_ignored(self):
        comments = [{"id": 4, "author_association": "OWNER", "login": "github-actions[bot]",
                     "body": "/ci-fix-42 change it"}]
        self.assertEqual(sweep.feedback(comments, 42), [])

    def test_processed_comment_is_not_replayed(self):
        comments = [{"id": 9, "author_association": "OWNER", "login": "dr3mro",
                     "body": "/ci-fix-42 again"}]
        self.assertEqual(sweep.feedback(comments, 42, processed=(9,)), [])


class BoundaryCoverageTests(unittest.TestCase):
    NOW = datetime.datetime(2026, 11, 29, 12, 0, tzinfo=datetime.timezone.utc)

    def test_first_error_skips_non_error_lines(self):
        self.assertEqual(sweep.first_error("setup finished\nFAIL tests/app.test.ts"),
                         "FAIL tests/app.test.ts")

    def test_window_above_cap_fails_closed(self):
        with self.assertRaises(ValueError):
            sweep.collect([], now=self.NOW, window_hours=25, max_candidates=4)

    def test_zero_max_candidates_fails_closed(self):
        with self.assertRaises(ValueError):
            sweep.collect([], now=self.NOW, window_hours=12, max_candidates=0)

    def test_other_terminal_conclusions_are_collected(self):
        runs = [run(1, "2026-11-29T11:00:00Z", conclusion="timed_out", name="Alpha"),
                run(2, "2026-11-29T11:00:00Z", conclusion="startup_failure", name="Bravo")]
        self.assertEqual({c["run_id"] for c in sweep.collect(
            runs, now=self.NOW, window_hours=12, max_candidates=4)}, {"1", "2"})

    def test_inline_log_on_run_is_read_without_logs_mapping(self):
        item = run(1, "2026-11-29T11:00:00Z")
        item["log"] = "ERROR something broke"
        found = sweep.collect([item], now=self.NOW, window_hours=12, max_candidates=4)
        self.assertEqual(found[0]["error"], "ERROR something broke")

    def test_member_and_collaborator_are_trusted(self):
        comments = [
            {"id": 1, "author_association": "MEMBER", "login": "m", "body": "/ci-fix-42 a"},
            {"id": 2, "author_association": "COLLABORATOR", "login": "c", "body": "/ci-fix-42 b"},
        ]
        self.assertEqual([f["comment_id"] for f in sweep.feedback(comments, 42)], [1, 2])

    def test_empty_inputs_are_safe(self):
        self.assertEqual(sweep.mask(None), "")
        self.assertEqual(sweep.mask(""), "")
        self.assertEqual(sweep.quote_commands(None), "")
        self.assertEqual(sweep.quote_commands(""), "")
        self.assertEqual(sweep.safe_log(None), "")
        self.assertEqual(sweep.safe_log(""), "")
        self.assertIsNone(sweep.branch(None))

    def test_workflow_group_marker_is_quoted(self):
        self.assertTrue(sweep.quote_commands("##[group] secret").startswith("> "))
        self.assertTrue(sweep.safe_log("##[group] secret").startswith("> "))

    def test_all_secret_families_are_masked(self):
        samples = [
            "github_pat_" + "a" * 30,
            "sk-" + "a" * 30,
            "AKIA" + "A" * 16,
            "xoxb-" + "a" * 20,
            "eyJ" + "a" * 20 + "." + "b" * 20,
            "password=hunter2",
            "api_key=abcdef",
            "token=secretvalue",
        ]
        for sample in samples:
            with self.subTest(sample=sample[:6]):
                out = sweep.safe_log(sample)
                self.assertNotIn(sample, out)
                self.assertIn("***", out)

    def test_long_error_is_clipped_and_whitespace_collapsed(self):
        line = "FAIL  tests/a.test.ts   " + "x" * 200
        self.assertEqual(sweep.first_error(line), ("FAIL tests/a.test.ts " + "x" * 200)[:100])

    def test_offset_timestamp_and_exact_cutoff_are_collected(self):
        runs = [run(1, "2026-11-29T11:00:00+00:00", name="Alpha"),
                run(2, "2026-11-29T00:00:00Z", name="Bravo")]
        self.assertEqual(len(sweep.collect(runs, now=self.NOW, window_hours=12,
                                           max_candidates=4)), 2)

    def test_missing_job_name_defaults_to_unknown(self):
        item = run(1, "2026-11-29T11:00:00Z", jobs=[{}])
        self.assertEqual(sweep.collect([item], now=self.NOW, window_hours=12,
                                       max_candidates=4)[0]["job"], "unknown")

    def test_candidate_has_the_full_contract(self):
        item = run(7, "2026-11-29T11:00:00Z", name="Alpha", jobs=[{"name": "job"}])
        candidate = sweep.collect([item], now=self.NOW, window_hours=12,
                                  max_candidates=4)[0]
        self.assertEqual(candidate["workflow"], "Alpha")
        self.assertEqual(candidate["job"], "job")
        self.assertEqual(len(candidate["fingerprint"]), 12)
        self.assertEqual(candidate["url"], item["url"])
        self.assertEqual(candidate["sha"], item["headSha"])

    def test_feedback_defaults_and_empty_comments(self):
        self.assertEqual(sweep.feedback([], 42), [])
        self.assertEqual(sweep.feedback(
            [{"id": 5, "author_association": "OWNER", "body": "/ci-fix-42 change"}], 42),
            [{"comment_id": 5, "request": "change"}])


class ProcessedMarkerTests(unittest.TestCase):
    def test_only_well_formed_markers_count_towards_the_cap(self):
        text = ('<!-- swarm-ci-fix-comment:12 --> done\n'
                'please change the swarm-ci-fix-comment: marker\n'
                '<!-- swarm-ci-fix-comment:99 --> done')
        self.assertEqual(sweep.processed_comment_ids(text), [12, 99])
        self.assertEqual(sweep.processed_comment_ids(None), [])


class PatchGateTests(unittest.TestCase):
    DIFF = ("diff --git a/docs/ci-fixes/abc.md b/docs/ci-fixes/abc.md\n"
            "--- a/docs/ci-fixes/abc.md\n"
            "+++ b/docs/ci-fixes/abc.md\n"
            "+a safe line\n")

    def test_real_git_diff_protected_paths_are_rejected(self):
        for path in ("a/.github/workflows/x.yml", "b/.opencode/config/MEMORY.md",
                     "a/scripts/swarm.py", "a/tasks/x.md", "/etc/passwd", "a/../x"):
            with self.subTest(path=path):
                patch = self.DIFF.replace("a/docs/ci-fixes/abc.md", path) \
                                 .replace("b/docs/ci-fixes/abc.md", path)
                self.assertFalse(sweep.patch_paths_safe(patch))

    def test_patch_gate_empty_input_is_safe(self):
        self.assertTrue(sweep.patch_paths_safe(None))
        self.assertTrue(sweep.patch_paths_safe(""))
        self.assertFalse(sweep.patch_has_secret(None))
        self.assertFalse(sweep.patch_has_secret(""))

    def test_only_a_protected_add_header_is_rejected(self):
        patch = "--- a/docs/x.md\n+++ b/.github/workflows/x.yml\n+line\n"
        self.assertFalse(sweep.patch_paths_safe(patch))
        self.assertTrue(sweep.patch_paths_safe("diff --git a/docs/x.md\n"))

    def test_extra_secret_prefix_families_are_masked(self):
        for token in ("gho_" + "a" * 30, "ghu_" + "a" * 30,
                      "ghs_" + "a" * 30, "ghr_" + "a" * 30,
                      "xoxa-" + "a" * 20, "xoxp-" + "a" * 20,
                      "xoxr-" + "a" * 20, "xoxs-" + "a" * 20):
            with self.subTest(token=token[:5]):
                self.assertIn("***", sweep.safe_log(token))

    def test_rename_headers_cannot_hide_a_protected_path(self):
        for header in ("diff --git a/docs/x.md b/.github/workflows/x.yml",
                       "rename from scripts/swarm.py", "rename to .opencode/config/MEMORY.md"):
            with self.subTest(header=header):
                self.assertFalse(sweep.patch_paths_safe(header + "\n"))

    def test_quoted_and_dot_prefixed_protected_paths_are_rejected(self):
        for header in ('+++ "b/.github/workflows/x y.yml"',
                       "+++ b/./.github/workflows/x.yml",
                       'rename to "scripts/swarm.py"'):
            with self.subTest(header=header):
                self.assertFalse(sweep.patch_paths_safe(header + "\n"))

    def test_new_file_patch_with_dev_null_is_accepted(self):
        patch = "--- /dev/null\n+++ b/docs/ci-fixes/abc.md\n+new\n"
        self.assertTrue(sweep.patch_paths_safe(patch))

    def test_safe_docs_patch_is_accepted(self):
        self.assertTrue(sweep.patch_paths_safe(self.DIFF))

    def test_secret_in_patch_is_rejected(self):
        self.assertTrue(sweep.patch_has_secret(self.DIFF + "+ghp_" + "a" * 30 + "\n"))
        self.assertFalse(sweep.patch_has_secret(self.DIFF))

    def test_first_error_masks_tokens_before_a_prompt(self):
        token = "ghp_" + "a" * 30
        self.assertNotIn(token, sweep.first_error("FAIL " + token))


if __name__ == "__main__":
    unittest.main()
