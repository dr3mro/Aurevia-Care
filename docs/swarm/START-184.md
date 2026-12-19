# START-184 · API: edge-case tests for `ResultController`

PR #2020, tested branch tip f933533363dfc25ce30b24256cbd7ccfb8742245.

Task: START-184

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `ResultControllerEdgeCasesTest` (MockMvc standalone + mocked `ResultRoutingService` + `ApiErrorHandler`) to pin controller-level edge-case behavior for `com.aurevia.exchange.result.ResultController` (XCH-01 result routing HTTP adapter, ARC-02 denial/propagation surfaces). No production code, contract, migration, or existing test changed.

Mapped template cases to real controller inputs (no fabricated behavior): no idempotency-key header/field exists on XCH-04 routes, so "same idempotency key sent twice" is mapped to natural-key replay returning the stored revision (201). "Concurrent same time" is N/A for this controller (no idempotency key/version/concurrency token on import/register/get/list; only acknowledge has If-Match); real concurrent protection is covered by `ResultRoutingServiceEdgeCasesTest#concurrentSameTimeInsertConflictReturnsWinnerRevision` and `...RejectsDifferentPayload`, and this test only asserts generic 409 `ApiException` propagation. No facility-time-zone field exists; midnight/DST/offset facility-like strings are mapped to effectiveAt pass-through unchanged. Wrong-role and cross-tenant-not-found are service/RLS decisions; mock-based assertions here prove only 403/404 propagation/rendering, not PostgreSQL FORCE RLS. Real-wiring HTTP evidence: `com.aurevia.it.exchangeresult.ResultControllerHttpTest` (401/403-no-membership/422 malformed org; no cross-tenant 404 concealment case).

## Affected requirements

- XCH-01
- ARC-02

## Risk class

Cross-boundary (API/controller edge-case contract evidence; test-only).

## Review owner

senior-backend (test evidence reviewed by code/coverage/devsecops reviewers)

## Data changes

none

## Authorization boundaries and audit events

No production changes. Tests assert controller propagates service 403/404/409/412 decisions and enforces If-Match precondition parsing before service delegation (missing/blank -> 428, malformed/zero/negative -> 422). No cross-tenant RLS proof claimed from mocks.

## Migration and rollout considerations

none

## Test evidence

Tested revision: c747ec5e8f866a8d64486a00ff836e258055da4e
(captured from `git rev-parse HEAD` when checks ran on this working tree before commit)

- `git rev-parse HEAD`
  - `c747ec5e8f866a8d64486a00ff836e258055da4e`
- `mvn -f apps/api/pom.xml -o -Dtest='ResultControllerEdgeCasesTest,ReconciliationControllerTest' test`
  - `Tests run: 18, Failures: 0, Errors: 0, Skipped: 0`
  - `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -o -DskipTests compile test-compile spotbugs:check`
  - `BugInstance size is 0`
  - `Error size is 0`
  - `No errors/warnings found`
  - `BUILD SUCCESS`
- `python3 -I -m unittest discover -s scripts/tests` (full suite; unrelated/env failures only, no changes in scripts/)
  - `Ran 2652 tests in 198.062s`
  - `FAILED (failures=5, skipped=1)` — failing tests: `test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections`, `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill`, `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`, `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (not caused by this test-only Java change; no scripts/pack files touched).

## Coverage

Command/result (touched area): `mvn -f apps/api/pom.xml -o -Dtest='ResultControllerEdgeCasesTest,ReconciliationControllerTest' test` -> 18 tests, 0 failures. SpotBugs clean. New test class only (no production code touched); JaCoCo full run not executed by worker per AGENTS rule, targeted tests only.

New/changed controller branches/assertions covered by `ResultControllerEdgeCasesTest`:
- `registerOrder` 201 + Location/body pass-through (max-length/unicode) — `registerOrderPassesThroughMaxLengthAndUnicode`
- `registerOrder` null/empty field pass-through — `registerOrderPassesThroughNullAndEmptyFields`
- `registerOrder` 403 propagation (service forbidden) — `propagatesForbiddenFromRegister`
- `importResult` 201 + Location/body + midnight UTC effectiveAt pass-through — `importResultPassesThroughBoundaryDateStringsAndReturnsCreated`
- `importResult` DST/offset +03:00 effectiveAt pass-through (N/A facility TZ field) — `importResultPassesThroughDstAndOffsetDateStrings`
- `importResult` null/empty/max-length/Arabic RTL+emoji pass-through — `importResultPassesThroughNullEmptyMaxLengthAndUnicode`
- `importResult` 202 reconciliation branch (`outcome.reconciliation()!=null`) — `importResultReturnsAcceptedWhenReconciled`
- `importResult` replay same payload returns stored revision 201 (idempotency-key N/A; natural-key replay mapping) + generic 409 conflict propagation (concurrent same-time N/A for controller) — `importReplayReturnsStoredRevisionAndPropagatesConflict`
- `getReport` 200 detail body delegation — `getReportReturnsDetail`
- `getReport` 404 propagation (missing/cross-tenant-concealed as decided by service) — `getReportPropagatesNotFound`
- `listReconciliation` default status "open" delegation — `listReconciliationDefaultsToOpen`
- `listReconciliation` explicit status pass-through + 403/422 propagation — `listReconciliationPropagatesWrongRoleAndUnknownStatus`
- `acknowledge` missing/blank If-Match -> 428 before service — `acknowledgeRejectsMissingBlankMalformedZeroIfMatchBeforeService`
- `acknowledge` malformed/non-int/zero/negative If-Match -> 422 before service — `acknowledgeRejectsMissingBlankMalformedZeroIfMatchBeforeService`
- `acknowledge` parsed quoted If-Match version delegation + 412 stale propagation — `acknowledgePassesParsedVersionAndPropagatesStale`
- `acknowledge` parsed valid version delegation + 200 acknowledged body — `acknowledgePassesParsedVersionAndReturnsAcknowledged`

## Clinical and architecture review

N/A (test-only; no clinical workflow/state machine/contract change). Safety/security cases are propagation/precondition checks only.

## Findings

- Plan-reviewer (aurevia-plan-reviewer, session background): VERDICT NO-GO initially. Required gaps fixed: renamed/rewrote 403/404 assertions as propagation-only (no RLS/cross-tenant concealment claim from mocks; cited real HTTP test limits); marked "concurrent same time" as N/A for controller (no idempotency key/version/concurrency token) and cited service edge-case concurrent tests; kept 409 as generic propagation only; made effectiveAt pass-through concrete (midnight UTC, DST+03:00 offset) and asserted Location; added default listReconciliation case; recorded exact commands/coverage. Optional gaps addressed: split vague propagation cases, added Location header assertions.
- senior-backend (code read): ResultController confirmed thin adapter with If-Match parse only on acknowledge, 201 vs 202 import mapping, no idempotency key/timezone field. Test assertions match current behavior.
- test-engineer (code read): MockMvc standalone + mocked service + ApiErrorHandler matches ReconciliationControllerTest style; covers controller-owned branches without duplicating service/integration tests.
- code-reviewer: GO with optional nits fixed (removed unused stale self-assertion, added register Location header assertion). Re-ran targeted tests: BUILD SUCCESS.

## Lessons for workers

- For controller MockMvc edge-case tests, assert propagation/rendering explicitly and avoid claiming RLS/tenant isolation from mocked services; cite the real-HTTP or PostgreSQL-backed test that proves isolation.
- When a templated case names an input the controller does not have (idempotency key, timezone field, concurrency token), mark it N/A with the missing input and map to the nearest real protection; do not fabricate a passing test.

## Review verdicts

- plan-reviewer: GO (after required-gap fixes confirmed)
- code-reviewer: GO
- coverage-auditor: GO (after re-review confirmed fixes)
- devsecops: GO
- qa-reviewer: GO — test-only change; t
