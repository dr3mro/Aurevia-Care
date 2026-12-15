# START-162 · API: edge-case tests for `SchedulingAdminService`

PR #1989, tested branch tip b28e951467e9e3e723dc306e8f29a3da4feccb75.

Task: START-162

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-162 — API: edge-case tests for `SchedulingAdminService`

## Summary
- Added `SchedulingAdminServiceEdgeCasesTest` (test-only) covering missing edge cases for `SchedulingAdminService` input validation, wrong-role/no-membership denial, and cross-tenant/not-visible lookup concealment mapping (CLN-01, ARC-02).
- No production code, existing tests, contracts, or migrations changed.
- Mapped templated cases to real service inputs. `SchedulingAdminService` has no version precondition, no idempotency-key input, and no timezone/date input; those templated cases are not applicable and were not fabricated.

Tested revision: 77575574d17a2536fe797dfd4d3eee5123e1eb63

## Requirements
- CLN-01 (scheduling admin/reference data: visit types, resources, availability rules; validated/administered by authorized role).
- ARC-02 (tenant context derived from auth/membership; fail closed on missing membership/role; tenant-scoped lookups conceal other-tenant identifiers).

## Skills loaded
- aurevia-delivery: matched (swarm worker delivery loop / task START-162).
- aurevia-senior-backend: matched (SchedulingAdminService Java/Spring service tests).
- aurevia-senior-java-build: matched (Maven/SpotBugs/test execution).
- aurevia-context-optimizer: matched (bounded context discovery).
- aurevia-test-engineer: matched (edge-case test design/coverage).
- aurevia-plan-reviewer: matched (pre-code plan review).
- aurevia-code-reviewer: matched (post-code review).
- aurevia-coverage-auditor: matched (coverage/branch audit).
- aurevia-devsecops: matched (tenant/authz/PHI review).

## Acceptance mapping
1. Read `SchedulingAdminService`, `SchedulingInputs`, `SchedulingRepository`, and existing scheduling tests; identified missing cases (max-length/boundary inputs, unicode display name, wrong-role for createResource/addAvailability/resources, other-tenant-not-found/empty, midnight LocalTime boundary). Confirmed no version/idempotency/timezone inputs exist on `SchedulingAdminService`.
2. Added `apps/api/src/test/java/com/aurevia/scheduling/SchedulingAdminServiceEdgeCasesTest.java` using same mock/TransactionTemplate/TenantContext fixture/style as `SchedulingAdminServiceTest`.
3. Assertions cover only current behavior. Found one real defensive gap (null kind NPE) and did not assert it; recorded under Findings/Why this is not finished.
4. No production code/existing test/contract/migration changed. Ran targeted tests and SpotBugs; worker-check.sh was run (see evidence).
5. Missing/NA items recorded.

## Test evidence
- `cd apps/api && mvn -q -B -Dtest=SchedulingAdminServiceTest,SchedulingAdminServiceEdgeCasesTest test`
  - `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0 -- in com.aurevia.scheduling.SchedulingAdminServiceTest`
  - `Tests run: 8, Failures: 0, Errors: 0, Skipped: 0 -- in com.aurevia.scheduling.SchedulingAdminServiceEdgeCasesTest`
- `cd /__w/Aurevia-Care/Aurevia-Care && mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - exit 0 (no SpotBugs findings; compile ran before spotbugs:check)
- `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py'` -> `Ran 2 tests ... OK`
- `python3 -I -m unittest discover -s scripts/tests -p 'test_check_names.py'` -> `Ran 9 tests ... OK`
- `bash scripts/worker-check.sh` (captured to `/tmp/aurevia-orca.3Scv3k/worker-check.out`, EXIT:1)
  - Failed during `scripts/quick-check.sh` python suite on issues unrelated to this test-only change (no scripts/opencode/workflow edits): `test_check_pack` opencode.json stale assertions (3 tests) — per AGENTS.md (01323000) opencode.json stale is not a known false positive and indicates real drift; integrator must confirm/fix on merge base. Also `test_daily_archives_keep_the_documented_dated_shape` (1) and `test_run_gate_reaps_a_started_background_descendant` process-reap flake (1) failed in this worker (pre-existing/unrelated). SpotBugs, targeted unit tests, and Java naming/Javadoc convention checks for this change passed.

## Coverage
Targeted command (execution evidence): `cd apps/api && mvn -q -B -Dtest=SchedulingAdminServiceTest,SchedulingAdminServiceEdgeCasesTest test` — 17 tests, 0 failures, 0 errors, 0 skipped (9 + 8).
SpotBugs command (compile first): `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` — exit 0.
JaCoCo percentage not claimed by worker (full JaCoCo is integrator gate). New test cases/branches covered:

| Case / branch | Test |
|---|---|
| createVisitType null code -> 422 INVALID_CODE | `rejectsEmptyNullAndTooLongCodes` |
| createVisitType blank code -> 422 INVALID_CODE | `rejectsEmptyNullAndTooLongCodes` |
| createVisitType 33-char code -> 422 INVALID_CODE | `rejectsEmptyNullAndTooLongCodes` |
| createVisitType 32-char code accepted + duration 5 boundary inserted/returned | `acceptsMaxLengthCodesAndBoundaryDurations` |
| createVisitType 32-char code + duration 480 boundary inserted/returned | `acceptsMaxLengthCodesAndBoundaryDurations` |
| createVisitType duration null/0/4/481 -> 422 INVALID_DURATION | `rejectsNullAndBoundaryDurations` |
| createResource null/blank facilityCode -> 422 INVALID_FACILITYCODE | `rejectsEmptyNullAndTooLongCodes` |
| createResource 32-char facilityCode accepted format reaches lookup, missing facility -> 404 NOT_FOUND | `acceptsMaxLengthCodesAndBoundaryDurations` |
| createResource blank/33-char resource code -> 422 INVALID_CODE | `rejectsEmptyNullAndTooLongCodes` |
| createResource null/blank/201-char displayName -> 422 INVALID_DISPLAYNAME | `rejectsInvalidTextAndWeekdayAndLocalTimeInputs` |
| createResource 200-char displayName accepted/passed through | `acceptsUnicodeDisplayNameAndRejectsNonAsciiCodes` |
| createResource Unicode/RTL/emoji displayName accepted and passed/stored as given | `acceptsUnicodeDisplayNameAndRejectsNonAsciiCodes` |
| createResource non-ASCII facility/resource code rejected -> 422 | `acceptsUnicodeDisplayNameAndRejectsNonAsciiCodes` |
| createResource wrong role (reception, membership present) -> 403, no facility lookup/insert | `deniesWrongRoleAndMissingMembership` |
| createResource no active membership -> 403, no facility lookup/insert | `deniesWrongRoleAndMissingMembership` |
| createResource other-tenant/missing facility lookup -> 404 NOT_FOUND, no insert | `treatsOtherTenantIdentifiersAsNotFoundOrEmpty` |
| addAvailability null/blank/33-char resourceCode -> 422 INVALID_RESOURCECODE | `rejectsEmptyNullAndTooLongCodes` |
| addAvailability weekday null/0/8 -> 422 INVALID_WEEKDAY | `rejectsInvalidTextAndWeekdayAndLocalTimeInputs` |
| addAvailability startLocal null/blank/invalid format -> 422 INVALID_STARTLOCAL | `rejectsInvalidTextAndWeekdayAndLocalTimeInputs` |
| addAvailability endLocal null/invalid format -> 422 INVALID_ENDLOCAL | `rejectsInvalidTextAndWeekdayAndLocalTimeInputs` |
| addAvailability midnight boundary 00:00-00:30 accepted | `acceptsMidnightBoundaryAndRejectsNonPositiveWindow` |
| addAvailability 00:00-00:00 rejected -> 422 INVALID_WINDOW | `acceptsMidnightBoundaryAndRejectsNonPositiveWindow` |
| addAvailability invalid 24:00 format -> 422 INVALID_STARTLOCAL | `acceptsMidnightBoundaryAndRejectsNonPositiveWindow` |
| addAvailability wrong role (clinician, membership present) -> 403, no resource lookup/insert | `deniesWrongRoleAndMissingMembership` |
| addAvailability no active membership -> 403, no lookup/insert | `deniesWrongRoleAndMissingMembership` |
| addAvailability other-tenant/missing resource -> 404 NOT_FOUND, no insert | `treatsOtherTenantIdentifiersAsNotFoundOrEmpty` |
| resources null/blank facilityCode -> 422 INVALID_FACILITYCODE | `rejectsEmptyNullAndTooLongCodes` |
| resources wrong role (clinician) -> 403, no resources repo call | `deniesWrongRoleAndMissingMembership` |
| resources no active membership -> 403 | `deniesWrongRoleAndMissingMembership` |
| resources other-tenant/unknow
