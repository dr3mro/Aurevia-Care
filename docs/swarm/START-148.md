# START-148 · API: edge-case tests for `PrescriptionService`

PR #1976, tested branch tip 8c7d3796d5d48cc8d764243aeae4a2dd73ca4c95.

Task: START-148

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `PrescriptionServiceEdgeCasesTest` (RX-01, ARC-02) covering missing service-level edge cases for `PrescriptionService` with deterministic Mockito unit tests. No production code, existing tests, contracts, or migrations changed.

## Affected requirements
- RX-01
- ARC-02

## Risk class
Routine (test-only, scoped to one new test class).

## Review owner
orca (worker)

## Data changes
none

## Authorization boundaries and audit events
No changes. Tests assert existing behavior: wrong-role callers (active membership, role not permitted) receive 403 FORBIDDEN with DENIED audit and no mutation; cross-tenant/missing resources return 404 NOT_FOUND (concealment decision).

## Migration and rollout considerations
none

## Test evidence
Tested revision: 3b2e9bd8da0b602f6490340db15a57a20fdd0345

Commands run (all from repo root):

1. New test class
   Command: `mvn -f apps/api/pom.xml -pl . -Dtest='PrescriptionServiceEdgeCasesTest' test`
   Final lines:
   `[INFO] Tests run: 31, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.616 s -- in com.aurevia.prescription.PrescriptionServiceEdgeCasesTest`
   `[INFO] Tests run: 31, Failures: 0, Errors: 0, Skipped: 0`
   `[INFO] BUILD SUCCESS`
   `[INFO] Total time:  30.013 s`

2. Prescription package unit tests (integration-tagged excluded)
   Command: `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.prescription.*Test,com.aurevia.prescription.rx.*Test,com.aurevia.prescription.clauses.*Test' -DexcludedGroups=integration test`
   Final lines:
   `[INFO] Tests run: 141, Failures: 0, Errors: 0, Skipped: 0`
   `[INFO] BUILD SUCCESS`
   `[INFO] Total time:  28.601 s`

3. SpotBugs (compiled first; no bare spotbugs:check)
   Command: `mvn -f apps/api/pom.xml -pl . -DskipTests compile spotbugs:check`
   Final lines:
   `[INFO] BugInstance size is 0`
   `[INFO] Error size is 0`
   `[INFO] No errors/warnings found`
   `[INFO] BUILD SUCCESS`
   `[INFO] Total time:  36.157 s`

## Coverage
No production code changed (test-only). New test class: `apps/api/src/test/java/com/aurevia/prescription/PrescriptionServiceEdgeCasesTest.java` (31 tests).

New/changed production branches: none.

Test-to-case mapping (requested edge cases):
- Null/blank/empty input: `createDraftRejectsNullPatientId` (uuid null -> INVALID_PATIENTID, no repo access), `createDraftRejectsBlankPatientId` (blank uuid), `selectMedicationRejectsNullCatalogEntryId` (null catalog entry id), `selectMedicationRejectsNullDoseValue` (text null), `selectMedicationRejectsEmptyDoseValue` (text blank), `checkAllergiesRejectsBlankDraftId` (blank id), `catalogVersionRejectsNullDraftId`, `getRejectsNullDraftId`, `blankOptionalFieldsAreAcceptedAsAbsentOnCreateDraft` (blank optional encounterReference/destination normalize to null and creation proceeds).
- Maximum-length input: `createDraftAcceptsMaxLengthOptionalFields` (encounterReference/destination length 128 accepted; reaches patientExists/insert), `createDraftRejectsEncounterReferenceLongerThanMax` (129 -> INVALID_ENCOUNTERREFERENCE), `createDraftRejectsDestinationLongerThanMax` (129), `selectMedicationAcceptsMaxLengthTextAndRefillsBoundary` (doseValue length 32, instructions length 1000, refills 12 accepted; passes validation and reaches missing-draft 404), `selectMedicationRejectsDoseValueLongerThanMax` (33 -> INVALID_DOSEVALUE), `selectMedicationRejectsRefillsAboveMax` (13), `selectMedicationRejectsNegativeRefills` (-1), `searchCatalogAcceptsMaxLengthQueryAndFormulation` (query 128/formulation 64 accepted), `searchCatalogRejectsFormulationLongerThanMax` (65).
- Arabic/RTL/emoji text: `createDraftAcceptsArabicRtlAndEmojiText` (Arabic + RTL mark U+200F + emoji accepted in encounterReference/destination; reaches patientExists), `selectMedicationAcceptsUnicodeInstructions` (Arabic/RTL/emoji instructions pass validation; reaches missing-draft 404), `searchCatalogAcceptsUnicodeQuery` (Arabic query accepted).
- Wrong role: `createDraftDeniedForTenantAdminRole` (active membership, tenant_admin role -> 403 FORBIDDEN "missing RX_CREATE_DRAFT permission", DENIED audit, no patientExists), `selectMedicationDeniedForPrivacyAuditorRole` (privacy_auditor -> 403, DENIED audit, no loadForUpdate).
- Cross-tenant identifier / looks like not found: `createDraftConcealsPatientNotVisibleInTenant` (patientExists false -> 404 NOT_FOUND), `getConcealsMissingDraft` (find empty -> 404), `catalogVersionConcealsMissingDraft`, `checkAllergiesConcealsMissingDraft`, `selectMedicationConcealsMissingDraft`. Comment in tests: mock-empty lookup proves concealment decision only; real PostgreSQL FORCE RLS proven by `PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing`.
- Stale version: `selectMedicationRejectsStaleVersionWithoutMutation` (expectedVersion 1 vs current 2 -> 412 STALE_VERSION, DENIED audit, no selectMedication mutation, no insertOverride).
- Same idempotency key twice / at the same time: NOT APPLICABLE (no idempotency-key parameter in `PrescriptionService`; idempotency/durable replay is handled at HTTP idempotency layer, covered by `PrescriptionNegativePathsTest` identical-retry/replay tests). "Same time"/concurrent is not a deterministic service-level input and would be racy; no fabricated test added. Exact missing input: `idempotencyKey` parameter (none on `PrescriptionService` methods).
- Midnight/DST/facility time zones: no date/time request field on `PrescriptionService` and no facility-time-zone input. Nearest real protection is injected `Clock.instant()` compared by `DrugEntry.effectiveAt(Instant)`. Covered by `searchCatalogUsesInstantAtMidnightBoundary` (fixed clock at 2026-11-20T00:00:00Z midnight UTC boundary; approved effective entry returned) and `searchCatalogUsesInstantAcrossDstSpringForward` (fixed clock at 2026-03-08T07:00:00Z US DST spring-forward instant; approved effective entry returned). Exact missing input: date/time/time-zone request field (none).

## Clinical and architecture review
none (test-only; no clinical workflow or architecture change)

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO (optional: strengthen blank-optional normalization assertion by capturing insert args; make clock-boundary tests boundary-sensitive; remove unused imports; assert NOT_FOUND code in selectMedicationAcceptsUnicodeInstructions)
- coverage-auditor: GO (optional: add NOT_FOUND code assertion in selectMedicationAcceptsUnicodeInstructions; add route assertion in searchCatalogUsesInstantAcrossDstSpringForward)
- devsecops: GO
- qa-reviewer: GO

## Findings
- Existing service-level coverage already included: UUID canonicalization/null/malformed (`PrescriptionInputsUuidTest`), search too-long query/denied inactive subject (`VersionedPrescriptionCatalogTest`), catalog version read/invalid id/invisible draft, route mismatch, unapproved/retired/future catalog entries, selection stores catalog version. Integration `PrescriptionNegativePathsTest` already covers wrong role (reception) over HTTP, cross-tenant 404 concealment with FORCE RLS, stale version replay 412, and idempotency-key replay/reuse (HTTP layer).
- Missing cases added at service level: null/blank/empty required and optional inputs across service methods, max-length accept/reject boundaries (text/optionalText/refills/query/formulation), Arabic/RTL-mark/emoji Unicode acceptance, wrong-role denial for tenant_admin/privacy_auditor with DENIED audit and no mutation, cross-tenant/missing lookup concealment as 404 across get/catalogVersion/checkAllergies/selectMedication/createDraft, stale version 412 with DENIED audit and no mutation, midnight/DST clock-instant boundary behavior.
- N/A (exact missing inputs): idempotency key (no `idempotencyKey` parameter on `PrescriptionService`; HTTP layer owns it). Date/time/facility time zone (no date/time/time-zone request field; `Clock`/`Instant` is the nearest real protection).
- No real bug found; no pr
