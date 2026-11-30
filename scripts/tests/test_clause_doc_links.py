"""Keep clause documents' task references valid across task renumbering.

A mass tracker renumbering once moved three SPEC-WEB-13 task files while the
clause document kept the old links. The broken links failed Delivery, which in
turn stopped every swarm worker's trusted validation and blocked all merges.
This test treats the checked-in clause document as an invariant: every link in
it must resolve in the current tree, not merely in the tree where it was written.
"""
import unittest

from helpers import ROOT, load

docs = load("check-docs")
DOCUMENT = "docs/spec/clauses/platform/public-presence.md"


class ClauseDocLinkTest(unittest.TestCase):
    def test_public_presence_clause_links_resolve(self):
        """A stale task path in the clause document is a real docs failure."""
        errors = [
            error for error in docs.check(ROOT)
            if error.startswith(f"{DOCUMENT}:")
        ]
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
