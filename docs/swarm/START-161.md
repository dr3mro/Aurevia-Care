# START-161 · API: edge-case tests for `PatientAppointmentService`

PR #1990, tested branch tip 0d0ba7d1b235dbe4241ad91994faa0c74882b178.

Task: START-161

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

Tested revision: 77575574d17a2536fe797dfd4d3eee5123e1eb63

## Summary
- Added `PatientAppointmentServiceEdgeCasesTest` (test-only) covering missing edge cases for `PatientAppointmentService` (MSG-01, ARC-02) as mapped to real service behavior.
- No production code, existing test, contract, or migration changed.

## Requirements
- MSG-01: verified patient / authorized connection - self-access commands remain gated by verified link; denial happens before read/side effect.
- ARC-02: tenant/patient isolation - scoped lookups conceal out-of-scope appointment/device as 404; unlinked patient is denied 403 before read (not concealed as 404).

## Acceptance criteria mapping
1. Read service + ports/types + existing tests; identified missing cases: explicit empty/null subject/patientId on confirm/notify/register/revoke/recordInvalidToken, null/empty tokenId/token, max-length pass-through, Unicode/RTL/emoji pass-through, explicit cross-scope concealment mapping (403-vs-404), midnight/DST/facility-time-zone pass-through.
2. Added `PatientAppointmentServiceEdgeCasesTest` using same Mockito/JUnit 5 fixtures/style as `PatientAppointmentServiceTest`.
3. Asserted only current behavior. No real bug found; no failing test added.
4. Did not change production code/existing tests/contracts/migrations. Ran package tests and SpotBugs (see evidence).
5. Nothing missing; no guess.

## Test evidence
Commands run (from `/__w/Aurevia-Care/Aurevia-Care`):

```sh
git rev-parse HEAD
mvn -f apps/api/pom.xml -Dtest=PatientAppointmentServiceTest,PatientAppointmentServiceEdgeCasesTest test
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check; echo "EXIT:$?"
```

Final lines:

```text
$ git rev-parse HEAD
77575574d17a2536fe797dfd4d3eee5123e1eb63

$ mvn -f apps/api/pom.xml -Dtest=PatientAppointmentServiceTest,PatientAppointmentServiceEdgeCasesTest test
[INFO] Tests run: 62, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  24.015 s

$ mvn -f apps/api/pom.xml -Dtest=PatientAppointmentServiceTest,PatientAppointmentServiceEdgeCasesTest test (after optional reviewer-strengthening assertions)
[INFO] BUILD SUCCESS
[INFO] Total time:  25.760 s

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check; echo "EXIT:$?"
EXIT:0

$ bash scripts/quick-check.sh
EXIT:1 (unrelated pre-existing/environment python-test failures; see "Why this is not finished")
FAILED (failures=5, skipped=1) in scripts python-coverage suite
```

## Coverage
Test-only change; no production branches added (no source under `src/main` changed). JaCoCo full gate not run by worker (per AGENTS). New tests and the service behavior/branch they exercise:

- `confirmRejectsEmptySubjectBeforeAnyRead` / `confirmRejectsNullPatientIdBeforeAnyRead`: `authorize()` blank/null guard => 403 FORBIDDEN + DENIED audit; no store.find/confirm/gateway.
- `notifyStatusChangeRejectsNullSubjectBeforeAnyRead` / `notifyStatusChangeRejectsEmptyPatientIdBeforeAnyRead`: authorize guard on notify path.
- `registerDeviceRejectsEmptySubjectBeforeAnyRead` / `registerDeviceRejectsNullPatientIdBeforeAnyRead`: authorize guard on register path; no device lookup/save.
- `revokeDeviceRejectsNullSubjectBeforeAnyRead` / `revokeDeviceRejectsEmptyPatientIdBeforeAnyRead`: authorize guard on revoke path; no device lookup/save.
- `recordInvalidTokenRejectsEmptySubjectBeforeAnyRead` / `recordInvalidTokenRejectsNullPatientIdBeforeAnyRead`: authorize guard on invalid-token path; no lookup/save/log.
- `registerDeviceRejectsNullTokenId` / `registerDeviceRejectsEmptyTokenId` / `registerDeviceRejectsNullToken` / `registerDeviceRejectsEmptyToken`: `isBlank(tokenId/token)` => 422 INVALID_DEVICE after auth.
- `maxLengthIdentifiersPassThroughOnRegisterAndList`: no max-length validation; 512-char subject/patientId/tokenId/token pass through allow/list/save.
- `maxLengthUnknownDispositionIsNormalizedNotStoredRaw`: unknown long reason normalized to `UNSPECIFIED`; raw value never logged.
- `unicodeAndRtlIdentifiersPassThroughWhenLinkAllows`: Arabic/RTL-mark/emoji identifiers pass through link/store/device save opaquely.
- `unicodeUnknownReasonIsNormalizedToUnspecified`: RTL/emoji unknown reason normalized to `UNSPECIFIED`.
- `crossScopeAppointmentIsConcealedAsNotFound`: scoped store.find miss (other-scope/other-tenant analogue) => 404 NOT_FOUND, no push.
- `crossScopeDeviceIsConcealedAsNotFound`: scoped devices.find miss => 404 on revoke/recordInvalidToken, no save/log.
- `unlinkedPatientIsDeniedBeforeReadNotConcealedAsNotFound`: unlinked patient => 403 before read (explicit 403-vs-404 distinction).
- `confirmPassesMidnightAndDstInstantsThroughWithoutConversion`: midnight UTC and DST-transition `Instant` passed through to confirm/audit unchanged (no TZ conversion).
- `listPreservesFacilityTimeZonesAndMidnightStartsAsStored`: facility time zones and midnight starts returned as stored.
- `confirmWithNullAppointmentIdIsConcealedAsNotFoundAfterAuthorization` / `notifyStatusChangeWithEmptyAppointmentIdIsConcealedAsNotFoundAfterAuthorization`: null/empty appointmentId after auth => scoped lookup miss => 404.

## Findings
- Plan-review (before code): NO-GO returned; Required gaps addressed before coding (explicit N/A mappings in Javadoc, concrete case list, 403-vs-404 distinction, worker-safe gate commands). No remaining Required gap.
- N/A mappings (real behavior): no role parameter in `PatientAppointmentService` (authorization is verified link only; wrong-principal/unlinked denied 403 before read/side effect). No idempotency-key input (real protections: confirm replay 422, revoke idempotent, duplicate invalid-token disposition no-op, same-patient re-register accepted, CAS-0 stale => 412). No max-length validation (large values pass through). No timezone conversion (Instant/facilityTimeZone opaque pass-through). Cross-tenant/other-scope enforced by tenant-scoped ports/RLS; service-level analogue in this unit test is 404 concealment on scoped lookup miss and 403 on missing link. Real PostgreSQL/FORCE RLS isolation is covered by existing integration tests (e.g. `apps/api/src/test/java/com/aurevia/it/messaging/PatientAppointmentHttpIntegrationTest.java`, `apps/api/src/test/java/com/aurevia/messaging/appointments/JdbcPatientAppointmentStoreTest.java`) — not re-run by this worker.
- Optional reviewer suggestions applied: added `save(invalidate)` assertion on max-length unknown disposition case; added `findByTokenId`/`allows` never-called assertions for consistency on blank/null guard cases. No behavior change.
- No production bug found.

## Review verdicts
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers
- For `PatientAppointmentService`, "wrong role" and "idempotency key" are template cases with no service input; map them to verified-link denial and existing replay/CAS protections in Javadoc instead of inventing API.
- Distinguish 403 (unlinked/authorize fails before read) from 404 (scoped lookup miss after auth) when writing cross-tenant concealment tests.

## Why this is not finished
- Task change is complete (scoped test added, targeted tests + SpotBugs green, 3 required reviewers GO). `scripts/quick-check.sh` was run as the end gate but exited 1 due to unrelated pre-existing/environment script-test failures (no files I changed). Failures observed:
  - `test_check_pack.PackTests.test_committed_opencode_json_is_generated` / `test_simulated_user_skills_need_no_process_sections` / `test_system_namespace_skill_is_not_a_project_skill`: `.opencode/opencode.json` reported stale by pack check in this worktree (I did not touch opencode/pack; worker cannot edit protected files).
  - `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`: empty archives list in this environment.
  - `test_process_env.ProductionBoundar
