# START-185 · API: edge-case tests for `OrderController`

PR #2018, tested branch tip 3857b150e14fe2cce0f7a1213c757b02f325598f.

Task: START-185

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-185 — API: edge-case tests for `OrderController`

Tested revision: c747ec5e8f866a8d64486a00ff836e258055da4e

## Summary

- Task: `START-185` (API: edge-case tests for `OrderController`)
- Requirements: `XCH-01`, `ARC-02`
- Scope (kept): `apps/api/src/test/java/com/aurevia/exchange/order/OrderControllerEdgeCasesTest.java` (new test only; no production code, no existing tests, no contract, no migration changed)
- Skills loaded (matched): `aurevia-delivery` (delivery loop); `aurevia-senior-backend` (Java/Spring controller/service boundary); `aurevia-senior-java-build` (Maven/SpotBugs/JUnit test run); `aurevia-context-optimizer` (bounded read of order package + existing tests); `aurevia-test-engineer` (edge-case test design/coverage mapping); `aurevia-plan-reviewer` (plan review gate); `aurevia-code-reviewer` (code review gate); `aurevia-coverage-auditor` (branch/coverage audit gate); `aurevia-devsecops` (no-secrets/PHI + denial/concealment review). No additional non-listed skill was required.

## Plan / acceptance mapping

1. Read `OrderController.java`, `OrderService.java`, `OrderInputs.java`, request records, and existing tests (`OrderListControllerTest`, `OrderListServiceTest`, `OrderServiceEdgeCasesTest`). Gaps found at controller HTTP level: no tests for create/get-by-id/authorize/work-items/verify-patient endpoints; no unauthenticated coverage for those endpoints; no wrong-role propagation for those endpoints; no concealment-as-404 assertion for get/verify; no invalid-input 422 mapping for create/authorize/get/verify; no passthrough assertions for null/empty/max-length/Unicode+RTL+emoji fields; no 201+Location for create/authorize; no midnight/DST UTC cursor passthrough.
2. Added `OrderControllerEdgeCasesTest` (MockMvc standalone, `ApiErrorHandler`, `TenantContextInterceptor` with `synthetic-auth`, same fixture style as `OrderListControllerTest`). Assertions match real controller/service behavior only.
3. No real bug found; no production code changed. See N/A mappings below.
4. Ran targeted order package tests + SpotBugs; results below.
5. No missing dependency blocked the in-scope test.

## N/A / behavior mapping (no fabricated tests)

- **Stale version / If-Match precondition:** N/A. `OrderController`/request records have no If-Match/version/precondition input on any endpoint (`OrderRequest`, `AuthorizationRequest`, `VerifyPatientRequest` carry no version). No test fabricated.
- **Same idempotency key sent twice / at the same time:** N/A. No `Idempotency-Key` header or idempotency input exists on any order-exchange endpoint. Real behavior is already pinned by `OrderServiceEdgeCasesTest#createCalledTwiceInsertsTwiceBecauseNoIdempotencyKeyExists` (two calls create two orders) and `verifyPatientRepeatOrConcurrentSecondAttemptReturns409` (second/concurrent verify -> 409 ALREADY_VERIFIED). Controller-level test not fabricated.
- **Facility time zones:** N/A as an input. No facility-time-zone/date-time-zone field exists in request bodies. The only time-like input is the list cursor `Instant` string; covered at controller level with midnight/DST UTC cursors (`2026-03-29T00:00:00Z`, `2026-10-25T01:00:00Z`) and invalid offset cursor -> 422. Service-level DST/midnight behavior is already covered by `OrderServiceEdgeCasesTest`.
- **Other-tenant identifier concealment:** covered as real behavior. `get` and `verifyPatient` conceal missing/other-tenant resource as 404 NOT_FOUND (service throws NOT_FOUND; controller propagates). `create` with missing/other-tenant authorization currently maps to 403 `DISCLOSURE_NOT_AUTHORIZED` in real service code (not 404); this is a potential XCH-01/ARC-02 wording mismatch to flag, but I did not assert 404 and did not change production code.

## Test evidence

Commands run (targeted; no full `mvn verify`, no full integration suite):

```sh
run_tmp="$(mktemp -d /tmp/aurevia-orca.XXXXXX)"
mvn -f apps/api/pom.xml -Dtest='OrderControllerEdgeCasesTest,OrderListControllerTest,OrderListServiceTest,OrderServiceEdgeCasesTest' test > "$run_tmp/mvn-test.out" 2>&1
tail -30 "$run_tmp/mvn-test.out"
```

Final lines:

```text
[INFO] Tests run: 35, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 2.591 s -- in com.aurevia.exchange.order.OrderControllerEdgeCasesTest
[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.206 s -- in com.aurevia.exchange.order.OrderListServiceTest
[INFO] Tests run: 29, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.100 s -- in com.aurevia.exchange.order.OrderServiceEdgeCasesTest
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.054 s -- in com.aurevia.exchange.order.OrderListControllerTest
[INFO] Tests run: 80, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

```sh
run_tmp="$(mktemp -d /tmp/aurevia-orca.XXXXXX)"
mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check > "$run_tmp/spotbugs.out" 2>&1
tail -20 "$run_tmp/spotbugs.out"
```

Final lines:

```text
[INFO] BugInstance size is 0
[INFO] Error size is 0
[INFO] No errors/warnings found
[INFO] BUILD SUCCESS
```

```sh
python3 scripts/gen-opencode.py --check
```

Final line: exit 0 (no output; repo opencode config not stale).

```sh
bash scripts/worker-check.sh
```

Result: EXIT 1 due to known worker-image/environment Python tooling test failures unrelated to this change (only new file is `apps/api/src/test/java/com/aurevia/exchange/order/OrderControllerEdgeCasesTest.java`). Failing tests observed: `test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_simulated_user_skills_need_no_process_sections`, `test_system_namespace_skill_is_not_a_project_skill` (sandbox expectation mismatch), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` ("daily notes workflow archives originals"), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). Direct `python3 scripts/gen-opencode.py --check` passes (EXIT 0), confirming no real opencode.json staleness.

## Coverage

- Production code changed: **none** (test-only change). No new production branches were added.
- New test class: `OrderControllerEdgeCasesTest` (35 tests). Every test asserts HTTP status/body/headers and/or exact service argument passthrough (`verify(service)...`), so no assertion-free tests.
- Branch/case mapping (new test cases):
  - `unauthenticatedCreateReturns401` -> POST /orders without `X-Synthetic-Subject` = 401 UNAUTHENTICATED.
  - `unauthenticatedGetReturns401` -> GET /orders/{id} unauthenticated = 401.
  - `unauthenticatedListReturns401` -> GET /orders unauthenticated = 401.
  - `unauthenticatedAuthorizeReturns401` -> POST /exchange/authorizations unauthenticated = 401.
  - `unauthenticatedWorkItemsReturns401` -> GET /exchange/work-items unauthenticated = 401.
  - `unauthenticatedVerifyPatientReturns401` -> POST /exchange/work-items/{id}/verify-patient unauthenticated = 401.
  - `wrongRoleCreateReturns403` -> service FORBIDDEN propagates 403 on create.
  - `wrongRoleGetReturns403` -> service FORBIDDEN propagates 403 on get.
  - `wrongRoleListReturns403` -> service FORBIDDEN propagates 403 on list.
  - `wrongRoleAuthorizeReturns403` -> service FORBIDDEN propagates 403 on authorize.
  - `wrongRoleWorkItemsReturns403` -> service FORBIDDEN propagates 403 on work-items.
  - `wrongRoleVerifyPatientReturns403` -> service FORBIDDEN propagates 403 on verify-patient.
  - `missingOrOtherTenantOrderGetReturns404` -> missing/other-tenant order concealed as 404 NOT_FOUND.
  - `missingOrOtherTenantWorkItemVerifyReturns404` -> missing/other-tenant work item concealed as 404 NOT_FOUND.
  - `missingLocalPatientOnVerifyReturns404` -> missing local patient maps to 404 NOT_FOUND.
  - `invalidCreateInputReturns422` -> INVALID_INPUT maps to 422.
  - `invalidPriorityReturns422` -> IN
