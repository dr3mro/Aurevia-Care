- [x] CHART-DOCUMENTS-WEB · Staff web: upload, preview, link and void chart documents
  - pr: #2212
  - evidence: PR #2212; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/CHART-DOCUMENTS-WEB.md; simulated review only
  - attempts: 5
  - priority: normal
  - requirements: CLN-07, ARC-06, WEB-09
  - scope: apps/staff-web/src/features/documents
  - details:
    Evidence: BUILD-74 (PR #480) merged only a note about a missing contract. `/api/v1/documents/associations` and its content and void routes are now published but have no caller.
    1. Build upload, list, preview with display-only rotation, link to an order or result, and void with a reason. Export them for the chart Documents tab.
    2. Show quarantine and scan state. A file without a clean verdict is never previewed.
    3. Tests: void keeps history, an unsupported or oversized file, a concealed document.
    Run `bash apps/staff-web/check.sh`.

