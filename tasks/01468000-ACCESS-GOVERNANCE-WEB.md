- [x] ACCESS-GOVERNANCE-WEB · Staff web: emergency access review, legal holds and message governance
  - pr: #2213
  - evidence: PR #2213; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/ACCESS-GOVERNANCE-WEB.md; simulated review only
  - attempts: 2
  - priority: normal
  - requirements: IAM-06, MSG-07, OPS-07, WEB-09
  - scope: apps/staff-web/src/features/governance
  - details:
    Evidence: the emergency and support access, messaging-governance and staff-message governance routes have no staff-web caller, so a privacy officer cannot review emergency access or place a legal hold.
    1. Add `/admin/governance`: request and review emergency access with its time limit, retention state, legal holds, copy requests and exports.
    2. The reviewer cannot be the person who used the access. Every view and action is audited.
    Run `bash apps/staff-web/check.sh`.

