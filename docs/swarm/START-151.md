# START-151 · API: edge-case tests for `OnboardingImportService`

PR #1981, tested branch tip 0c4e7deab33bef566d2c2ee375a3ca3e869662ca.

Task: START-151

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-151 — API: edge-case tests for `OnboardingImportService`

## Summary

Added `OnboardingImportServiceEdgeCasesTest` (test-only) covering real edge-case behavior of `OnboardingImportService.dryRun` / `toImportedRecords` for OPS-08 onboarding dry-run/provenance. No production code, existing tests, contracts, or migrations changed.

Mapped templated cases to actual service inputs before writing tests. `OnboardingImportService` is a pure computation with no auth/role parameter, no tenant context/store lookup, no version precondition/If-Match compare, no idempotency key, and no time parsing/timezone logic.

## Affected requirements

- OPS-07 (onboarding/import policy context) — exercised indirectly as manifest envelope validation behavior remains deterministic; no OPS-07 behavior changed.
- ARC-02 (tenant isolation) — no tenant lookup/input exists in this pure service; no fake isolation test added. Isolation is enforced at platform/store layers, not by this class.

## Risk class

- Routine (test-only edge-case coverage for existing pure service behavior; no production code, contract, migration, or security boundary change).

## Review owner

- orca (worker) with read-only reviewer verdicts recorded below.

## Data changes

- none

## Authorization boundaries and audit events

- none (no production code changed; service has no auth/tenant/audit inputs).

## Migration and rollout considerations

- none

## Clinical and architecture review

- none (test-only; no clinical workflow, persistence, or architecture change).

## Acceptance criteria mapping

1. Read service + importing models + existing tests: inspected `OnboardingImportService.java`, `ImportManifest/ImportRecord/ImportAttachment/FieldMapping/ImportProvenance/ImportDigests/HistoricalSignature/ImportedRecord/DryRunReport/ImportBatch.java`, and `OnboardingImportServiceTest.java`. Identified missing exercised cases: null manifest, null/empty envelope strings, null/empty sourceId, very long opaque values, Unicode/RTL/emoji, signedAt midnight/DST/offset opaque strings, negative/MAX manifestVersion, repeated deterministic evaluation.
2. Added one new test class `OnboardingImportServiceEdgeCasesTest` using same fixtures/style.
3. Asserted only behavior code has today; no failing bug test added.
4. No production/contract/migration changes. Ran package tests and SpotBugs.
5. Missing/unapplicable inputs documented below.

Tested revision: cd0a5bbbdef8108149753758271b55a1110b0123

## Test evidence

Commands run (from /__w/Aurevia-Care/Aurevia-Care):

```sh
git rev-parse HEAD
# cd0a5bbbdef8108149753758271b55a1110b0123

mvn -B -f apps/api/pom.xml -Dtest='OnboardingImportService*Test' test
# Tests run: 37, Failures: 0, Errors: 0, Skipped: 0
# BUILD SUCCESS
# Total time:  25.833 s

mvn -B -f apps/api/pom.xml -Dtest='com.aurevia.tenant.importing.*Test' test
# Tests run: 75, Failures: 0, Errors: 0, Skipped: 0
# BUILD SUCCESS
# Total time:  27.719 s

mvn -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check
# BugInstance size is 0
# Error size is 0
# No errors/warnings found
# BUILD SUCCESS
# Total time:  38.595 s
```

## Coverage

No production code or production branch changed (test-only change in `apps/api/src/test/java/com/aurevia/tenant/importing/OnboardingImportServiceEdgeCasesTest.java`). Therefore there are no new/changed production branches requiring a new production-branch coverage mapping.

New/changed test cases and the existing production behavior they exercise:
- `dryRunNullManifestThrowsNullPointerException` -> `dryRun(null)` dereferences manifest (observed NPE).
- `toImportedRecordsNullManifestThrowsNullPointerException` -> `toImportedRecords(null)` dereferences manifest (observed NPE).
- `nullEnvelopeStringsAndSyntheticOnlyAreReportedAsErrors` -> `validateEnvelope` null-handling branches for schemaVersion/requirement/source/syntheticOnly.
- `emptyEnvelopeStringsAreReportedAsErrors` -> `validateEnvelope` blank/non-matching schemaVersion/requirement/source branches.
- `nullSourceIdIsReportedAsInvalid` / `emptySourceIdIsReportedAsInvalid` -> `dryRun` non-blank sourceId guard (`ImportDigests.isNonBlank` false -> `<invalid>` error).
- `veryLongOpaqueValuesAreAcceptedAndPreserved` -> no max-length/truncation in opaque non-blank fields (manifest.source, record sourceId, field values, provenance sourceSystem/sourceVersion, signature issuer); `toImportedRecords` preserves projected values.
- `unicodeArabicRtlMarkAndEmojiArePreservedAndDeterministic` -> UTF-8 canonicalization/identity path handles non-ASCII; dryRun deterministic; projection preserves Unicode.
- `signedAtMidnightDstAndFacilityOffsetStringsAreAcceptedAsOpaque` -> `signatureValid` checks only non-blank signedAt/checksum/issuer; no time parsing/zone normalization.
- `manifestVersionNegativeIsErrorAndMaxIntegerIsAccepted` -> `validateEnvelope` manifestVersion null/<=0 branch and positive accepted path.
- `sameManifestEvaluatedTwiceProducesSameDryRunAndProjection` -> pure deterministic behavior (nearest real protection for repeated identical submission; no idempotency key input exists).
- `blankSignedAtIsRejectedButNonBlankOffsetIsAccepted` -> `signatureValid` blank vs non-blank signedAt branch.
- `emptyRequiredFieldValueIsReportedAsMissing` -> required-field non-blank check in `dryRun`.

Coverage gate note: worker ran targeted package tests + SpotBugs; full JaCoCo/integration gate is left to integrator/Delivery per AGENTS instructions. Optional fixture-consistency fix applied after review (batch recordIds aligned with record ids in unicode/DST-offset tests); targeted tests rerun: `Tests run: 37, Failures: 0, Errors: 0, Skipped: 0, BUILD SUCCESS`.

## Findings

- No production bug found. No production code changed.
- N/A templated cases (no fake tests added):
  - Wrong role: N/A. `OnboardingImportService` has no auth/role parameter, no `SecurityContext`, no endpoint/controller in this class. Nearest real protection is outside this pure service (Spring Security/controller layer).
  - Other-tenant id / cross-tenant lookup: N/A. Service has no tenant context and performs no store lookup by identifier; manifest is input data only. It cannot return "not found" for another tenant because it does not read tenant-owned records. Nearest real protection is ARC-02 RLS/tenant-scoped stores at persistence/API layers.
  - Stale version precondition: N/A as optimistic-lock/If-Match/stored-version compare (no stored version input). Real version-envelope behavior covered: null/0 negative rejected, positive/Integer.MAX_VALUE accepted.
  - Same idempotency key twice/concurrently: N/A. No idempotency key/input and no persistence side effect. Nearest real protection = pure deterministic computation (`dryRun`/`toImportedRecords` same input yields same result). No concurrent store race exists in this class.
  - Midnight/DST/facility timezone behavior: N/A as timezone parsing/conversion logic. `signedAt` is validated as non-blank only; midnight/Z/offset/DST-like strings are accepted as opaque values and preserved unchanged.
- Plan reviewer (pre-code) returned NO-GO with Required gaps; gaps fixed before finalizing: long-input test limited to opaque/non-blank fields (not equality-constrained envelope/mapping values) and SpotBugs command recorded with compile in same invocation.

## Review verdicts

- plan-reviewer: Required gaps fixed after initial NO-GO (opaque long-field scope clarified; SpotBugs compile+check command used); plan constraints satisfied.
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers

- For pure services with no auth/tenant/store/idempotency/time fields, map templated edge-case prompts to the nearest real behavior and record N/A with the exact missing input; do not fabricate security/isolation tests.
