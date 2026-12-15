# START-145 · API: edge-case tests for `ChartService`

PR #1973, tested branch tip ce15928f344d32bd86d15980d1a6fbcdcbecbb5c.

Task: START-145

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Add `ChartServiceEdgeCasesTest` (unit, Mockito) for `com.aurevia.chart.record.ChartService` covering missing edge cases per START-145 (CLN-07, ARC-02).
- No production code, no existing test, no contract, no migration changed.
- Mapped "same idempotency key twice/concurrently" to real service behavior (N/A: `ChartService.record` takes no idempotency key; HTTP idempotency is owned by the idempotency interceptor). Characterized no-dedup: sequential and concurrent identical `record()` calls both insert distinct generated IDs.
- Mapped "midnight/DST/facility time zones" to real service behavior (service accepts/stores `Instant` only; no timezone field/parser). Asserted exact `Instant` pass-through for midnight UTC, DST spring-forward instant, and an instant corresponding to +03:00 facility-local offset.

## Requirements
- CLN-07 (clinical documentation / chart record integrity context)
- ARC-02 (tenant isolation / fail-closed authorization)

## Acceptance criteria
- Covered missing input cases: null/blank/malformed IDs; null command; missing type/source/presence; null/blank/oversized originalText (2001); oversized encounterId/originalCode/codeSystem/unknownReason/value/unit/clinicalAuthor; blank clinicalAuthor; code/codeSystem unpaired; UNKNOWN without reason (including blank normalized-absent reason); reason on PRESENT/ABSENT; inverted effective period; VITAL missing value/unit/measuredAt (null/blank); clinicalAuthor not equal to recorder subject.
- Covered Unicode/RTL/emoji pass-through (Arabic text, RTL mark, emoji) in originalText/encounterId/value/unit/unknownReason and clinicalAuthor equal to subject; max-length originalText accepted.
- Covered wrong role: reception denied (403 FORBIDDEN, DENIED audit, no side-effect reads/writes) on record/get/list/verify; clinical_assistant denied on verify; no-active-membership denied.
- Covered other-tenant/missing identifier concealment: record missing patient / get missing / verify missing => 404 NOT_FOUND with NOT_FOUND audit; listForPatient returns empty ChartView (not 404) with SUCCESS audit when repo returns no visible rows (real behavior).
- Covered stale version: version mismatch => 412 STALE_VERSION + CONFLICT audit (no CAS call); CAS returns false => 412 STALE_VERSION + CONFLICT audit; already verified at expected version => 409 ALREADY_VERIFIED; stale version takes precedence over already-verified state.
- Covered idempotency-key case as N/A (no idempotency key in service); characterized no-dedup sequential + concurrent (ready/start latches, TenantContext propagated per worker, no blocking in insert, 5s timeout).
- Covered midnight/DST/facility-offset moments as exact `Instant` pass-through (no timezone parsing/normalization in service).
- Only behavior the code has today asserted. No production code/existing test/contract/migration changed.

## How to verify
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.chart.record.*Test' test`
- `mvn -f apps/api/pom.xml -DskipTests test-compile spotbugs:check`
- `python3 -I -m unittest discover -s scripts/tests` (see note: 5 failures observed, none caused by this change; see Test evidence)

## Notes / risks
- Idempotency-key edge case is not applicable to `ChartService.record` (no idempotency key input). Test documents and characterizes current no-dedup behavior instead of fabricating idempotency.
- Facility timezone/DST is not a ChartService input; service stores `Instant` values. Test asserts exact `Instant` pass-through only.
- `listForPatient` does not 404-conceal missing patients; it returns an empty chart view. Test asserts this real behavior (not 404).
- No real bug found; no `## Why this is not finished` needed for product behavior.

Tested revision: 2838f4bba8db99b318e069fc0d7ef26ddbab289e

## Test evidence
- `git rev-parse --short HEAD && echo "---" && git branch --show-current` => `2838f4bb` / `swarm/START-145-1882`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.chart.record.*Test' test` (TMP=/tmp/opencode/aurevia-chart.kRwKZI) => EXIT=0; `[INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0` / `[INFO] BUILD SUCCESS` (initial). 
- After code-reviewer optional fixes (stronger verify-never assertion, assistant-verify DENIED audit assertion) and coverage-auditor Required fixes (DataIntegrityViolationException translation, PROBLEM-no-code success, verify() success/coalesce, get/list success): `mvn -f apps/api/pom.xml -Dtest='com.aurevia.chart.record.*Test' test` (TMP=/tmp/opencode/aurevia-chart4.mQeCrZ) => EXIT=0; `[INFO] Tests run: 17, Failures: 0, Errors: 0, Skipped: 0` / `[INFO] BUILD SUCCESS` / `Total time:  26.860 s`
- `mvn -f apps/api/pom.xml -DskipTests test-compile spotbugs:check` (TMP=/tmp/opencode/aurevia-spotbugs.UvwARg) => EXIT=0; `[INFO] BugInstance size is 0` / `[INFO] Error size is 0` / `[INFO] No errors/warnings found` / `[INFO] BUILD SUCCESS`
- `python3 -I scripts/check-names.py` => EXIT=0
- `python3 -I scripts/check-constraints.py` => EXIT=0
- `python3 -I scripts/check-wiring.py` => EXIT=0
- `python3 -I -m unittest discover -s scripts/tests` (TMP=/tmp/opencode/aurevia-py.HKYVm3) => EXIT=1; `Ran 2652 tests in 198.826s` / `FAILED (failures=5, skipped=1)`. Failures: `test_committed_opencode_json_is_generated` (opencode.json stale vs generator), `test_simulated_user_skills_need_no_process_sections` (same root cause), `test_system_namespace_skill_is_not_a_project_skill` (same root cause), `test_daily_archives_keep_the_documented_dated_shape` (no archives found), `test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). None caused by this change (only new test file added under apps/api/src/test/java/com/aurevia/chart/record/). Stale-opencode and process-reaping/archive-shape failures appear environment/pre-existing in this worker; not fixable within task scope (cannot edit .opencode/scripts).

## Coverage
- Command: `mvn -f apps/api/pom.xml -Dtest='com.aurevia.chart.record.*Test' test` => Tests run: 17, Failures: 0, Errors: 0, Skipped: 0 (includes 2 existing ChartRepositoryVerifyTest). Full JaCoCo is integrator gate.
- New/changed production code: none (test-only change).
- ChartService branches exercised by new tests (branch -> test):
  - `record` null command -> `nullCommandAndMalformedIdentifiersRejected`
  - `record` invalid patientId null/blank/non-UUID -> `nullCommandAndMalformedIdentifiersRejected`
  - `record` missing type/source/presence -> `invalidFieldsRejectedWithStableCodes`
  - `record` null/blank/over-2000 originalText -> `invalidFieldsRejectedWithStableCodes`
  - `record` oversized encounterId/originalCode/codeSystem/unknownReason/value/unit/clinicalAuthor, blank clinicalAuthor -> `invalidFieldsRejectedWithStableCodes`
  - `record` code/codeSystem unpaired (code without system, system without code) -> `semanticValidationRejected`
  - `record` UNKNOWN without reason / blank reason normalized absent -> `semanticValidationRejected`
  - `record` reason present on PRESENT/ABSENT -> `semanticValidationRejected`
  - `record` effectiveTo before effectiveFrom -> `semanticValidationRejected`
  - `record` VITAL missing value/unit/measuredAt and blank value/unit -> `semanticValidationRejected`
  - `record` clinicalAuthor not equal to recorder subject -> `semanticValidationRejected`
  - `record` happy path Unicode/RTL/emoji, max-length text, clinicalAuthor==subject, UNKNOWN reason preserved, null clinicalAuthor, Instant pass-through (midnight/DST/offset) -> `unicodeMaxLengthAndInstantPassThroughOnRecord`
  - `record` PROBLEM catalog hit mapped / catalog miss unmapped -> `problemCatalogMappingIsSnapshottedWhenPresent`
  - `authorize` denied (active membership, wrong role) on record/get/list/verify + assistant cannot verify -> `wrongRoleDeniedWithAuditAndNoWrite` (asserts DENIED audit and no patientExists/lookupCatalog/insert/find/chart/verify side effects)
  - `authorize` no active membership
