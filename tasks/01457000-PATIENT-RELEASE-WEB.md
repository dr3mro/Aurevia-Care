- [x] PATIENT-RELEASE-WEB · Staff web: release, hold, correct and withdraw reports for patients
  - evidence: PR #2147 merged to main (auto-reconciled)
  - pr: #2147
  - attempts: 1
  - priority: high
  - requirements: XCH-06, PAT-02, WEB-09
  - scope: apps/staff-web/src/features/patientrelease
  - details:
    Evidence: the six `/api/v1/releases` routes have no staff-web caller, so staff cannot make a report visible to a patient.
    1. Build the release panel for a signed report: immediate, timed, or held with a reason and review date; then lift, correct and withdraw, with history.
    2. Release is a separate decision from signing and from acknowledging a result. Export the panel for the chart Results tab.
    Run `bash apps/staff-web/check.sh`.

