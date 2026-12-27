- [x] CLINIC-VISIT-FLOW-WEB · Staff web: visit worklist from check-in to encounter
  - evidence: PR #2148 merged to main (auto-reconciled)
  - pr: #2148
  - attempts: 2
  - priority: high
  - requirements: CLN-02, CLN-03, WEB-09
  - scope: apps/staff-web/src/features/clinicvisit
  - details:
    Evidence: the seven `/api/v1/clinic/*` routes (worklist, identity verification, check-in, intake, assign, handoff, open encounter) and the appointment start, complete, no-show and reschedule routes have no staff-web caller. The navigation entry `/checkin` opens "not found".
    1. Add `/checkin` with the facility worklist, two-identifier verification, check-in, walk-in intake, assignment and handoff to an active assignee.
    2. Record vitals with units and time, open the encounter and go to the note editor. Complete, no-show and reschedule ask for a reason where the API needs one.
    3. Tests: reception cannot record vitals, a handoff needs an active assignee, two users acting on one row, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

