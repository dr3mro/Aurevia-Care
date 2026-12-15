# START-164 · API: edge-case tests for `FacilityService`

PR #1996, tested branch tip 7fd172953341ad7fb02a63f047fe9bd5cd07e0e9.

Task: START-164

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Add `FacilityServiceEdgeCasesTest` (unit tests only) covering missing edge cases for `FacilityService` (ARC-02 tenancy/isolation context): max-length name accepted, Arabic/RTL/emoji name accepted, empty time zone rejected, very long invalid time zone rejected, empty name rejected. No production code, contract, or migration changes.

## Affected requirements
- ARC-02

## Risk class
Routine (test-only, scoped to one new test class).

## Review owner
plan-reviewer (before coding), code-reviewer, coverage-auditor, devsecops (after).

## Data changes
none

## Authorization boundaries and audit events
No changes. Tests assert existing authorization/audit behavior through `FacilityService` (tenant context from `TenantContext`, membership/role checks via repository, audit append on read/create). Cross-tenant concealment and wrong-role denials are already covered by existing tests; this change does not weaken them.

## Migration and rollout considerations
none

## Test evidence
Tested revision: 293bb269ba81354b0ee4ba73131584f65a9c36c3

Commands (from repo root):
- `git merge --no-edit origin/main`
  - Final line: `Already up to date.`
- `mvn -q -B -f apps/api/pom.xml -Dtest=FacilityServiceEdgeCasesTest test`
  - Surefire report: `apps/api/target/surefire-reports/TEST-com.aurevia.tenancy.FacilityServiceEdgeCasesTest.xml`
  - Final result: `tests=5 failures=0 errors=0 skipped=0 time=0.932`
- `mvn -q -B -f apps/api/pom.xml -Dtest='com.aurevia.tenancy.*Test' test`
  - Final result (aggregated surefire XML): `files=5 tests=48 failures=0 errors=0 skipped=0`
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - Final line: `EXIT:0`

Entry point / proof note: this is a test-only change (no production entry point changed). Existing HTTP integration/entry-point evidence remains unchanged; no new route/controller/service wiring was added. The new tests exercise `FacilityService` directly (unit level) consistent with neighbouring service tests.

## Coverage
No production code lines/branches changed (test-only change in `apps/api/src/test/java/com/aurevia/tenancy/FacilityServiceEdgeCasesTest.java`).

Coverage evidence (touched test area):
- Command: `mvn -q -B -f apps/api/pom.xml -Dtest=FacilityServiceEdgeCasesTest test`
- Result: `tests=5 failures=0 errors=0 skipped=0 time=0.932` (Surefire)
- Command: `mvn -q -B -f apps/api/pom.xml -Dtest='com.aurevia.tenancy.*Test' test`
- Result: `files=5 tests=48 failures=0 errors=0 skipped=0`

New/changed production branches: none (no production files changed).
Existing production branches exercised by the new tests (for review trace):
- `FacilityService.create` name validation accepts max length (200) and Unicode/RTL/emoji content -> `createAcceptsMaxLengthName`, `createAcceptsArabicRtlAndEmojiName`.
- `FacilityService.create` timeZone validation rejects invalid IANA zone (`ZoneId.of` throws) for empty string -> `createRejectsEmptyTimeZone`.
- `FacilityService.create` timeZone validation rejects invalid IANA zone for very long invalid string -> `createRejectsVeryLongInvalidTimeZone`.
- `FacilityService.create` name validation rejects empty string (`isBlank()` branch) -> `createRejectsEmptyName`.

JaCoCo full gate not run by worker (per AGENTS.md/swarm rule); integrator/Delivery runs full verify.

## Clinical and architecture review
none (no clinical workflow/data-contract change; tenancy edge-case unit tests only).

## Review verdicts
- plan-reviewer: GO (initial NO-GO based on already-covered cases in other tenancy tests; evidence-corrected)
- code-reviewer: GO
- coverage-auditor: GO (optional: Arabic/RTL/emoji test asserts name only; acceptable as it proves preservation)
- devsecops: GO
- qa-reviewer: GO

## Findings
- plan-reviewer (NO-GO, then addressed): Claimed empty/blank code and wrong-role get/list were not covered. Evidence shows they are already covered: `TenancyNegativePathsTest.createRejectsEmptyCode` / `createRejectsBlankCode` cover empty+blank code (422 INVALID_CODE); `TenancyNegativePathsTest.getDeniesMissingPermission` covers wrong-role get (reception, 403 FORBIDDEN); `FacilityListServiceTest.missingPermissionIsDenied` covers wrong-role list (403 FORBIDDEN). No duplicate tests added.
- senior-backend: Confirmed real inputs are code/name/timeZone/cursor/limit; stale version N/A (no version/precondition); idempotency key N/A (no idempotency key input, nearest real protection is DuplicateKeyException -> 409 already tested); midnight/DST N/A (no date/time arithmetic, only IANA zone validation/storage). Cross-tenant is a DB/RLS property; unit test can only assert service concealment contract (already covered). Suggested adding no-repo-interaction assertion for validation-before-transaction cases.
- test-engineer: (pending/background result not required to proceed; plan already constrained by brief and existing style).
- Existing coverage confirmed (not duplicated): null/lowercase/overlong/Arabic/max code (`FacilityServiceTest`), empty/blank/short code (`TenancyNegativePathsTest`), null/blank/201 name (`FacilityServiceTest`), wrong role create/get (`FacilityServiceTest`/`TenancyNegativePathsTest`), wrong role list (`FacilityListServiceTest`), inactive membership get/list (`TenancyNegativePathsTest`/`FacilityListServiceTest`), cross-tenant concealment get (`FacilityServiceTest`/`TenancyNegativePathsTest`), invalid timezone Mars/Olympus and null-default UTC (`FacilityServiceTest`), Arabic cursor segment rejected (`FacilityListServiceTest`), duplicate code 409 (`FacilityServiceTest`).
- coverage-auditor: No new production branches (test-only). New tests have real assertions; Arabic/RTL/emoji test asserts name preservation (optional suggestion to also assert code/zone, not required).
- code-reviewer: GO, no required findings. Optional: assert code/timeZone in Arabic/RTL/emoji test for symmetry; notes plan-reviewer line normalized.
- N/A (exact missing inputs, named per AGENTS.md templated rule): FacilityService has no version precondition parameter, no idempotency-key parameter, and no date/Instant input. Stale-version case is not applicable (no version/If-Match on get/create/list). Same idempotency key sent twice/concurrently is not applicable (no idempotency key; nearest real protection is natural-key duplicate on create mapped to 409 CONFLICT, already covered by `FacilityServiceTest.mapsDuplicateToConflict` and DB unique constraint path). Dates at midnight/DST/different facility time zones are not applicable (no date/time arithmetic; service only validates/stores IANA time zone string via `ZoneId.of`, null defaults to UTC).

## Lessons for workers
- For templated edge-case stories, confirm which cases are already covered by existing tests before adding duplicates; document N/A cases by naming the exact missing service input.
