- [x] CHART-ENTRIES-WEB · Staff web: record and verify problems, allergies, medications and vitals
  - pr: #2140
  - evidence: PR #2140; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/CHART-ENTRIES-WEB.md; simulated review only
  - attempts: 2
  - priority: high
  - requirements: CLN-03, WEB-09
  - scope: apps/staff-web/src/features/chartentries
  - details:
    Evidence: `/api/v1/chart/records/entries` and its verify command have no staff-web caller, so the chart is read-only.
    1. Build entry and verification forms with source, effective dates, verification state and explicit "unknown" and "none".
    2. Record the clinical author separately from the person typing. Export the forms for the chart Overview tab.
    3. Tests: units required for vitals, "none known" for allergies, stale version, a role that may enter but not verify.
    Run `bash apps/staff-web/check.sh`.

