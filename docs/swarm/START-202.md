# START-202 · API: edge-case tests for `ImportController`

PR #2036, tested branch tip 5b4185b5a0f86dc8523be84450fafe1fde0b4aad.

Task: START-202

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `ImportControllerEdgeCasesTest` (test-only) for the onboarding import dry-run HTTP adapter (`ImportController` -> `OnboardingImportService`). The new tests cover missing edge cases that the existing `ImportControllerTest` and `OnboardingImportServiceEdgeCasesTest` do not exercise through the controller: null/blank field values, empty record list, max-length/Arabic/RTL-mark/emoji opaque values with deterministic replay, manifest version boundary (`-1` rejected, `Integer.MAX_VALUE` accepted), and midnight/DST/offset `signed_at` strings accepted as opaque. No production code, existing test, contract, or migration was changed.

## Affected requirements

- OPS-07 (onboarding/import validation boundary; deterministic dry-run report protects later chart data)
- ARC-02 (tenant isolation reviewed: not applicable to this pure-computation endpoint because no tenant context/lookup/store exists; no isolation claim asserted)

## Risk class

Routine (test-only, no production behavior change).

## Review owner

senior-backend (test-engineer / code-reviewer / coverage-auditor / devsecops consulted).

## Data changes

none

## Authorization boundaries and audit events

none. `ImportController`/`OnboardingImportService` have no auth/role annotation or check and no tenant context; wrong-role and cross-tenant cases are documented as N/A in the test Javadoc (no fabricated security behavior).

## Migration and rollout considerations

none

## Test evidence

Tested revision: 5fc82d2dcbe752ef5aaaa49e8773fcb63ecc5893

Entry point to test trace: `POST /api/v1/tenant/imports/dry-run` -> `ImportController.dryRun` -> `OnboardingImportService.dryRun` (pure computation, no store). Exercised by `ImportControllerEdgeCasesTest` via standalone MockMvc with real `OnboardingImportService` (same style as `ImportControllerTest`).

Commands run (from repo root):

1. `mvn -f apps/api/pom.xml -Dtest=ImportControllerEdgeCasesTest,ImportControllerTest test`
   - Final lines:
     - `Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.442 s -- in com.aurevia.tenant.importing.ImportControllerEdgeCasesTest`
     - `Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.030 s -- in com.aurevia.tenant.importing.ImportControllerTest`
     - `Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`
     - `BUILD SUCCESS`
     - `Total time:  17.398 s`

2. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Final line/result: exit code 0 (no SpotBugs findings/output).

## Coverage

Test-only change; no production code or branch was added or modified. New/changed production branches: none.

New test cases and the real behavior/branches they exercise:

- `dryRunReportsNullAndBlankFieldValuesAsErrors` -> exercises HTTP deserialization of null/blank values and service validation branches: null source_id (`<invalid>: invalid source_id`), blank required field (`<invalid>: missing required field givenName`), blank `signed_at` signature rejection (`null: invalid historical signature`, asserting current raw-sourceId labeling behavior), error count.
- `dryRunReportsEmptyRecordListAsError` -> exercises empty-input boundary (`dataset.records must be non-empty`) via controller.
- `dryRunAcceptsMaxLengthUnicodeRtlAndEmojiValuesDeterministically` -> exercises max-length opaque strings and Arabic/RTL-mark/emoji acceptance, ignored unsupported field path (`note` ignored), deterministic response replay (same POST twice returns identical JSON).
- `dryRunRejectsNegativeManifestVersionAndAcceptsMaxInteger` -> exercises manifest_version boundary (`-1` error, `Integer.MAX_VALUE` accepted).
- `dryRunAcceptsMidnightDstAndOffsetSignedAtAsOpaqueStrings` -> exercises midnight/DST/offset signed_at strings accepted as opaque non-blank values.
- `dryRunSameManifestPostedTwiceReturnsIdenticalReport` -> nearest real protection for "same idempotency key twice/concurrently" (no idempotency key exists): pure dry-run returns identical report.

N/A cases (documented, no fake tests): wrong role (no auth/role input), other-tenant identifier (no tenant context/store), stale version (no If-Match; manifest_version boundary covered), same idempotency key twice/concurrently (no key; replay covered), facility time zones (no timezone field; opaque signed_at covered).

Coverage command/result for touched area: `mvn -f apps/api/pom.xml -Dtest=ImportControllerEdgeCasesTest,ImportControllerTest test` -> `Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`. Full JaCoCo gate not run by worker (per AGENTS.md); integrator/Delivery runs it.

## Clinical and architecture review

Not required (test-only edge-case coverage for existing dry-run endpoint; no clinical workflow, persistence, or contract change).

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- senior-backend: GO
- senior-java-build: GO
- senior-spring-security: GO
- context-optimizer: GO
- test-engineer: GO
- aurevia-qa-reviewer: GO

## Findings

- Mapped required templated cases to real inputs only. No role/tenant/idempotency/stale-If-Match/facility-timezone behavior exists in `ImportController`/`OnboardingImportService`; tests assert only real behavior and N/A cases are named in test Javadoc and notes.
- Observed existing inconsistency (not changed): when `source_id` is null, validation uses label `<invalid>` for "invalid source_id" and "missing required field ..." but uses raw `record.sourceId()` (`null`) for "invalid historical signature" (`OnboardingImportService.validateProvenance`), producing `null: invalid historical signature`. The new test asserts this actual behavior and documents it.
- Null/empty JSON request body was not tested: code reading confirms `ImportManifest`/`ImportRecord` compact constructors call `List.copyOf`/`Map.copyOf` on required collections, so a body missing those collections would NPE before service validation (not a clean 4xx). This is a pre-existing risk noted by the brief; no failing/brittle test added.

## Lessons for workers

- For import dry-run controller edge tests, use standalone MockMvc + real `OnboardingImportService` and JSON payloads like `ImportControllerTest`; assert report error strings/counts because the report does not echo field values.
- When an edge-case template asks for role/tenant/idempotency/stale-version/timezone but the endpoint is pure computation with no such input, document N/A by naming the missing input and map to the nearest real protection (manifest_version boundary, deterministic replay) instead of fabricating a test.

## Why this is not finished

n/a (requested test coverage added and green; no production-code fix attempted).
