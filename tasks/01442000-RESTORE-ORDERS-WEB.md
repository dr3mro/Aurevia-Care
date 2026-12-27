- [x] RESTORE-ORDERS-WEB · Staff web: restore the order list, order detail and recipient responses
  - pr: #2169
  - evidence: PR #2169; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/RESTORE-ORDERS-WEB.md; simulated review only
  - attempts: 4
  - priority: high
  - requirements: XCH-01, XCH-02, XCH-03, WEB-09
  - scope: apps/staff-web/src/features/orders
  - depends: ORDER-RESPONSE-INTAKE
  - details:
    Checked 2026-12-25: the old screens compile and their tests pass, but the detail page needs the response history of the order, and no production code creates that record (see ORDER-RESPONSE-INTAKE). Every order would show "not found".
    Evidence: `READY-26` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/orders` and it was never put back. `/orders` opens "not found", so a receiving laboratory or radiology practice has no inbox for exchanged orders. The order-response and exchange-task routes have no client.
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/orders`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. Cover `/orders` and `/orders/:id` with accept, reject with reason, clarify, change and cancellation responses. Show workflow, transmission and clinical review as three separate states.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

