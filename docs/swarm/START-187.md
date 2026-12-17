# START-187 · API: edge-case tests for `PrescriptionController`

PR #2022, tested branch tip e16a8269f8753f418de97d4ad878c99f9a08c728.

Task: START-187

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `PrescriptionControllerEdgeCasesTest` (MockMvc, real controller + real `PrescriptionService` + mocked repository/audit/transactions) to pin HTTP-boundary edge cases for prescription draft create/read/select (RX-01, ARC-02). No production code, migration, or OpenAPI changes.

## Affected requirements
- RX-01 (prescription draft create/read/select boundary, validation, stale version precondition)
- ARC-02 (tenant/role enforcement, deny/concealment as not found, DENIED audit)

## Risk class
Routine (test-only, no production behavior change).

## Review owner
Primary agent (ORCA) with read-only reviewer verdicts recorded below.

## Data changes
None.

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior: wrong role (`tenant_admin` create, `privacy_auditor` select) returns 403 `FORBIDDEN` with DENIED audit and no mutation; missing draft returns 404 `NOT_FOUND` (concealed) with DENIED audit; stale select version returns 412 with DENIED audit and no select/override mutation.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 7b5e2abb6846f61f2801b98840e75998d1f335b8 (tests run on this HEAD plus the new untracked test file; no commit created before checks).

Commands run:
```sh
mvn -f apps/api/pom.xml -Dtest=PrescriptionControllerEdgeCasesTest test
```
Final lines (after fix for coverage-auditor Required finding):
```
[INFO] Tests run: 23, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 3.081 s -- in com.aurevia.prescription.PrescriptionControllerEdgeCasesTest
[INFO] Tests run: 23, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  26.653 s
[INFO] Finished at: 2026-12-17T08:37:58Z
```

```sh
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
```
Final lines:
```
EXIT:0
```

## Coverage
Test-only change (new test file only); no production lines/branches added. Coverage command/result for production code not applicable to this diff (no production file touched). JaCoCo full gate is run by integrator/Delivery (per AGENTS.md swarm note).

New test cases / boundary branches exercised:
- `createRejectsNullPatientIdOverHttp` — null patientId -> 422 `INVALID_PATIENTID`, no auth/mutation (validation before execute).
- `createRejectsBlankPatientIdOverHttp` — blank patientId -> 422 `INVALID_PATIENTID`.
- `createRejectsMalformedPatientIdOverHttp` — malformed UUID patientId -> 422 `INVALID_PATIENTID`.
- `createRejectsOversizedEncounterReferenceOverHttp` — encounterReference length 129 -> 422 `INVALID_ENCOUNTERREFERENCE`.
- `createRejectsOversizedDestinationOverHttp` — destination length 129 -> 422 `INVALID_DESTINATION`.
- `createAcceptsMaxLengthOptionalFieldsOverHttp` — encounterReference/destination length 128 accepted, 201, values passed through to insertDraft.
- `createAcceptsArabicRtlAndEmojiTextOverHttp` — Arabic + RTL mark + emoji accepted and passed through, 201, SUCCESS audit asserted.
- `createRejectsWrongRoleOverHttp` — `tenant_admin` create denied 403 `FORBIDDEN`, DENIED audit, no patientExists/insertDraft.
- `getConcealsMissingDraftAsNotFoundOverHttp` — missing/cross-tenant draft read returns 404 `NOT_FOUND`, DENIED audit, no override read. (Mock-empty proves service concealment decision only; real FORCE RLS isolation cited: `PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing`.)
- `selectRejectsNullCatalogEntryIdOverHttp` — null catalogEntryId -> 422 `INVALID_CATALOGENTRYID`, no service execution.
- `selectRejectsBlankCatalogEntryIdOverHttp` — blank catalogEntryId -> 422 `INVALID_CATALOGENTRYID`, no service execution.
- `selectRejectsBlankDoseValueOverHttp` — blank doseValue -> 422 `INVALID_DOSEVALUE`.
- `selectRejectsOversizedDoseValueOverHttp` — doseValue length 33 -> 422 `INVALID_DOSEVALUE`.
- `selectRejectsOversizedInstructionsOverHttp` — instructions length 1001 -> 422 `INVALID_INSTRUCTIONS`.
- `selectRejectsNegativeRefillsOverHttp` — refills -1 -> 422 `INVALID_REFILLS`.
- `selectRejectsRefillsAboveMaxOverHttp` — refills 13 -> 422 `INVALID_REFILLS`.
- `selectAcceptsMaxLengthFieldsAndRefillsUpperBoundOverHttp` — doseValue 32, instructions 1000, refills 12 pass validation and reach service lookup (404 mock-empty).
- `selectAcceptsRefillsLowerBoundAndUnicodeTextOverHttp` — refills 0 and Arabic/RTL/emoji text pass validation and reach service lookup (404 mock-empty).
- `selectRejectsWrongRoleOverHttp` — `privacy_auditor` select denied 403, DENIED audit, no loadForUpdate/select mutation.
- `selectConcealsMissingDraftAsNotFoundOverHttp` — missing/cross-tenant draft returns 404 `NOT_FOUND`, DENIED audit, no select mutation.
- `selectRejectsStaleVersionOverHttp` — stale If-Match (1 vs version 2) -> 412 `STALE_VERSION`, no select/override mutation, DENIED audit.
- `selectMissingIfMatchReturnsPreconditionRequiredOverHttp` — missing If-Match -> 428 `PRECONDITION_REQUIRED` at controller boundary, no service execution.
- `selectMalformedIfMatchReturnsInvalidIfMatchOverHttp` — malformed If-Match -> 422 `INVALID_IF_MATCH` at controller boundary, no service execution.

## Clinical and architecture review
Not required (test-only change; no signed data, cross-org sharing, patient association, prescribing logic, or critical-results behavior changed).

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Existing tests already covered service-level validation/concealment (PrescriptionServiceEdgeCasesTest) and integration HTTP refusals/replay (PrescriptionNegativePathsTest). The gap was controller-boundary MockMvc coverage for PrescriptionController (If-Match parsing, request binding, 403/404/412/428/422 mapping) which this test adds.
- Not applicable (no real input, so no fabricated test): no idempotency-key request field on these prescription-draft endpoints; no concurrent same-key controller input. Nearest durable replay/duplicate protection is covered by `PrescriptionNegativePathsTest` (keyed replay/conflict/revocation cases). No date/time/facility-timezone request field exists; timestamps are server/DB-generated and clock/Instant boundary behavior is covered by `PrescriptionServiceEdgeCasesTest`.
- Coverage-auditor Required finding addressed: added `selectRejectsBlankCatalogEntryIdOverHttp` (blank catalogEntryId -> 422) and reran tests (23/0/0). Optional cleanup applied: removed unused import and added audit SUCCESS assertion on unicode create acceptance test.

## Lessons for workers
- For prescription-draft controller edge cases, prefer the RxControllerEdgeCasesTest MockMvc pattern (real controller+service, mocked repo/audit/TransactionTemplate, synthetic-auth interceptor) and assert controller-boundary concerns (If-Match parsing, HTTP status/code mapping) that service-only tests cannot see.
- When a case template mentions idempotency keys or timezone/date inputs, confirm the actual request shape first; map to nearest real protection and document N/A instead of fabricating a test.

## Why this is not finished
n/a (completed within scope).
