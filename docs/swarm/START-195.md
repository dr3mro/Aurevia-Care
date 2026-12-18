# START-195 · API: edge-case tests for `FollowUpBookingService`

PR #2029, tested branch tip ef6007baf8c6c8243ba645897dca5efa21bb8d06.

Task: START-195

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `FollowUpBookingServiceEdgeCasesTest` for `FollowUpBookingService.book(BookingIntent)` (CLN-01/ARC-02), covering DST fall-back civil-date mapping, a different facility time zone, a midnight-adjacent date boundary, and observable text pass-through/empty-null behavior.
- No production code, existing tests, contracts, or migrations changed.

## Affected requirements
- CLN-01
- ARC-02

## Risk class
- Routine (test-only, no production behavior change)

## Review owner
- orca (worker) with read-only specialist reviews

## Data changes
- None.

## Authorization boundaries and audit events
- None. Test-only; no auth/audit behavior changed.

## Migration and rollout considerations
- None.

## Test evidence
Tested revision: 3952586cee94019b6dcef1eed3927111190b34a6

Commands run (outputs under /tmp/opencode):
1. `mvn -f apps/api/pom.xml -pl . -Dtest='FollowUpBookingService*Test' test`
   - Final lines: `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  33.038 s` (includes existing 2 + new 7 tests).
2. `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.scheduling.followup.*Test,com.aurevia.scheduling.followup.**.*Test' test`
   - Final lines: `Tests run: 67, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  39.058 s`.
3. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Exit: 0 (no SpotBugs findings; quiet mode).

Entry point to test trace:
- Entry point (adapter under test): `FollowUpBookingService.book(BookingIntent)` (`apps/api/src/main/java/com/aurevia/scheduling/followup/FollowUpBookingService.java`) -> `SchedulingRepository.resources(facilityCode)` -> clinician selection -> `ZoneId.of(timeZone)`/`followUpDate.atTime(09:00)` instant calculation -> `AppointmentService.book(BookingRequest)`.
- Tests: `FollowUpBookingServiceEdgeCasesTest` (new) + `FollowUpBookingServiceTest` (existing).

## Coverage
Coverage command/result (touched area):
- `mvn -f apps/api/pom.xml -pl . -Dtest='FollowUpBookingService*Test' test` -> 9 tests, 0 failures, 0 errors, 0 skipped.
- `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.scheduling.followup.*Test,com.aurevia.scheduling.followup.**.*Test' test` -> 67 tests, 0 failures.

New/changed branches (this change is test-only; no production branches added):
- `booksCivilDateOnDstFallBackDayInFacilityZone` - exercises the DST fall-back date mapping path (America/New_York 2026-11-01 09:00 EST -> 2026-11-01T14:00:00Z) through the existing clinician-found branch. DST spring-forward is covered by existing `FollowUpBookingServiceTest.booksTheSuggestedCivilDateAtLocalNineInTheFacilityZone` (America/New_York 2026-03-20 -> 13:00:00Z), so DST changes (fall-back + spring-forward) are both covered.
- `booksCivilDateInDifferentFacilityTimeZone` - exercises facility-zone civil-date mapping for Pacific/Auckland (2026-03-02 09:00 NZDT -> 2026-03-01T20:00:00Z).
- `booksMidnightAdjacentCivilDateBoundaryDeterministically` - exercises midnight-adjacent civil date boundary (2026-01-01 UTC). The adapter fixes time to 09:00 local (no midnight time input exists), so this is the nearest real midnight-adjacent date-boundary case.
- `passesUnicodeRtlEmojiAndLongTextFieldsThrough` - exercises pass-through of Unicode/RTL/emoji/long text fields into `resources()` and `BookingRequest` (adapter has no max-length contract; long strings prove no truncation/mutation).
- `emptyFacilityCodeUsesCurrentNoClinicianBehavior` - exercises empty facilityCode lookup resulting in existing NO_CLINICIAN 422 branch (mock-shaped observable behavior; no new validation asserted).
- `nullFacilityCodeUsesCurrentNoClinicianBehavior` - exercises null facilityCode lookup resulting in existing NO_CLINICIAN 422 branch (mock-shaped observable behavior).
- `passesEmptyAndNullTextFieldsThroughWhenBookingSucceeds` - exercises empty/null pass-through for text fields the adapter does not dereference.

No JaCoCo run was executed by this swarm worker (full JaCoCo is integrator/Delivery gate); touched-area targeted tests pass and no production code was changed.

## Clinical and architecture review
- N/A (test-only; no clinical workflow/state-machine change).

## Findings
- `plan-reviewer` (GO): plan in scope; N/A cases correctly identified (wrong role/cross-tenant/stale version/idempotency missing inputs). Optionals noted: null matcher/never() for no-booking on 422 cases, explicit Javadoc/commands - applied.
- `senior-backend`: confirmed adapter has no role/version/idempotency/tenant-lookup inputs; real protections are in FollowUpService/FollowUpAuthorizationGuard and AppointmentService/SchedulingRepository transactional booking. Null followUpDate/timeZone are unguarded runtime failures (NPE/DateTimeException) - not a contract to pin in tests.
- `senior-java-build`: test style/commands aligned (JUnit 5 + Mockito, same package, targeted surefire pattern, SpotBugs compile+check).
- `context-optimizer`: only FollowUpBookingService.java + existing FollowUpBookingServiceTest needed; no other code change required.
- `test-engineer`: mapped real cases (DST fall-back, different zone, date boundary, unicode/RTL/emoji/max-length pass-through, empty/null text) and N/A cases (role/cross-tenant/version/idempotency/midnight-time-component). Flagged null followUpDate/timeZone/invalid zone as bug-risk/unguarded - not tested.
- Observed behavior gap (not tested, no failing test added): `null followUpDate` causes NPE at `followUpDate().atTime(...)`; `null timeZone` causes NPE/DateTimeException at `ZoneId.of(timeZone)`. Invalid timeZone throws raw DateTimeException. These are unguarded adapter inputs (upstream currently constructs the intent). Reported here per instructions; no production change made.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO (re-review after notes filled / DST clarification)

## Decisions
- Did not fabricate tests for missing inputs (wrong role, cross-tenant lookup, stale version, idempotency key twice/concurrently) because `FollowUpBookingService` has no such arguments; recorded as N/A with nearest real protections.
- Did not add failing/null-date/null-zone tests because current behavior is raw NPE/DateTimeException (real bug/contract gap); recorded in Findings instead of adding a red/bug-encoding test.
- Used mock-shaped assertions for empty/null facilityCode to prove existing NO_CLINICIAN mapping only, not a new validation contract.

## Out of scope
- Any production code, existing test, contract/OpenAPI, migration, or file outside the declared scope.

## Lessons for workers
- For small adapter services, inventory the constructor/method inputs before writing edge cases: many "required" template cases (role, tenant, version, idempotency) may be N/A by missing input, and null date/zone can throw raw exceptions rather than domain `ApiException`.

## Why this is not finished
- None for the requested deliverable. A behavior gap was observed (null `followUpDate`/`timeZone`/invalid zone produce raw NPE/DateTimeException rather than a domain error); no failing test was added and no production code was changed per task instructions.
