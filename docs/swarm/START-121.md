# START-121 · API: edge-case tests for `AppointmentService`

PR #1907, tested branch tip 35ee247a2df1f12fad286059244f1d67640e5e61.

Task: START-121

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

<!-- PROJECT_V1_SPEC.md section 11: every implementation pull request records the items below. Use synthetic data only. -->

## Summary

Added `AppointmentServiceEdgeCasesTest` (test-only, CLN-01/ARC-02) covering missing edge cases for `AppointmentService`: null/blank/boundary inputs, Unicode/RTL/emoji override reasons, non-ASCII code rejection, wrong-role denials, missing-identifier concealment as 404, stale transition versions, midnight instant, invalid facility time zone, different facility time zone availability path, and DST-preserving series recurrence for Europe/Berlin and America/New_York. No production code, existing tests, contracts, or migrations changed.

## Affected requirements

- CLN-01
- ARC-02

## Risk class

Routine (test-only edge-case coverage in existing scheduling package).

## Review owner

senior-backend / test-engineer (read-only specialist consultation recorded below; post-code reviewer verdicts listed in Review verdicts).

## Data changes

none

## Authorization boundaries and audit events

No production authorization/audit code changed. Tests assert current behavior: wrong roles receive 403 FORBIDDEN; missing appointments/identifiers in active tenant resolve as 404 NOT_FOUND through existing service paths. Audit appender is mocked; no audit event schema changes.

## Migration and rollout considerations

none

## Test evidence

Tested revision: 1f9c6801db6326c9f5f7dd13f0675b1a86b8cd9f

Commands run (from repo root):

```bash
git rev-parse HEAD
mvn -B -ntp -f apps/api/pom.xml -Dtest='com.aurevia.scheduling.AppointmentServiceEdgeCasesTest,com.aurevia.scheduling.AppointmentServiceTest,com.aurevia.scheduling.AppointmentListServiceTest' test
mvn -B -ntp -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false -Dowasp.skip=true compile spotbugs:check
```

Results:

- `git rev-parse HEAD` -> `1f9c6801db6326c9f5f7dd13f0675b1a86b8cd9f`
- Targeted Maven tests: `Tests run: 44, Failures: 0, Errors: 0, Skipped: 0` (`AppointmentListServiceTest` 16, `AppointmentServiceTest` 16, `AppointmentServiceEdgeCasesTest` 12). Final: `BUILD SUCCESS`, `Total time:  20.948 s`, `Finished at: 2026-12-03T13:31:37Z`.
- SpotBugs (compile before check): `BugInstance size is 0`, `Error size is 0`, `No errors/warnings found`. Final: `BUILD SUCCESS`, `Total time:  25.589 s`, `Finished at: 2026-12-03T13:32:10Z`.
- Rerun after optional assertion tightening: `Tests run: 44, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`, `Total time:  18.170 s`, `Finished at: 2026-12-03T13:35:09Z`.

## Coverage

No production Java lines/branches changed; this task adds test-only file `apps/api/src/test/java/com/aurevia/scheduling/AppointmentServiceEdgeCasesTest.java`. JaCoCo 100% full gate not run by worker (swarm constraint); integrator/Delivery runs full verify. Targeted package tests above cover the new test class and neighboring scheduling service tests.

New test cases and behavior asserted:

| Test | Behavior/branch asserted |
|---|---|
| `rejectsEmptyNullAndBoundaryInputs` | null/blank startsAt -> 422 INVALID_START; non-UUID patientId -> 422 INVALID_PATIENTID; null facilityCode/blank visitType/null clinicianCode -> 422 INVALID_* codes. |
| `rejectsCodeLengthBoundariesAndAcceptsMaximumLength` | 33-char facilityCode rejected 422 INVALID_FACILITYCODE; 32-char code accepted by format validation and reaches lookup (404 NOT_FOUND when facility missing). |
| `rejectsAndAcceptsReasonLengthBoundaries` | cancel reason 201 chars -> 422 INVALID_REASON; 200 chars accepted and passed to appendEvent. |
| `acceptsUnicodeTextAndRejectsNonAsciiCodes` | Unicode/RTL/emoji overrideReason accepted for cancel, reschedule, book override; non-ASCII facility code rejected 422 INVALID_FACILITYCODE. |
| `deniesActionsForWrongRoles` | clinician denied hold/confirm/cancel/noShow/reschedule/bookSeries; reception denied start/complete; 403 FORBIDDEN and no state-changing repo calls. |
| `deniesListForWrongRole` | list denied 403 FORBIDDEN for role lacking APPOINTMENT_READ. |
| `returnsNotFoundWhenIdentifierIsMissingInActiveTenant` | get/cancel with empty repo result -> 404 NOT_FOUND concealment contract. |
| `rejectsStaleVersionsOnTransitions` | confirm/cancel/noShow with stale version -> 412 STALE_VERSION. |
| `acceptsMidnightInstantAndUsesFacilityTimeZone` | midnight instant accepted; availability checked with facility time zone America/New_York. |
| `rejectsInvalidFacilityTimeZone` | invalid facility IANA zone reaches SchedulingInputs.zone -> 422 INVALID_TIME_ZONE. |
| `preservesLocalTimeAcrossDaylightSavingInSeries` | Europe/Berlin series keeps 09:00 local across spring DST; asserts inserted instants. |
| `preservesLocalTimeAcrossDaylightSavingInAmericaNewYorkSeries` | America/New_York series keeps 09:00 local across spring DST; asserts inserted instants. |

## Review verdicts

- plan-reviewer: GO (revised plan; no Required gaps)
- code-reviewer: GO
- coverage-auditor: GO (optional FORBIDDEN-code tightening applied; tests rerun green)
- devsecops: GO
- aurevia-qa-reviewer: GO

## Clinical and architecture review

N/A - test-only change, no clinical workflow behavior, signed data, cross-org sharing, patient association, prescribing, or critical results logic modified.

## Findings

- Plan-reviewer GO addressed: idempotency/concurrency not expressible in AppointmentService unit API (no idempotency key parameter, no command-layer seam, concurrency/slot exclusion is DB/command behavior); not faked. RLS cross-tenant isolation not provable by Mockito unit tests; tests assert service concealment contract (empty repo -> 404) and note limitation. SpotBugs run with compile-before-check command.
- Context-optimizer/test-engineer/senior-backend/senior-java-build subagent findings incorporated: avoided duplicating existing AppointmentServiceTest/AppointmentListServiceTest/SchedulingInputsTest/RecurrenceTemplateTest cases; used JUnit 5 + Mockito style matching existing tests; asserted current behavior only.
- Existing coverage already present: `get` malformed UUID 422, reschedule stale 412, list wrong-role denial, bookSeries no-membership denial, RecurrenceTemplate NY DST unit behavior. Not duplicated except where task explicitly named case and service-level assertion adds distinct value (NY DST series through AppointmentService).
- No production bug found by these edge cases. If any requested case cannot be proven through current service API, it is reported in Why this is not finished.

## Lessons for workers

- For AppointmentService edge-case tests, confirm whether a case is expressible at service-unit level before adding it: idempotency-key replay is API/command layer (ARC-03) and real slot concurrency/RLS are DB/integration concerns. Assert the observable service contract and report the seam explicitly.

## Why this is not finished

- **Idempotency key twice / concurrent same idempotency key:** not provable in `AppointmentService` unit API. `BookingRequest`/`SeriesRequest`/service methods have no idempotency key parameter and no request-digest seam; ARC-03 idempotency is handled at the API/command layer. Real concurrency is enforced by PostgreSQL exclusion constraints/advisory locks, not by inline Mockito `TransactionTemplate` callbacks. No fake test added; PR kept green. Next step: add/extend HTTP integration or command-layer idempotency tests where `Idempotency-Key` and request digest are enforced.
- **Other-tenant RLS isolation:** unit tests prove only service observable behavior (empty repository -> 404 NOT_FOUND). They do not prove PostgreSQL RLS/FORCE RLS cross-tenant isolation. Next step: integration test with two tenants/runtime role asserting cross-tenant appointment id is concealed as not found through real DB policy.
