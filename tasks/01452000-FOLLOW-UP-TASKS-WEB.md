- [x] FOLLOW-UP-TASKS-WEB · Staff web: follow-up suggestions and care-team tasks
  - evidence: PR #2198 merged to main (auto-reconciled)
  - pr: #2198
  - agent: swarm-6
  - attempts: 5
  - priority: normal
  - requirements: CLN-06, WEB-09
  - scope: apps/staff-web/src/features/followups
  - details:
    Evidence: BUILD-75 (PR #319) merged only a note about a missing contract. The five `/api/v1/follow-ups` routes are now published but have no caller.
    1. Show the suggested date with its rule, allow an override with a reason, and book only after explicit confirmation.
    2. List care-team tasks with owner, due date and outcome, and complete them. Add a list route only if the contract lacks one, as a separate task request.
    Run `bash apps/staff-web/check.sh`.

