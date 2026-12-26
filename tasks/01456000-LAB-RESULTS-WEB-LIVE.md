- [x] LAB-RESULTS-WEB-LIVE · Staff web: connect laboratory result entry, verification and release to the API (HIGH PRIORITY patient safety)
  - pr: #2149
  - evidence: PR #2149; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/LAB-RESULTS-WEB-LIVE.md; simulated review only
  - attempts: 1
  - priority: high
  - requirements: LAB-02, XCH-06, WEB-09
  - scope: apps/staff-web/src/features/labresults, apps/staff-web/src/features/labrelease
  - details:
    Evidence: `ResultEntryPage` and `ReleasePage` render a fixture report and have no API client, so nothing a laboratory user enters, verifies or releases is saved. The `/api/v1/lab/results` and `/api/v1/lab/releases` routes exist.
    1. Open the page for a real specimen or report ID from the collection desk. Save, verify, correct, enter in error, release and withdraw through the API.
    2. Take the verifier from the session and follow the site rule on separating entry from verification.
    3. Tests: a qualified value such as "<5" keeps its qualifier, a correction reopens review, a stale version keeps typed values, a failed save is never shown as saved.
    Run `bash apps/staff-web/check.sh`.

