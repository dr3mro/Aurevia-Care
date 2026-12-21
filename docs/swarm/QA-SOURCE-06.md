# QA-SOURCE-06 · Validate scheduling availability across daylight-saving fall-back

PR #2080, tested branch tip abbab525c8c1aa0a085cd382c8e74c881284d157.

Task: QA-SOURCE-06

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# QA-SOURCE-06 Validate scheduling availability across daylight-saving fall-back

## Summary
- Fixed `SchedulingRepository.withinAvailability` so a booking interval is accepted only when its real instant duration equals its local wall-clock duration in the facility time zone. This rejects DST fold/gap-spanning intervals that previously passed because local start and end were compared separately.
- Added an HTTP integration regression in `SchedulingBookingTest` through POST `/api/v1/appointments` (real Spring wiring, real Postgres).

## Requirements
- CLN-01
- UX-01

## Acceptance mapping
- CLN-01 / UX-01: Fall-back interval 2027-11-07T05:50:00Z (01:50 EDT) to 06:20Z (01:20 EST, America/New_York) on Sunday 01:15-01:30 window is rejected with 422 `OUTSIDE_AVAILABILITY` through booking endpoint.
- CLN-01 / UX-01: Fully contained EDT-side slot 2027-11-07T05:15:00Z (FOLLOW 15 min) accepted (201).
- CLN-01 / UX-01: Fully contained EST-side slot 2027-11-07T06:15:00Z (FOLLOW 15 min) accepted (201).
- CLN-01: Regular-day booking still works (2027-10-31T05:15:00Z Sunday EDT, no DST transition) accepted (201).
- CLN-01: Out-of-window slot with recorded `overrideReason` still succeeds (2027-10-31T06:00:00Z + override) accepted (201).

## Test evidence
Tested revision: 7055f1b0d447577c633c9fd173e48f6a0f06f8f5

- `python3 -c "from zoneinfo import ZoneInfo; from datetime import datetime, timezone; z=ZoneInfo('America/New_York'); print(datetime(2027,11,7,5,50,tzinfo=timezone.utc).astimezone(z)); print(datetime(2027,11,7,6,20,tzinfo=timezone.utc).astimezone(z)); print(datetime(2027,11,7,5,15,tzinfo=timezone.utc).astimezone(z)); print(datetime(2027,11,7,6,15,tzinfo=timezone.utc).astimezone(z))"`
  - final lines: `2027-11-07 01:50:00-04:00` / `2027-11-07 01:20:00-05:00` / `2027-11-07 01:15:00-04:00` / `2027-11-07 01:15:00-05:00`
- Red: `mvn -f apps/api/pom.xml -Pno-security -Dtest=SchedulingBookingTest#fallBackIntervalOutsideAvailabilityIsRejectedButValidOffsetsRemainBookable test`
  - final lines: `Tests run: 1, Failures: 1, Errors: 0, Skipped: 0` / `BUILD FAILURE` / failure: `expected: <422> but was: <201>` (fold interval accepted before fix).
- Green: `mvn -f apps/api/pom.xml -Pno-security -Dtest='SchedulingBookingTest#fallBackIntervalOutsideAvailabilityIsRejectedButValidOffsetsRemainBookable,SchedulingBookingTest#outsideAvailabilityNeedsARecordedOverride' test`
  - final lines: `Tests run: 2, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`.
- `mvn -f apps/api/pom.xml -Pno-security -Dtest='com.aurevia.scheduling.*Test' test`
  - final lines: `Tests run: 106, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`.
- `python3 -I scripts/check-wiring.py`
  - final line: `EXIT=0` (no output).

Production entry point: POST `/api/v1/appointments` -> `com.aurevia.web.AppointmentController` -> `AppointmentService.book/createOne/checkAvailability` -> `SchedulingRepository.withinAvailability`.
Integration test: `com.aurevia.it.SchedulingBookingTest#fallBackIntervalOutsideAvailabilityIsRejectedButValidOffsetsRemainBookable`.

## Coverage
- No new Java branch was added (SQL-only predicate change inside existing `SchedulingRepository.withinAvailability`; Javadoc updated). The new predicate is exercised by the integration test:
  - fold-spanning interval rejected (instant duration 30 min != local duration -30 min): `fallBackIntervalOutsideAvailabilityIsRejectedButValidOffsetsRemainBookable` asserts 422 `OUTSIDE_AVAILABILITY` for 2027-11-07T05:50:00Z.
  - valid contained EDT offset accepted (durations equal): same test asserts 201 for 2027-11-07T05:15:00Z FOLLOW.
  - valid contained EST offset accepted (durations equal): same test asserts 201 for 2027-11-07T06:15:00Z FOLLOW.
  - regular non-DST-transition day accepted (durations equal): same test asserts 201 for 2027-10-31T05:15:00Z.
  - out-of-window override retained: same test asserts 201 with `overrideReason` for 2027-10-31T06:00:00Z.
- Existing scheduling unit tests (106) and existing `outsideAvailabilityNeedsARecordedOverride` IT pass unchanged.
- Worker did not run full JaCoCo/mvn verify; integrator runs full gate.

## Review verdicts
- plan-reviewer: NO-GO (initial; required gaps addressed: concrete retention cases named, explicit FOLLOW request bodies via send()/bookingBody() not book() helper, proof commands named, no full verify. Proceeded with fixes.)
- code-reviewer: GO (optional: spring-forward gap case not added; fold case locked)
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO — Reachable end-to-end (POST /api/v1/appointments -> AppointmentController -> AppointmentService.checkAvailability/book -> SchedulingRepository.withinAvailability SQL). No new table/migration; change is a predicate in existing RLS-protected scheduling store. HTTP IT (SpringBootTest, real Postgres) proves fold interval rejected with 422 OUTSIDE_AVAILABILITY and valid EDT/EST/regular-day/override cases remain bookable. No PHI/secrets. Spring-forward gap not explicitly tested (optional; predicate covers by construction).

## Findings
- Plan-reviewer required gaps addressed before/around implementation: (1) concrete regular-day and override-retention assertions added (2027-10-31 EDT cases); (2) FOLLOW 15-min slots built with explicit `bookingBody()` via `send()` (not `book()` which hardcodes NEW); (3) proof commands recorded; no full `mvn verify`/`scripts/check.sh` run by worker.
- DST invariant note: the duration-equality predicate also rejects spring-forward gap-spanning intervals (local duration larger than real). This is conservative and consistent with "interval must not cross a DST fold/gap"; no product case requested.

## Lessons for workers
- For DST fall-back tests, use future fall-back dates (e.g. 2027-11-07 in America/New_York) because past fixed dates can fail min-notice rules; confirm with `zoneinfo` before writing the fixture.
