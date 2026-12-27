- [x] EXCHANGE-TWO-TENANT-JOURNEY · Prove clinic, laboratory, radiology and pharmacy working as separate organizations
  - pr: #2161
  - evidence: PR #2161; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/EXCHANGE-TWO-TENANT-JOURNEY.md; simulated review only
  - attempts: 1
  - priority: high
  - requirements: PRD-02, XCH-01, XCH-03, ARC-02
  - scope: apps/api/src/test/java/com/aurevia/acceptance/exchangejourney
  - details:
    Evidence: the journey tests cover domain loops, but the product goal is independent organizations that share only the released payload.
    1. One HTTP-over-PostgreSQL scenario with four organizations: the clinic orders a lab test and imaging and prescribes; each recipient sees only its own work item, responds, and returns a result or status; the clinic acknowledges and releases to the patient.
    2. After each step assert what each organization cannot read, and that revoking a grant stops later retrieval.
    3. Record any missing link between tenants as a task request. Do not work around it in the test.
    Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

