- [x] SCHEDULING-ADMIN-WEB · Staff web: manage resources, availability and visit types
  - pr: #2163
  - evidence: PR #2163; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/SCHEDULING-ADMIN-WEB.md; simulated review only
  - attempts: 2
  - priority: high
  - requirements: CLN-01, ADM-01, WEB-09
  - scope: apps/staff-web/src/features/availability
  - details:
    Evidence: BUILD-72 (PR #317) merged only a note about a missing contract. The `/api/v1/scheduling/resources`, availability and visit-type routes are now published but have no caller, so a new clinic cannot set up a bookable schedule.
    1. Add `/admin/scheduling` for clinicians and rooms, weekly availability in the facility time zone, visit types and durations, and booking rules the API supports.
    2. Tests: daylight-saving weeks, overlapping availability, a visit type already in use.
    Run `bash apps/staff-web/check.sh`.

