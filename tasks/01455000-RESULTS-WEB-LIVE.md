- [ ] RESULTS-WEB-LIVE · Staff web: connect the results inbox and critical queue to real data (HIGH PRIORITY patient safety)
  - priority: high
  - attempts: 0
  - requirements: XCH-04, XCH-05, WEB-09
  - scope: apps/staff-web/src/features/results
  - depends: RESULTS-WORKLIST-API
  - details:
    Evidence: `/results` and `/results/critical` always load `loadSyntheticResults`, and read back, acknowledge, escalate, ask lab, assign owner and link are empty functions. A clinician would see invented results, and an acknowledgment would be lost without an error.
    1. Load both lists from the API and connect every action to its command with a version and an idempotency key. Remove any button that has no command.
    2. Update a row only after the server confirms. A failed acknowledgment stays visible and unacknowledged.
    3. Use the real clock and facility time zone for overdue state. No file under `src/features/results` outside tests may import fixtures.
    Run `bash apps/staff-web/check.sh`.

