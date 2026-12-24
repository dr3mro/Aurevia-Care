# QA-SOURCE-05 · Apply configured booking windows when rescheduling appointments

PR #2070, tested branch tip bc5d33f87e3c9c9a7de1708d8f37cf5fa792f32e.

Task: QA-SOURCE-05

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# QA-SOURCE-05 · Apply configured booking windows when rescheduling appointments

## Requirement IDs
- CLN-01

## Acceptance mapping
- Through the reschedule endpoint, reject otherwise available slots inside minimum notice and beyond maximum advance with the existing HTTP 422 codes. 
  - Evidence: `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` in `apps/api/src/test/java/com/aurevia/it/SchedulingBookingTest.java` exercises `POST /api/v1/appointments/{id}/reschedule` and asserts 422 `MIN_NOTICE_NOT_MET` (too soon, utcInDays(2)) and 422 `MAX_ADVANCE_EXCEEDED` (too far, utcInDays(15)).
- Confirm the slot, version and history are intact after each rejection, and an in-window reschedule still works.
  - Evidence: same test GETs the appointment after each rejection and asserts original startsAt, version 1, history size 1, state booked; then reschedules to in-window utcInDays(8)+3600s with If-Match 1 and asserts 200, moved startsAt, version 2, state booked.

## Entry point
- `POST /api/v1/appointments/{id}/reschedule` -> `com.aurevia.web.AppointmentController#reschedule` -> `com.aurevia.scheduling.AppointmentService#reschedule`
- Integration test proving entry point: `com.aurevia.it.SchedulingBookingTest#rescheduleRejectsSlotsOutsideConfiguredBookingWindow` (HTTP through controller/service to real PostgreSQL).

## Skills loaded
- aurevia-delivery: delivery loop for every story.
- aurevia-senior-backend: Java/Spring backend change in AppointmentService.
- aurevia-senior-java-build: Java test/build conventions for targeted Maven run.
- aurevia-context-optimizer: identified bounded context (task scope files + CLN-01).
- aurevia-test-engineer: test-first regression design.
- aurevia-plan-reviewer: pre-code plan review (required before coding).
- aurevia-code-reviewer: post-code review (required before finish).
- aurevia-coverage-auditor: branch-to-test mapping (required).
- aurevia-devsecops: security review (required).
- no additional non-listed skill matched.

## Plan
- Added failing integration test `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` in `SchedulingBookingTest.java` (ORG_B, configure+approve min_notice_minutes=10080 max_advance_days=9 version 1; assert config POST=201 and approve=200). Book in-window utcInDays(8) (DR-A/ROOM-1, reception-b) -> 201, capture id.
- Reschedule to utcInDays(2) with If-Match 1 -> assert HTTP 422 and body code `MIN_NOTICE_NOT_MET`; GET appointment and assert startsAt is original, version is 1, history size is 1, state remains booked.
- Reschedule to utcInDays(15) with If-Match 1 -> assert HTTP 422 and body code `MAX_ADVANCE_EXCEEDED`; GET appointment and assert startsAt is original, version is 1, history size is 1, state remains booked.
- Reschedule to in-window utcInDays(8).plusSeconds(3600) with If-Match 1 -> assert HTTP 200, startsAt equals requested in-window instant, version is 2, state remains booked.
- RED step observed before implementation (see Test evidence).
- Implemented in `AppointmentService.reschedule`, after endsAt computed and before checkAvailability: read `BookingRules.from(scheduling::setting)`, capture `Instant now = clock.instant()`, reject min-notice/max-advance with same 422 codes/messages as createOne, then pass `now` to `lockAndRelease` instead of `clock.instant()`.
- GREEN step observed (see Test evidence). Ran `python3 -I scripts/check-wiring.py`.
- Reuse existing patterns; no new files/classes/routes/migrations/OpenAPI.

## Review verdicts
- plan-reviewer: NO-GO (initial) - required gaps: make post-rejection GET assertions explicit (startsAt/version/history/state) and include observed red run before implementation. Gaps addressed.
- plan-reviewer: GO (re-review confirmed gaps resolved)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Coverage
- `AppointmentService.reschedule` min-notice `if` true branch (startsAt before now+minNotice) -> throws 422 MIN_NOTICE_NOT_MET: covered by `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` (reschedule to utcInDays(2)).
- `AppointmentService.reschedule` min-notice `if` false branch: covered by `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` (reschedule to utcInDays(15) passes min-notice check; also final in-window reschedule passes).
- `AppointmentService.reschedule` max-advance `if` true branch (startsAt after now+maxAdvanceDays) -> throws 422 MAX_ADVANCE_EXCEEDED: covered by `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` (reschedule to utcInDays(15)).
- `AppointmentService.reschedule` max-advance `if` false branch: covered by `rescheduleRejectsSlotsOutsideConfiguredBookingWindow` (final in-window reschedule to utcInDays(8)+3600s succeeds).
- No other new branches. Changed `lockAndRelease(clock.instant(), ...)` to `lockAndRelease(now, ...)` (no branch).

## Test evidence
Tested revision: 4e5a98ad545778fc8465fe8d0d1602933c2a7f02

RED (before implementation, failing for missing window enforcement, not compile/setup error):
Command: `mvn -f apps/api/pom.xml -Pno-security test -Dtest=SchedulingBookingTest#rescheduleRejectsSlotsOutsideConfiguredBookingWindow`
Final lines:
```
[ERROR] Tests run: 1, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 7.643 s <<< FAILURE! -- in com.aurevia.it.SchedulingBookingTest
[ERROR] com.aurevia.it.SchedulingBookingTest.rescheduleRejectsSlotsOutsideConfiguredBookingWindow -- Time elapsed: 1.148 s <<< FAILURE!
org.opentest4j.AssertionFailedError: ... ==> expected: <422> but was: <200>
[ERROR]   SchedulingBookingTest.rescheduleRejectsSlotsOutsideConfiguredBookingWindow:715 ... ==> expected: <422> but was: <200>
[ERROR] Tests run: 1, Failures: 1, Errors: 0, Skipped: 0
[ERROR] BUILD FAILURE
[INFO] Total time:  29.498 s
```

GREEN (after implementation, same targeted test):
Command: `mvn -f apps/api/pom.xml -Pno-security test -Dtest=SchedulingBookingTest#rescheduleRejectsSlotsOutsideConfiguredBookingWindow`
Final lines:
```
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 8.169 s -- in com.aurevia.it.SchedulingBookingTest
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  27.960 s
```

GREEN (full class, confirms no regression; Surefire test count 17):
Command: `mvn -f apps/api/pom.xml -Pno-security test -Dtest=SchedulingBookingTest`
Final lines:
```
[INFO] Tests run: 17, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 8.648 s -- in com.aurevia.it.SchedulingBookingTest
[INFO] Tests run: 17, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  26.806 s
```

Wiring check:
Command: `python3 -I scripts/check-wiring.py`
Final lines:
```
EXIT=0
```

## Findings
- Small test isolation adjustment (in-scope): changed `tenantsWithIdenticalIdentifiersStayIsolated` start from `utcDay(1,10,0)` to `utcInDays(8).plusSeconds(7200)` so it remains inside ORG_B's configured booking window after this test configures ORG_B rules; slot remains valid/available and tenant-isolation meaning unchanged. Avoids false MIN_NOTICE_NOT_MET caused by shared test-class DB state.
- No production code change outside AppointmentService.reschedule; no migration/OpenAPI/route changes needed.
- Devsecops optional (non-blocking): window check runs after resource resolution but before availability/lock (same as createOne); no security issue.

## Lessons for workers
- When adding booking-rule config in SchedulingBookingTest, use a tenant/time slot that does not break other tests in the same shared-DB class (tests are not isolated by DB reset). ORG_C already has config in an existing test; ORG_B/ORG_A are used by other tests with default rules.
