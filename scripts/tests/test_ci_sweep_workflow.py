"""The CI failure sweep must stay inside its own trust and label boundary.

These tests read the real workflow definitions rather than copies so a YAML-only
regression fails the gate: the sweep must run twice a day, hold no write token
in its agent jobs, keep the `ci-sweep` label on both the issue and PR, and never
hand its work to the fix/debug/integrator automations.
"""
import unittest
from pathlib import Path

import yaml

from helpers import ROOT, load

sweep = load("ci_failure_sweep")
swarm = load("swarm")
WORKFLOW = ROOT / ".github" / "workflows" / "ci-failure-sweep.yml"
WATCHDOG = ROOT / ".github" / "workflows" / "swarm-watchdog.yml"
RUNNER = ROOT / "scripts" / "agent-run.sh"


def workflow():
    return yaml.safe_load(WORKFLOW.read_text())


class SweepWorkflowTest(unittest.TestCase):
    def test_twelve_hour_utc_schedule_and_event_triggers(self):
        definition = workflow()
        self.assertEqual(definition[True]["schedule"], [{"cron": "17 */12 * * *"}])
        self.assertEqual(definition[True]["issue_comment"], {"types": ["created"]})
        self.assertIn("workflow_dispatch", definition[True])

    def test_concurrency_keeps_every_run_and_matches_repo_contract(self):
        definition = workflow()
        self.assertIn("github.run_id", definition["concurrency"]["group"])
        self.assertIs(definition["concurrency"]["cancel-in-progress"], False)
        self.assertNotIn("queue", definition["concurrency"])

    def test_agent_jobs_hold_no_github_token(self):
        text = WORKFLOW.read_text()
        diagnose = text.split("  diagnose:\n", 1)[1].split("  propose:\n", 1)[0]
        revise = text.split("  revise_agent:\n", 1)[1].split("  revise_apply:\n", 1)[0]
        for block in (diagnose, revise):
            self.assertNotIn("GH_TOKEN:", block)
            self.assertNotIn("SWARM_TOKEN", block)
            self.assertIn("agent-run.sh", block)

    def test_trusted_jobs_are_the_only_ones_with_write_permissions(self):
        jobs = workflow()["jobs"]
        self.assertEqual(jobs["collect"]["permissions"],
                         {"contents": "read", "actions": "read"})
        self.assertEqual(jobs["diagnose"]["permissions"],
                         {"contents": "read", "packages": "read"})
        self.assertEqual(jobs["feedback_select"]["permissions"],
                         {"contents": "read", "issues": "read"})
        for name in ("propose", "revise_apply"):
            self.assertEqual(jobs[name]["permissions"]["contents"], "write")
            self.assertEqual(jobs[name]["permissions"]["issues"], "write")
            self.assertEqual(jobs[name]["permissions"]["pull-requests"], "write")

    def test_no_auto_merge_or_integrator_handoff(self):
        text = WORKFLOW.read_text()
        for forbidden in ("gh pr merge", "--auto", "swarm-integrator.yml",
                          "fix-pr-gate.yml", "autofix", "needs-debug", "agent-fixable"):
            self.assertNotIn(forbidden, text)

    def test_labels_are_registered_before_issue_and_pr_creation(self):
        text = WORKFLOW.read_text()
        self.assertLess(text.index("swarm.py ensure-labels"),
                        text.index('"gh", "pr", "create"'))
        self.assertLess(text.index("swarm.py ensure-labels"),
                        text.index('"gh", "issue", "create"'))

    def test_agent_image_and_slot_secret_match_the_declared_convention(self):
        text = WORKFLOW.read_text()
        self.assertIn('echo "prefix=ghcr.io/${GITHUB_REPOSITORY,,}-agent"', text)
        self.assertIn("${{ needs.collect.outputs.image_prefix }}-1:latest", text)
        self.assertIn("${{ needs.feedback_select.outputs.image_prefix }}-1:latest", text)
        self.assertNotIn("agent-slot1", text)
        self.assertNotIn("OPENCODE_API_KEY_SLOT1", text)
        self.assertIn("secrets.OPENCODE_API_KEY_1", text)

    def test_matrix_carries_ids_only(self):
        text = WORKFLOW.read_text()
        self.assertIn('json.dumps([c["run_id"] for c in found])', text)
        self.assertNotIn("matrix=found", text)

    def test_watchdog_watches_the_sweep_and_the_integrator(self):
        text = WATCHDOG.read_text()
        self.assertIn("Swarm integrator", text)
        self.assertIn("CI failure sweep", text)

    def test_diagnosis_files_are_tagged_per_candidate(self):
        text = WORKFLOW.read_text()
        self.assertIn('"${file%.md}-${CANDIDATE}.md"', text)
        self.assertIn("folder.glob(f\"ci-*-{item['run_id']}.md\")", text)

    def test_agent_runner_has_both_new_modes(self):
        text = RUNNER.read_text()
        self.assertIn("ci-sweep) cmd_ci_sweep ;;", text)
        self.assertIn("ci-revise) cmd_ci_revise ;;", text)
        self.assertIn("ci-sweep|ci-revise", text)


class IsolationTest(unittest.TestCase):
    def test_issue_and_pr_labels_do_not_let_another_workflow_adopt_them(self):
        self.assertIn("ci-sweep", swarm.LABELS)
        self.assertEqual(set(sweep.PR_LABELS), {"ci-sweep"})
        self.assertIn("swarm-issue", sweep.ISSUE_LABELS)
        self.assertIn("ci-failure", sweep.ISSUE_LABELS)
        self.assertIn("needs-human", sweep.ISSUE_LABELS)
        for managed in ("autofix", "swarm", "agent-fixable", "needs-debug", "needs-fix"):
            self.assertNotIn(managed, sweep.ISSUE_LABELS)
            self.assertNotIn(managed, sweep.PR_LABELS)

    def test_every_issue_body_teaches_the_exact_directive(self):
        body = sweep.issue_body("issue-number", "summary", "abc123def456")
        self.assertIn("/ci-fix-issue-number", body)
        self.assertIn("swarm-fingerprint", body)

    def test_pr_title_cannot_match_the_task_id_regex(self):
        self.assertEqual(sweep.title("abc123def456"), "CI failure sweep abc123def456")
        self.assertFalse(sweep.title("abc123def456").startswith("FIX-"))


if __name__ == "__main__":
    unittest.main()
