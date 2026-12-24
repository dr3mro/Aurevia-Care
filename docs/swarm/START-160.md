# START-160 · API: edge-case tests for `TrendService`

PR #1986, tested branch tip 80dad467228ce6ac93cc3c5dbb204904c944346c.

Task: START-160

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `TrendServiceEdgeCasesTest` (test-only) covering missing TrendService edge cases for XCH-01 input/provenance validation and ARC-02 tenant/role fail-closed behavior. No production code, contracts, migrations, or existing tests changed.

## Affected requirements
- XCH-01
- ARC-02

## Risk class
Routine (new unit tests only; no production behavior change).

## Review owner
orca

## Data changes
None.

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior: wrong role (`privacy_auditor`) is denied with 403 + DENIED audit for observation record, trend read, and comparability definition; cross-tenant patient identifier on record is concealed as 404 NOT_FOUND with no insert/audit success.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 0968468d4f1f433284212c5388edfd118bf77f07

Commands (from repo root):
- `git rev-parse HEAD` -> `0968468d4f1f433284212c5388edfd118bf77f07`
- `mvn -f apps/api/pom.xml -q -B -Dtest=TrendServiceEdgeCasesTest test > /tmp/opencode/mvn-start160.out 2>&1; echo EXIT:$?; tail -20 /tmp/opencode/mvn-start160.out` -> `EXIT:0` (only Mockito/Byte Buddy agent warnings on stderr/stdout tail)
- `grep -E 'tests=|failures=|errors=' apps/api/target/surefire-reports/TEST-com.aurevia.exchange.trend.TrendServiceEdgeCasesTest.xml | head -2` -> `... tests="13" errors="0" skipped="0" failures="0" ...`
- `mvn -f apps/api/pom.xml -q -B -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check > /tmp/opencode/mvn-start160-spotbugs.out 2>&1; echo EXIT:$?; tail -10 /tmp/opencode/mvn-start160-spotbugs.out` -> `EXIT:0`
- Re-run after FORCE-RLS citation comment fix: `mvn -f apps/api/pom.xml -q -B -Dtest=TrendServiceEdgeCasesTest test > /tmp/opencode/mvn-start160-2.out 2>&1; echo EXIT:$?` -> `EXIT:0` (13 tests, 0 failures, 0 errors)

Entry point to test trace: `TrendService.recordObservation/defineComparability/readTrend` (XCH-01 validation/provenance path, ARC-02 authorize/tenant concealment) exercised directly by `com.aurevia.exchange.trend.TrendServiceEdgeCasesTest`.

## Coverage
Coverage command/result (touched area): `mvn -f apps/api/pom.xml -q -B -Dtest=TrendServiceEdgeCasesTest test` (targeted) -> 13 tests, 0 failures, 0 errors. Full JaCoCo/integrator gate not run by worker (per AGENTS rule); no production Java changed.

New/changed branches/cases and tests (all in `TrendServiceEdgeCasesTest`):
- `recordObservation` null patientId -> 422 `INVALID_INPUT` / no tx,no insert: `recordObservationRejectsNullAndBlankPatientIdBeforeTransaction`
- `recordObservation` empty (`""`) patientId -> 422 / no tx: same test
- `recordObservation` blank (`"   "`) patientId -> 422 / no tx: same test
- `recordObservation` null effectiveAt -> 422 `INVALID_INPUT` / no tx: `recordObservationRejectsNullAndBlankEffectiveAtBeforeTransaction`
- `recordObservation` blank effectiveAt -> 422 / no tx: same test
- `recordObservation` null testCode -> 422 `INVALID_TEST_CODE` (TrendObservation validation) / no tx: `recordObservationRejectsNullAndBlankTestCodeBeforeTransaction`
- `recordObservation` blank testCode -> 422 `INVALID_TEST_CODE` / no tx: same test
- `recordObservation` null comparabilityGroup -> 422 `INVALID_COMPARABILITY_GROUP` / no tx: `recordObservationRejectsNullAndBlankComparabilityGroupAndRevisionStatus`
- `recordObservation` blank comparabilityGroup -> 422 `INVALID_COMPARABILITY_GROUP` / no tx: same test
- `recordObservation` null revisionStatus -> 422 `INVALID_REVISION_STATUS` / no tx: same test
- `recordObservation` blank revisionStatus -> 422 `INVALID_REVISION_STATUS` / no tx: same test
- `defineComparability` null/blank testCode -> 422 `INVALID_INPUT` / no tx,no version lookup: `defineComparabilityRejectsNullAndBlankInputsBeforeTransaction`
- `defineComparability` null/blank canonicalUnit -> 422 `INVALID_INPUT`: same test
- `defineComparability` null/empty comparabilityGroup -> 422 `INVALID_INPUT`: same test
- `readTrend` null/blank patientId -> 422 `INVALID_INPUT` / no tx: `readTrendRejectsNullAndBlankInputsBeforeTransaction`
- `readTrend` empty testCode -> 422 `INVALID_INPUT` / no tx: same test
- Unicode/Arabic/RTL marks/emoji in text fields accepted and passed through: `recordObservationAcceptsUnicodeRtlAndEmojiTextFields` (asserts Arabic display contains `\u200F`/`\u202B`, emoji/RTL values, captor pass-through)
- Maximum-length (1024-char) text fields accepted and passed through unchanged: `recordObservationAcceptsMaximumLengthTextFields`
- Wrong role (privacy_auditor, non-clinical) on record -> 403 `FORBIDDEN` + DENIED audit, no patientExists/insert: `recordObservationRejectsNonClinicalRoleAndAuditsDenial`
- Wrong role (privacy_auditor) on read -> 403 + DENIED audit, no patientExists/observations read: `readTrendRejectsNonClinicalRoleAndAuditsDenial`
- Wrong role (privacy_auditor, non-admin) on define comparability -> 403 + DENIED audit, no version/insert: `defineComparabilityRejectsNonAdminRoleAndAuditsDenial`
- Cross-tenant patient identifier on record (patientExists=false) concealed as 404 `NOT_FOUND`, no insert/success audit: `recordObservationConcealsCrossTenantPatientAsNotFound` (mock-backed service concealment decision only; real PostgreSQL FORCE RLS/HTTP isolation cited in test: `com.aurevia.it.exchangetrend.TrendingTest#tenantsStayIsolatedAndRolesAreEnforced`)
- Midnight UTC instant accepted/normalized: `recordObservationAcceptsMidnightAndOffsetInstantsAndNormalizesThem` (`2026-09-10T00:00:00Z`)
- Facility timezone offset +03:00 normalized to UTC instant: same test
- Different facility timezone offset -05:00 normalized to UTC instant: same test
- DST-fall style offset +02:00 normalized to UTC instant: same test

## Clinical and architecture review
Not required (test-only change; no clinical workflow/architecture behavior changed).

## Findings
- Mapped template case "stale version" as N/A: `ObservationRequest`/`TrendService.recordObservation`/`readTrend` have no version/precondition field. Nearest real protection already covered by existing tests is comparability version conflict (`defineComparability` -> 409 `VERSION_CONFLICT`).
- Mapped template case "same idempotency key twice and at the same time" as N/A: no idempotency-key field exists on observation/comparability requests. Nearest real protection is duplicate source revision mapped to 409 `DUPLICATE_OBSERVATION` (already covered by existing `rejectsADuplicateSourceRevisionWithAConflict`) and DB constraint; no concurrent fake test added.
- Mapped template case "different facility time zones" to real behavior: service accepts ISO-8601 instants with offsets and normalizes via `Instant.parse`; there is no facility-time-zone field in request/service. Test asserts Z, +03:00, -05:00 and +02:00 offsets normalize to expected UTC instants.
- No production bug found; no failing test added.

## Lessons for workers
For templated edge-case stories, check the real service/request fields first: TrendService has no version/idempotency-key/facility-timezone inputs, so stale-version/idempotency/TZ cases must be mapped to existing protections (`DUPLICATE_OBSERVATION`, version conflict, `Instant.parse` normalization) rather than fabricated.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO
