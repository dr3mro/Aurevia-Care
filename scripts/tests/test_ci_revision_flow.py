"""Owner replies must be bounded, durable and unable to escape the sweep."""
import unittest
from pathlib import Path

import yaml

from helpers import ROOT, load

sweep = load("ci_failure_sweep")
WORKFLOW = ROOT / ".github" / "workflows" / "ci-failure-sweep.yml"


def jobs():
    return yaml.safe_load(WORKFLOW.read_text())["jobs"]


class RevisionFlowTest(unittest.TestCase):
    def test_revision_cap_and_processed_marker_are_enforced(self):
        text = WORKFLOW.read_text()
        self.assertIn("swarm-ci-fix-comment:", text)
        self.assertIn("len(sweep.processed_comment_ids(comments)) >= 2", text)
        self.assertIn("processed=already", text)
        self.assertIn("issues?state=open&labels=ci-failure,ci-sweep,needs-human", text)

    def test_patch_gate_rejects_protected_paths_and_secrets(self):
        text = WORKFLOW.read_text()
        self.assertIn("sweep.patch_paths_safe(text)", text)
        self.assertIn("sweep.patch_has_secret(text)", text)
        self.assertIn("patch too large", text)

    def test_trusted_apply_rechecks_head_before_push(self):
        text = WORKFLOW.read_text()
        self.assertIn("git apply --check", text)
        self.assertIn('branch head moved during the revision', text)
        self.assertIn('git push origin "HEAD:refs/heads/${branch}"', text)
        self.assertIn("swarm-ci-fix-comment:", text)

    def test_feedback_job_ignores_pull_request_comments(self):
        text = WORKFLOW.read_text()
        self.assertIn("github.event.issue.pull_request != null", text)
        self.assertIn("swarm-fingerprint:ci-sweep-", text)

    def test_revision_jobs_require_prior_selection_and_artifact(self):
        definition = jobs()
        self.assertEqual(definition["revise_agent"]["needs"], "feedback_select")
        self.assertEqual(definition["revise_apply"]["needs"],
                         ["feedback_select", "revise_agent"])
        for name in ("revise_agent", "revise_apply"):
            self.assertIn("needs.feedback_select.outputs.issue != ''", definition[name]["if"])

    def test_job_outputs_are_actually_published(self):
        text = WORKFLOW.read_text()
        self.assertIn('output.write(f"count={len(found)}\\n")', text)
        self.assertIn('output.write("matrix=" + json.dumps(', text)
        self.assertIn('output.write(f"issue={issue}\\n")', text)
        self.assertIn('output.write(f"branch={branch}\\n")', text)

    def test_agent_jobs_use_full_checkout_of_the_fix_branch(self):
        definition = jobs()
        for name in ("diagnose", "revise_agent"):
            steps = definition[name]["steps"]
            checkout = next(s for s in steps if "actions/checkout@" in str(s))
            self.assertNotIn("sparse-checkout", checkout["with"])
        revise = definition["revise_agent"]["steps"]
        checkout = next(s for s in revise if "actions/checkout@" in str(s))
        self.assertEqual(checkout["with"]["ref"],
                         "${{ needs.feedback_select.outputs.branch }}")

    def test_paginated_runs_are_slurped_before_filtering(self):
        text = WORKFLOW.read_text()
        self.assertIn("jq -s '[.[].workflow_runs[]] | {workflow_runs: .}'", text)

    def test_issue_hint_is_rewritten_with_the_real_number(self):
        text = WORKFLOW.read_text()
        self.assertIn('fixed = body.replace("/ci-fix-issue-number", f"/ci-fix-{number}")', text)
        self.assertIn('"gh", "issue", "edit", number', text)

    def test_trusted_apply_authenticates_git_and_rechecks_remote_head(self):
        text = WORKFLOW.read_text()
        self.assertIn("gh auth setup-git", text)
        self.assertIn('git rev-parse "origin/$branch"', text)

    def test_feedback_stays_data_only(self):
        self.assertEqual(sweep.directive("/ci-fix-5 use RLS", 5), "use RLS")
        self.assertEqual(sweep.feedback(
            [{"id": 1, "author_association": "OWNER", "login": "dr3mro",
              "body": "/ci-fix-5 use RLS"}], 5), [{"comment_id": 1, "request": "use RLS"}])


if __name__ == "__main__":
    unittest.main()
