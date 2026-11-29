"""Operator docs and the repair prompt must match the real gate contract.

Task 01355000 taught `Tested revision:` to accept one 40-hex SHA plus trailing
prose and added a third local check (`swarm_gate.py validate-note`) to the
quality gate. These tests keep SWARM/WORKFLOW and the worker's repair prompt in
sync with that behavior so a future revision binding failure is fixed at the
source instead of by weakening a check.
"""
import unittest

from helpers import ROOT

SWARM = ROOT / "docs" / "SWARM.md"
WORKFLOW = ROOT / "docs" / "WORKFLOW.md"
RUNNER = ROOT / "scripts" / "agent-run.sh"
NOTE_CHECK = "python3 -I scripts/swarm_gate.py validate-note --note-path"


class RevisionDocContractTest(unittest.TestCase):
    def test_swarm_doc_explains_trailing_prose_and_the_local_check(self):
        text = SWARM.read_text()
        self.assertIn("trailing prose", text.lower())
        self.assertIn("exactly one 40-hex", text)
        self.assertIn(NOTE_CHECK, text)

    def test_workflow_doc_names_all_three_local_checks(self):
        text = WORKFLOW.read_text()
        self.assertIn(NOTE_CHECK, text)
        self.assertIn("check-verdicts.py", text)
        self.assertIn("check-constraints.py", text)
        self.assertIn("three local checks", text)
        self.assertIn("mandatory and has no bypass", text)

    def test_repair_prompt_names_the_note_validator(self):
        text = RUNNER.read_text()
        self.assertIn(NOTE_CHECK, text)
        self.assertIn("exactly one canonical line", text.lower())
        self.assertIn("trailing prose", text.lower())
        self.assertIn("never add a second SHA, skip the note check", text)

    def test_no_gate_weakening_language_was_added_to_the_docs(self):
        for path in (SWARM, WORKFLOW):
            text = path.read_text().lower()
            for forbidden in ("skip the note check", "ignore revision_binding",
                              "without validate-note", "two local checks"):
                self.assertNotIn(forbidden, text)


if __name__ == "__main__":
    unittest.main()
