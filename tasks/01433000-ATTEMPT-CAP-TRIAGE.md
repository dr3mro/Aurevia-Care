- [ ] ATTEMPT-CAP-TRIAGE · Decide the open tasks that used all their worker attempts
  - priority: high
  - attempts: 0
  - requirements: OPS-06
  - scope: docs/operations/workflow-changes/attempt-cap-triage.md
  - details:
    Evidence: on 2026-12-25, 44 open tasks had reached the planner's limit of 5 attempts, so no wave will pick them up. They include product work: AUD-20261128-02 (therapy commands), AUD-20261128-03 (consent), AUD-20261129-04 (operator commands) and QAD-20261208-03 (atomic instruction publication).
    1. List every open task at the limit with its last notes file, the real blocker and one recommendation: split, reopen with a corrected scope, hold, or close as covered.
    2. Put product and patient-safety tasks first. Do not edit `tasks/`; the owner or the orchestrator applies the decisions.
    Run `python3 -I scripts/check-docs.py`.

