# START-170 · API: edge-case tests for `CatalogService`

PR #2003, tested branch tip 8e51277ea223fb68c3cbd6670d9599b6fdb3f841.

Task: START-170

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-170 API: edge-case tests for `CatalogService`

## Requirements
- ADM-01 Tenant admins configure facilities, referral partner directory, scheduling policies, templates, catalogs, coverage rosters, critical-result escalation rules and patient release policies. Clinical/market policies require named approval, effective dates, audit and version history.
- ARC-02 Architecture/security context referenced by task (tenant isolation, safe validation). No contract/migration change in this test-only slice.

## Acceptance mapping
- Task 1 (inventory): Read `CatalogService.java`, catalog package classes (`CatalogRepository`, `CatalogEntry`, `CatalogController`, `CatalogCode`), and existing catalog tests (`CatalogServiceTest`, `CatalogNegativePathsTest`, `MedicationCatalogTest`, `dictionary/CatalogCodeValidationTest`). Identified real `CatalogService` inputs/branches and gaps. Service has no idempotency-key input, no timezone/date parsing (effectiveFrom is opaque pass-through), no tenant-id arg (tenant comes from `TenantContext`), and no stale-version state beyond `version < 1`.
- Task 2 (new edge-case test): Added `CatalogServiceEdgeCasesTest` using same Mockito + `TransactionTemplate` callback + `TenantContext` fixture style as `CatalogServiceTest`. Covered missing real cases (see Coverage). Mapped every templated case to a real service input or N/A (see Findings).
- Task 3 (no failing bug test): No production bug found; no failing test added. N/A/fabrication risks documented.
- Task 4 (no prod/contract/migration change): Only new test file added. Catalog package tests and SpotBugs passed (see Test evidence).
- Task 5 (missing info): None blocking; N/A cases documented.

## Scope
- `apps/api/src/test/java/com/aurevia/catalog/CatalogServiceEdgeCasesTest.java` (new only)

## Skills loaded (evidence)
- aurevia-delivery: matched task lifecycle (swarm worker, one story, notes handoff, gates).
- aurevia-senior-backend: matched Java/Spring service test work in `apps/api/src/main/java/com/aurevia/catalog`.
- aurevia-senior-java-build: matched Maven/SpotBugs/JaCoCo gate expectations.
- aurevia-context-optimizer: matched bounded read/requirement mapping.
- aurevia-test-engineer: matched test-first/branch mapping and deterministic test design.
- aurevia-plan-reviewer: matched required pre-code plan review.
- aurevia-code-reviewer: matched required post-code review.
- aurevia-coverage-auditor: matched required 100% touched-branch coverage review.
- aurevia-devsecops: matched required security review / no PHI-secrets check.

No other skill matched.

## Plan / specialist input
- Brief followed (task-advisor brief in prompt). Read task, AGENTS/CODING_STYLE, ADM-01/ARC-02 spec lines, CatalogService/CatalogRepository/CatalogController/CatalogEntry/CatalogCode and existing catalog tests.
- Pre-code plan reviewed by `plan-reviewer` (NO-GO initially): required removing duplicate cross-tenant test (same branches as existing effectiveConcealsMissingEntry), making templated-case mapping explicit case-by-case, using exact SpotBugs command, and grounding authorization claim. All required gaps fixed before finalizing: removed duplicate cross-tenant/family-empty-fold tests, kept only missing edge-value/branch cases, recorded explicit N/A mapping and exact commands.
- Post-code reviews requested from code-reviewer, coverage-auditor, devsecops (see Review verdicts).

## Test evidence
Tested revision: 1a6683cc3c9d3e8fad5afe39d3872334c5cf6f31

Commands run (exact) and final lines:

1) Targeted tests (new + existing CatalogService tests + HTTP negative paths)
```sh
mvn -f apps/api/pom.xml -Dtest='CatalogServiceEdgeCasesTest,CatalogServiceTest,CatalogNegativePathsTest' test
```
Final lines:
```
[INFO] Tests run: 29, Failures: 0, Errors: 0, Skipped: 0
[INFO] 
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
[INFO] Total time:  20.006 s
[INFO] Finished at: 2026-12-16T13:39:27Z
[INFO] ------------------------------------------------------------------------
```

2) Catalog package tests (task step 4)
```sh
mvn -f apps/api/pom.xml -Dtest='com.aurevia.catalog.**.*Test' test
```
Final lines:
```
[INFO] Tests run: 42, Failures: 0, Errors: 0, Skipped: 0
[INFO] 
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
[INFO] Total time:  20.632 s
[INFO] Finished at: 2026-12-16T13:42:26Z
[INFO] ------------------------------------------------------------------------
```

3) SpotBugs (compile before check, per backend skill)
```sh
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
```
Final lines:
```
EXIT:0
```
(no SpotBugs findings; command exited 0)

## Coverage
Test-only change (new test file only). No production branches added/changed.

New test cases and the CatalogService edge/branch/input they pin:
- `defineAcceptsMaximumLengthValue`: 4000-char value boundary accepted and delegated unchanged (`value.length() > MAX_VALUE` false side at max). Asserts version and verifies `configurations.create("catalog.diagnosis.R51", maxValue, null)`.
- `defineAcceptsUnicodeValueWithArabicRtlMarkAndEmoji`: Unicode value (`صداع \u200F🤕 headache`, Arabic + RTL mark U+200F + emoji) accepted for text field and delegated unchanged (no charset restriction in value validation). Asserts returned value and exact create delegation.
- `definePassesEffectiveFromThroughWithoutTimezoneManipulation`: opaque `effectiveFrom` DST-offset string `2026-03-29T00:30:00+02:00` passed through unchanged (no date/timezone parsing/manipulation in CatalogService). Verifies exact create delegation.
- `defineRejectsNullFamily`: null family rejected (null side of `value == null || !FAMILY.matcher(value).matches()` in family validation). Asserts 422 / `INVALID_FAMILY`.
- `defineRejectsNullCode`: null code rejected via shared `CatalogCode` rule mapping. Asserts 422 / `INVALID_CODE`.
- `defineRejectsEmptyValue`: empty string `""` rejected by `isBlank()` guard (explicit empty case; null/whitespace already covered). Asserts 422 / `INVALID_VALUE`.

Coverage command result: targeted and package catalog tests passed (29 and 42 tests, 0 failures). No production code touched, so no new production line/branch requires JaCoCo delta beyond existing gate; this worker did not run full `mvn verify` (per worker constraints).

## Review verdicts
- aurevia-plan-reviewer: GO (after required fixes applied: removed duplicate cross-tenant test, explicit N/A mapping, exact SpotBugs command/evidence, grounded auth claim)
- aurevia-code-reviewer: GO
- aurevia-coverage-auditor: GO
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Real CatalogService inputs/branches (inventory): define validates family pattern, code via `CatalogCode`, value null/blank/>4000, then delegates to `ConfigurationService.create(key,value,effectiveFrom)`. approve validates family/code and `version < 1`, then delegates to `ConfigurationService.approve`. effective/family validate name, run in `TransactionTemplate`, authorize membership+role, audit DENIED/NOT_FOUND/SUCCESS, read repo. No idempotency-key input, no date/timezone parsing, no tenant-id arg.
- Authorization behavior already covered by existing tests (no duplicate added): `CatalogServiceTest.effectiveDeniesInactiveMembership`, `effectiveDeniesMissingPermission`, `familyDeniesInactiveMembership`, `familyDeniesMissingPermission`; wrong-role/missing-membership also covered at HTTP level by `CatalogNegativePathsTest`.
- Templated case mapping (explicit):
  - Empty input: covered/confirmed. Value `""` now explicitly covered (`defineRejectsEmptyValue`); `"  "` blank and `null` value already covered by `CatalogServiceTest`. Null family
