# ORDER-RESPONSE-INTAKE

## Summary
- Continued segment 2 on `swarm/ORDER-RESPONSE-INTAKE-2083` (HEAD at start: `80de6c7be`).
- Previous segment had implemented the main intake wiring (OrderService -> ExchangeResponseRepository.insertIntake, V110 intake policy/function, integration test) but the new integration test failed with RLS/ON CONFLICT.
- Fixed intake to use a plpgsql function (`intake_exchange_response_order`) that performs plain INSERTs and swallows `unique_violation` in a subtransaction. This avoids the PostgreSQL RLS + `INSERT ... ON CONFLICT DO NOTHING` failure (sender lacked SELECT visibility on recipient-owned row required by ON CONFLICT conflict detection).
- Adjusted OrderResponseIntakeIntegrationTest revoke step to use `clinician-2222` (revoke allowed for clinician/tenant_admin per ExchangeResponseActionPolicy; lab_verifier is not allowed to revoke).
- Updated the idempotency subtest to call the intake function (returns false on duplicate) instead of raw ON CONFLICT SQL.

## Requirements / acceptance mapping
- XCH-01/XCH-02/XCH-03: placing an order creates recipient-owned response record in same transaction from released snapshot only; recipient can read history and accept. Covered by `OrderResponseIntakeIntegrationTest.releasedOrderCreatesRecipientResponseRecordThatCanBeAccepted`.
- Third organization refused: `OrderResponseIntakeIntegrationTest.thirdOrganizationIsRefused` (404).
- Retried placement creates one record: `OrderResponseIntakeIntegrationTest.retriedPlacementCreatesOneRecordPerOrder` (two placements -> two records; same-id intake function retry returns false and row count stays 1).
- Rolled-back placement creates none: `OrderResponseIntakeIntegrationTest.rolledBackPlacementCreatesNoResponseRecord`.
- Revoked authorization blocks retrieval: `OrderResponseIntakeIntegrationTest.revokedAuthorizationBlocksRetrieval` (revoke then retrieve -> 410).
- Two order identifiers relation: response record id == released exchange order id (`order_ref`/work item reference) documented in V110 comment, OrderService comment, and ExchangeResponseRepository Javadoc.

## Test evidence
Tested revision: fc92e8172d85ab6a2b50904840f4e70cf0ce67a9

Commands (targeted, no full verify / no full integration suite):
- `mvn -q -B -f apps/api/pom.xml -Pno-security -DskipTests test-compile` -> exit 0
- `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='ExchangeNegativePathsTest,ReceiverSeesExchangeSpecificWorkItemLocallyTest,SharingOrderGrantsGeneralChartAccessTest,SnapshotReleasedContentStampIdentifiersVersionsRecordTest,OrderListServiceTest,OrderServiceEdgeCasesTest,FirstImplementationSliceAcceptanceTest'` -> `Tests run: 66, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`
- `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest=OrderResponseIntakeIntegrationTest` (after fix) -> `Tests run: 5, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`
- `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='OrderAuthorizationWindowTest,OrderServiceTest'` -> `Tests run: 29, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`
- `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='OrderResponseIntakeIntegrationTest,OrderAuthorizationWindowTest,ExchangeOrder*IntegrationTest'` -> `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`
- `python3 -I scripts/check-wiring.py` -> exit 0
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` -> exit 0
- `bash db/check.sh` -> `db: migrations, forced RLS, role separation, isolation, audit, append-only staff history, versioned config and durable reply keys verified`
- `bash scripts/quick-check.sh` -> started but exceeded 120s in this session; no final exit line captured (background output was mixed). Needs re-run by next worker/integrator.

## Coverage
- `OrderService.create()` new line calling `responseRepository.insertIntake(...)` (no branch) — covered by all order-creation tests: `OrderResponseIntakeIntegrationTest.*`, `OrderAuthorizationWindowTest.*`, `it.exchangeorder.OrderServiceTest.*`, `OrderServiceEdgeCasesTest` create/authorization tests.
- `OrderService.sha256Hex(String)` delegation (no branch) — covered by same order-creation tests.
- `OrderService.digestHex(String,String)` try success path — covered by same order-creation tests (via sha256Hex).
- `OrderService.digestHex(String,String)` catch `NoSuchAlgorithmException` branch — covered by `OrderServiceEdgeCasesTest.digestHexThrowsApiExceptionWhenAlgorithmUnavailable`.
- `ExchangeResponseRepository.insertIntake(...)` single straight-line call (no Java branch) — covered by `OrderResponseIntakeIntegrationTest.*`.
- V110 `intake_exchange_response_order` normal insert path — covered by `OrderResponseIntakeIntegrationTest` (all cases where order is placed).
- V110 `intake_exchange_response_order` `unique_violation` branch — covered by `OrderResponseIntakeIntegrationTest.retriedPlacementCreatesOneRecordPerOrder` (function returns false on duplicate).

## Review verdicts
- code-reviewer: PENDING
- coverage-auditor: PENDING
- devsecops: PENDING

## Findings
- RLS/ON CONFLICT: `INSERT ... ON CONFLICT DO NOTHING` on `exchange_response_order` fails under FORCE RLS when the inserting role (sender) has no SELECT policy for the recipient-owned row; Postgres requires conflict-target visibility. Fixed by using a SECURITY INVOKER plpgsql function with plain INSERT + EXCEPTION unique_violation.
- The intake function is the idempotency authority for same-order retries; the service still generates a new order id per HTTP placement.
- `sha256Hex` has an unreachable-in-practice NoSuchAlgorithmException catch that remains a coverage risk for JaCoCo.

## Lessons for workers
- When adding cross-tenant INSERTs under Postgres FORCE RLS, avoid `ON CONFLICT` unless the inserting role also has SELECT visibility for the conflict target; prefer a narrow function with EXCEPTION unique_violation.
- `lab_verifier` cannot call XCH-03 revoke (ExchangeResponseActionPolicy allows clinician/tenant_admin only).

## Why this is not finished
- `bash scripts/quick-check.sh` exited 1 but the captured /tmp/qc.out tail was contaminated by mixed output; the real summary showed `Ran 2662 tests ... FAILED (failures=5, skipped=1)`. Failures observed: `test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_simulated_user_skills_need_no_process_sections`, `test_system_namespace_skill_is_not_a_project_skill`, `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`, `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant`. These appear unrelated to this change (no .opencode/scripts/workflow edits) and `python3 -I scripts/gen-opencode.py --check` exits 0; integrator should confirm.
- `bash scripts/worker-check.sh` not run in full (runs all integration tests; worker instructions forbid full integration suite / >5min). Ran its components selectively: quick-check attempted, db/check.sh passed, spotbugs passed, check-wiring passed, targeted unit/IT tests passed.
- Required reviewer verdicts (code-reviewer, coverage-auditor, devsecops) not obtained (no review pass completed in this segment).
- No full JaCoCo 100% report (worker constraint). All new/changed Java branches have named tests as listed above; integrator must run full gate for 100% proof.

Next step: run `bash scripts/quick-check.sh` cleanly, obtain GO verdicts from code-reviewer/coverage-auditor/devsecops, then mark complete.
