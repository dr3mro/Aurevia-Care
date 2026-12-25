- [ ] INTEGRATION-DELETION-GUARD · Refuse an integration that deletes files outside its tasks' scopes
  - priority: high
  - attempts: 0
  - requirements: OPS-06
  - scope: scripts/swarm.py, scripts/tests/test_integration_deletion_guard.py
  - details:
    Evidence: commit `be171ca48` landed as an integration batch, removed 245 files (39,221 lines) and turned finance, therapy, prescription, order, radiology, unit, policy and cloud-infrastructure deliveries into missing code while their tasks stayed done. No gate noticed.
    1. Before publication, list the files the batch deletes against its base. Reject the batch when a deleted path is outside the declared `scope` of every task in it, and name the paths in the reason.
    2. A rename counts as a move, not a deletion. A task may allow a deletion only by naming the path in its `scope`.
    3. Tests on temporary repositories: an in-scope deletion passes, an out-of-scope deletion is refused, a rename passes, and a stale branch that would drop newer files is refused.
    Run `bash scripts/python-coverage.sh`.

