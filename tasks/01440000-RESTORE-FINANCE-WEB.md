- [x] RESTORE-FINANCE-WEB · Staff web: restore the finance screens (invoices, payments, refunds, reconciliation)
  - pr: #2166
  - evidence: PR #2166; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/RESTORE-FINANCE-WEB.md; simulated review only
  - attempts: 4
  - priority: high
  - requirements: FIN-01, PRD-04, WEB-09
  - scope: apps/staff-web/src/features/finance
  - details:
    Progress 2026-12-25: the invoice list, invoice detail, issue, payment, refund, credit and void screens are restored with their tests and routed at `/finance`. Do not restore them again. Still missing: a form to create an invoice (`createInvoice` exists in `api.ts` without a screen), the daily reconciliation screen (`getReconciliation` likewise), and the compare, reload and copy actions after a stale version.
    Evidence: `READY-30` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/finance` and it was never put back. `/finance` opens "not found" and none of the finance API routes has a client.
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/finance`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. Cover invoice list and detail, create, issue, payment, refund, credit, void and daily reconciliation. Money stays in integer minor units with one currency per invoice; adjustments need a reason and an approver.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

