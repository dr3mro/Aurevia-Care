- [x] RADIOLOGY-REPORT-WEB · Staff web: structured imaging report, addenda and overdue acknowledgments
  - pr: #2145
  - evidence: PR #2145; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/RADIOLOGY-REPORT-WEB.md; simulated review only
  - attempts: 1
  - priority: high
  - requirements: RAD-01, XCH-05, WEB-09
  - scope: apps/staff-web/src/features/radreport
  - details:
    Checked 2026-12-25: the deleted client calls an imaging-order list, `/schedule`, `/study`, `/interpretation` and `/addenda` under `/imaging/orders`, which do not exist. Use `/api/v1/radiology/reports` and the worklist routes instead.
    Evidence: the radiology worklist can schedule, link a study and send a report, but report revisions, addenda and open or overdue addendum acknowledgments have no caller. The fuller BUILD-46 screens were deleted by `be171ca48`; use them as a draft.
    1. Build `/radiology/reports/:orderId` with technique, comparison, findings, impression and follow-up, sign with attestation, revision history and addenda.
    2. A critical finding opens the critical-result workflow. Show addenda the referrer has not acknowledged.
    3. Tests: a signed report is read-only, an addendum keeps the original, a wrong-patient study is refused.
    Run `bash apps/staff-web/check.sh`.

