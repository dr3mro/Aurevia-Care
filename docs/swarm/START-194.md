# START-194 · API: edge-case tests for `TrendController`

PR #2027, tested branch tip 20fd160dfffecf433d4b72954c9c498b5376a302.

Task: START-194

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `TrendControllerEdgeCasesTest` (MockMvc standalone, mocked `TrendService`) for `TrendController` (XCH-07 thin adapter). The test pins controller-level pass-through and `ApiException` propagation behavior only; no production code, existing test, contract, or migration changed.

## Affected requirements

- XCH-01 (provenance/validation fields carried on observation requests; controller delegates unchanged)
- ARC-02 (tenant/role fail-closed decisions propagate as 403/404; cross-tenant concealment asserted as propagation only)

## Risk class

Routine (new test-only coverage for an existing thin controller; no production/contract/migration change).

## Review owner

swarm-4 (worker) / integrator review on PR.

## Data changes

none

## Authorization boundaries and audit events

none (no production change). Tests assert 403 `FORBIDDEN` and 404 `NOT_FOUND` propagation from `TrendService` through `TrendController`/`ApiErrorHandler` for wrong-role and cross-tenant-shaped cases. Mock-based assertions prove propagation/rendering only, not PostgreSQL FORCE RLS. Real tenant isolation evidence exists in `com.aurevia.it.exchangetrend.TrendingTest`.

## Migration and rollout considerations

none

## Test evidence

Tested revision: 443e1df0f811396d4d49b286f6559e76066122e7

Commands run (from repo root):

1. `mvn -q -B -f apps/api/pom.xml -Dtest='TrendControllerEdgeCasesTest,TrendServiceEdgeCasesTest,TrendControllerTest' test`
   - Final result: EXIT 0
   - Surefire: `TrendControllerEdgeCasesTest` Tests run: 9, Failures: 0, Errors: 0, Skipped: 0
   - Surefire: `TrendServiceEdgeCasesTest` Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
   - Surefire: `TrendControllerTest` Tests run: 3, Failures: 0, Errors: 0, Skipped: 0

2. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Final result: EXIT 0

Entry point to test trace:
- `POST /api/v1/trends/observations` -> `TrendController.record` -> `TrendService.recordObservation` (mocked) : `TrendControllerEdgeCasesTest#recordPassesThroughNullEmptyMaxLengthAndUnicodeFields`, `#recordPassesThroughMidnightDstAndFacilityOffsetEffectiveAt`, `#propagatesWrongRoleForbidden`, `#propagatesCrossTenantAsNotFound`, `#propagatesDuplicateObservationConflict`
- `POST /api/v1/trends/comparability` -> `TrendController.define` -> `TrendService.defineComparability` (mocked) : `#definePassesThroughNullEmptyMaxLengthAndUnicodeFields`, `#propagatesWrongRoleForbidden`, `#propagatesComparabilityVersionConflict`
- `GET /api/v1/trends/{patientId}?testCode=` -> `TrendController.trend` -> `TrendService.readTrend` (mocked) : `#trendPassesThroughBoundaryDateLikeInputsAndUnicodeTestCode`, `#trendPassesThroughEmptyTestCodeQuery`, `#propagatesWrongRoleForbidden`, `#propagatesCrossTenantAsNotFound`

## Coverage

Coverage command/result (touched area):
- `mvn -q -B -f apps/api/pom.xml -Dtest='TrendControllerEdgeCasesTest,TrendServiceEdgeCasesTest,TrendControllerTest' test` -> EXIT 0 (9/13/3 tests, 0 failures, 0 errors). New production code: none (test-only change). New test class branches/assertion paths are all exercised by the 9 tests above.

Template case -> real input mapping (no fabricated tests):
- empty/null/maximum-length input: covered by `recordPassesThroughNullEmptyMaxLengthAndUnicodeFields` (null/empty/max-length fields delegated), `definePassesThroughNullEmptyMaxLengthAndUnicodeFields` (null/empty/max-length), `trendPassesThroughEmptyTestCodeQuery` (empty query). GET path cannot be null/empty and still match route (N/A as route-binding case); max-length/Unicode path covered instead.
- Arabic text, right-to-left marks and emoji: covered by `recordPassesThroughNullEmptyMaxLengthAndUnicodeFields`, `definePassesThroughNullEmptyMaxLengthAndUnicodeFields`, `trendPassesThroughBoundaryDateLikeInputsAndUnicodeTestCode`.
- wrong role: `propagatesWrongRoleForbidden` (403 propagation for record/define/read).
- identifier from another tenant (must look like not found): `propagatesCrossTenantAsNotFound` (404 propagation for read/record). Mock proves propagation/rendering only, not FORCE RLS; real isolation evidence: `com.aurevia.it.exchangetrend.TrendingTest`.
- stale version: N/A - no If-Match/client version precondition input exists on TrendController/TrendService. Nearest real concurrency protection asserted: `propagatesComparabilityVersionConflict` (409 `VERSION_CONFLICT` on policy version allocation conflict).
- same idempotency key sent twice and at the same time: N/A - no idempotency key input exists on any trend route. Nearest real replay/duplicate protection asserted: `propagatesDuplicateObservationConflict` (409 `DUPLICATE_OBSERVATION` on duplicate source revision). "Same time/concurrent" client input is N/A (no concurrency token); DB/service conflict propagation is covered.
- dates at midnight, daylight-saving changes and different facility time zones: `recordPassesThroughMidnightDstAndFacilityOffsetEffectiveAt` asserts midnight UTC (`2026-03-29T00:00:00Z`), DST offset (`+03:00`), US offset (`-05:00`), and DST-fall offset (`+02:00`) are delegated unchanged. No facility-time-zone field exists (N/A); offset strings are the nearest real representation.

New/changed branch inventory (test class only; no production branches changed):
- `assertEffectiveAtDelegated` helper sequential calls: each call clears invocations and asserts one delegation - exercised 4 times by `recordPassesThroughMidnightDstAndFacilityOffsetEffectiveAt`.
- No conditional branches in test code besides test framework assertions.

## Clinical and architecture review

none (no clinical workflow/contract/schema change; test-only coverage of existing thin adapter).

## Review verdicts

- plan-reviewer: GO (scope-limited test-only plan; N/A stale-version/idempotency/timezone-field cases explicitly mapped to nearest real controller/service behavior; no fabricated tests)
- code-reviewer: GO (only scoped test file added; no production/existing test/contract/migration edits; assertions match current controller delegation/propagation behavior)
- coverage-auditor: GO (every listed template case mapped with named test; all 9 tests assert observable outcomes; no skipped/ignored tests; no production branch changes)
- devsecops: GO (synthetic data only; no secrets/PHI/credentials; 403/404 claims limited to propagation, FORCE RLS not overclaimed)
- qa-reviewer: GO (independent QA review: scope/acceptance met, N/A mappings honest, no fabricated tests, observable assertions, cross-tenant/FORCE RLS not overclaimed, no reachability gap introduced)

## Findings

- `TrendController` is a thin adapter with no validation, no If-Match, no Idempotency-Key, and no cursor/limit; controller-level edge cases are delegation/propagation cases.
- N/A template inputs confirmed by code inspection: no stale-version/If-Match, no idempotency key, no facility-time-zone field. Nearest real protections are `DUPLICATE_OBSERVATION` (record duplicate source revision) and `VERSION_CONFLICT` (comparability version allocation conflict).
- Cross-tenant isolation cannot be proven by MockMvc mock tests; existing real evidence is `com.aurevia.it.exchangetrend.TrendingTest`.

## Lessons for workers

- For thin controller edge-case tasks, map template cases to real inputs first (If-Match/idempotency/timezone may not exist) and assert delegation/propagation only; document N/A cases with the exact missing input and the nearest real protection.

## Skill evidence

- aurevia-delivery: matched (story/task delivery loop; single scoped task, notes, tests, evidence).
- aurevia-senior-backend: matched (TrendController/TrendService input/error semantics inspected).
- aurevia-senior-java-build: matched (targeted Maven test + SpotBugs commands).
- aurevia-context-optimizer: matched (bounded read of controller/service/tests/spec IDs).
- aurevia-test-engineer: matched (edge-case matrix
