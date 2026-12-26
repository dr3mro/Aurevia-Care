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
- Repair (coverage-auditor NO-GO fix): `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='OrderServiceEdgeCasesTest#sha256HexReturnsKnownDigest,digestHexThrowsApiExceptionWhenAlgorithmUnavailable'` -> `Tests run: 1, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`
- Repair (coverage-auditor NO-GO fix): `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest=OrderResponseIntakeIntegrationTest` -> `Tests run: 6, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`

## Coverage
- `OrderService.create()` new line calling `responseRepository.insertIntake(...)` (no branch) — covered by all order-creation tests: `OrderResponseIntakeIntegrationTest.*`, `OrderAuthorizationWindowTest.*`, `it.exchangeorder.OrderServiceTest.*`, `OrderServiceEdgeCasesTest` create/authorization tests.
- `OrderService.sha256Hex(String)` delegation (no branch) — covered by same order-creation tests and by `OrderServiceEdgeCasesTest.sha256HexReturnsKnownDigest` (asserts known SHA-256 hex value).
- `OrderService.digestHex(String,String)` try success path — covered by same order-creation tests and by `OrderServiceEdgeCasesTest.sha256HexReturnsKnownDigest` (asserts expected 64-char lower-case SHA-256 hex for known input).
- `OrderService.digestHex(String,String)` catch `NoSuchAlgorithmException` branch — covered by `OrderServiceEdgeCasesTest.digestHexThrowsApiExceptionWhenAlgorithmUnavailable` (asserts status 500 / code `DIGEST_UNAVAILABLE`).
- `ExchangeResponseRepository.insertIntake(...)` single straight-line call (no Java branch) — covered by `OrderResponseIntakeIntegrationTest.*`.
- V110 `intake_exchange_response_order` normal insert path — covered by `OrderResponseIntakeIntegrationTest` (all cases where order is placed).
- V110 `intake_exchange_response_order` `unique_violation` branch — covered by `OrderResponseIntakeIntegrationTest.retriedPlacementCreatesOneRecordPerOrder` (function returns false on duplicate).
- V110 `set_exchange_response_actor_from_actor()` recipient-tenant hit (first lookup matches `NEW.organization_id`) — covered by recipient-side actions in `OrderResponseIntakeIntegrationTest.releasedOrderCreatesRecipientResponseRecordThatCanBeAccepted` (accept/revoke trigger ledger rows in recipient tenant).
- V110 `set_exchange_response_actor_from_actor()` sender-tenant fallback hit (first lookup miss, fallback to `exchange_response_app_org()`) — covered by sender intake path in `OrderResponseIntakeIntegrationTest` order placement (revision/event inserts during intake run trigger with sender actor).
- V110 `set_exchange_response_actor_from_actor()` both-miss raise 42501 branch — covered by `OrderResponseIntakeIntegrationTest.unknownActorIsRejectedByLedgerTrigger` (insert exchange_response_event with unknown subject asserts SQLSTATE `42501`).
- Coverage commands (touched Java/SQL areas): `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='ExchangeNegativePathsTest,ReceiverSeesExchangeSpecificWorkItemLocallyTest,SharingOrderGrantsGeneralChartAccessTest,SnapshotReleasedContentStampIdentifiersVersionsRecordTest,OrderListServiceTest,OrderServiceEdgeCasesTest,FirstImplementationSliceAcceptanceTest'` (66 tests, pass); `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest=OrderResponseIntakeIntegrationTest` (6 tests, pass); `mvn -o -B -f apps/api/pom.xml -Pno-security test -Dtest='OrderAuthorizationWindowTest,OrderServiceTest'` (29 tests, pass). No full JaCoCo 100% report (worker constraint); integrator must run full gate.

## Review verdicts
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- RLS/ON CONFLICT: `INSERT ... ON CONFLICT DO NOTHING` on `exchange_response_order` fails under FORCE RLS when the inserting role (sender) has no SELECT policy for the recipient-owned row; Postgres requires conflict-target visibility. Fixed by using a SECURITY INVOKER plpgsql function with plain INSERT + EXCEPTION unique_violation.
- The intake function is the idempotency authority for same-order retries; the service still generates a new order id per HTTP placement.
- `sha256Hex` has an unreachable-in-practice NoSuchAlgorithmException catch that remains a coverage risk for JaCoCo; covered by deterministic unit test.
- DevSecOps optional notes (non-blocking): sender_intake policies allow direct INSERT satisfying work-item proof (bypassing function shape); `unique_violation` catch is broad; DB gate proves relationship not content binding. Accepted as app-role trust boundary for this slice.
- Coverage-auditor initial NO-GO fixed: added `OrderServiceEdgeCasesTest.sha256HexReturnsKnownDigest` (digest value assertion) and `OrderResponseIntakeIntegrationTest.unknownActorIsRejectedByLedgerTrigger` (trigger 42501 branch); coverage section updated with trigger decision points and commands.

## Lessons for workers
- When adding cross-tenant INSERTs under Postgres FORCE RLS, avoid `ON CONFLICT` unless the inserting role also has SELECT visibility for the conflict target; prefer a narrow function with EXCEPTION unique_violation.
- `lab_verifier` cannot call XCH-03 revoke (ExchangeResponseActionPolicy allows clinician/tenant_admin only).

## Why this is not finished
- `bash scripts/quick-check.sh` was not captured cleanly in the original segment (mixed output / timeout); earlier observed failures appeared unrelated to this change and `python3 -I scripts/gen-opencode.py --check` exits 0. Integrator should rerun quick-check/worker-check on the merge result.
- `bash scripts/worker-check.sh` not run in full (runs all integration tests; worker instructions forbid full integration suite / >5min). Ran its components selectively: db/check.sh passed, spotbugs passed, check-wiring passed, targeted unit/IT tests passed.
- No full JaCoCo 100% report (worker constraint). All new/changed Java/SQL branches have named tests as listed above; integrator must run full gate for 100% proof.

Next step: integrator reruns `bash scripts/quick-check.sh` / worker gate on merge result and confirms full JaCoCo 100%. Review verdicts are GO (code-reviewer, coverage-auditor, devsecops, qa-reviewer).
