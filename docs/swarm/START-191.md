# START-191 · API: edge-case tests for `ChartController`

PR #2025, tested branch tip a099a69a93e8b3772a462566d58e4b20216c0a48.

Task: START-191

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

<!-- PROJECT_V1_SPEC.md section 11: every implementation pull request records the items below. Use synthetic data only. -->

## Summary
Added `ChartControllerEdgeCasesTest` (plain JUnit 5 + Mockito, no Spring) for the thin `ChartController` adapter. The test pins real controller-owned behavior: If-Match parse/reject outcomes, delegation argument pass-through, 201 Location response shaping, and unchanged ApiException propagation. No production code, contract, or migration changed.

## Affected requirements
- CLN-07 (edge-case handling / negative paths exercised at controller boundary)
- ARC-02 (tenant/role decisions remain service-owned; controller propagates service denial/not-found outcomes unchanged)

## Risk class
Routine (test-only, single new test class, no production behavior change).

## Review owner
- plan-reviewer (before coding)
- code-reviewer, coverage-auditor, devsecops, qa-reviewer (after code/tests)

## Data changes
None. No migrations/backfills/locks.

## Authorization boundaries and audit events
None changed. Test uses synthetic IDs only and asserts controller propagates service-owned 403/404/412/409 ApiExceptions unchanged; no authz logic added.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: f6620ce627bfdca73c8f18214e83d822de8fd8f8 (working tree = this revision plus new uncommitted test file; tests/SpotBugs run before commit)

Commands (targeted, no full verify/check.sh):
1. `mvn -f apps/api/pom.xml -Dtest=ChartControllerEdgeCasesTest test`
   - Final: `Tests run: 5, Failures: 0, Errors: 0, Skipped: 0`
   - `BUILD SUCCESS` / `Total time:  21.049 s` / `Finished at: 2026-12-17T09:59:23Z`
2. `mvn -f apps/api/pom.xml -Dtest='ChartControllerEdgeCasesTest,ChartServiceEdgeCasesTest,ChartNegativePathsTest' test`
   - Final: `Tests run: 32, Failures: 0, Errors: 0, Skipped: 0` (includes 12 ChartNegativePathsTest, 15 ChartServiceEdgeCasesTest, 5 ChartControllerEdgeCasesTest)
   - `BUILD SUCCESS` / `Total time:  19.995 s` / `Finished at: 2026-12-17T09:59:52Z`
3. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check; echo "EXIT:$?"`
   - Final: `EXIT:0`

No full `mvn verify` / `scripts/check.sh` run (swarm worker rule; integrator owns full gate).

## Coverage
No production code changed (test-only scope). No new production lines/branches added; JaCoCo/Delivery coverage unaffected.

New test class `ChartControllerEdgeCasesTest` (5 tests) — controller-owned paths/branches asserted:
- `verify()` missing If-Match (null/empty/whitespace -> 428 PRECONDITION_REQUIRED, no service call): `verifyRejectsMissingAndMalformedIfMatchWithoutCallingService`
- `verify()` malformed If-Match ("0","-1","abc","1.2" -> 422 INVALID_IF_MATCH, no service call): `verifyRejectsMissingAndMalformedIfMatchWithoutCallingService`
- `verify()` valid quoted/weak If-Match parsed and delegated (W/"2" -> 2, "\"3\"" -> 3), returns service result: `verifyAcceptsQuotedAndWeakIfMatchAndDelegatesParsedVersion`
- `record()` delegates command unchanged (null/empty/max-length representative Unicode/Arabic/RTL/emoji, midnight/DST/offset Instant values) and returns 201 + exact Location + same body: `recordDelegatesCommandUnchangedAndReturnsCreatedResponse`
- `get()` delegates id and returns same object (payload preserved including Arabic/RTL/emoji and midnight/DST/offset Instants): `getAndChartDelegateAndPreservePayload`
- `chart()` delegates patientId and returns same ChartView/object (payload preserved): `getAndChartDelegateAndPreservePayload`
- Service `ApiException` propagation unchanged (real pairs): get->403, chart/listForPatient->403, verify->412 STALE_VERSION, verify->409 ALREADY_VERIFIED, verify->404 NOT_FOUND, record->404 NOT_FOUND: `serviceExceptionsPropagateUnchanged`

N/A (no controller input/behavior, documented in test Javadoc and here): idempotency-key twice/concurrently (no Idempotency-Key input; standalone chart route has no idempotency filter); facility timezone conversion/field (only `Instant` pass-through exists); wrong-role/cross-tenant decisions (service/DB-owned, already covered by `ChartNegativePathsTest` / service tests; controller only propagates). Max-length/empty/null field validation is service-owned; controller pass-through of such values is asserted as real adapter behavior.

## Clinical and architecture review
Not required (test-only change; no signed data, cross-org sharing, patient association, prescribing, or critical-results behavior changed).

## Review verdicts
- plan-reviewer: GO (after fixing required gaps: exact targeted command/Surefire count, real method/exception pairs, delegated-arg assertions)
- code-reviewer: GO
- coverage-auditor: GO (test-only; no new production branches; all 5 tests have real assertions)
- devsecops: GO
- qa-reviewer: GO (qualified: controller-owned adapter behavior proven; cross-tenant concealment/idempotency/facility-TZ are service-owned N/A, documented)

## Findings
- senior-backend (subagent ses_d7c91a423ffda7lDjot21G5D5o): Confirmed `ChartController` is thin adapter only (parse If-Match, delegate, shape 201 Location). No role/tenant/membership, idempotency, timezone/clock, max-length/null/UUID/semantic validation. Real controller-owned: If-Match parsing outcomes and delegation/response shaping/exception propagation. N/A/fabrication risk: wrong-role, cross-tenant concealment, stale-vs-already-verified decision, idempotency dedup/concurrency, timezone/DST normalization, JSON/body validation, max-length validation - all service/repo/Spring/IfMatch-owned.
- test-engineer (subagent ses_d7c91a422ffeWMVN5KN8rCgEIz): Confirmed requested cases mostly N/A at controller (validation/role/tenant/stale decision/idempotency/timezone not controller branches). Smallest real set: record delegation+Location+body, verify quoted If-Match parsing+delegation arg, get/chart delegation, generic exception propagation. Avoid duplicating ChartNegativePathsTest/IfMatchTest.
- plan-reviewer (subagent ses_d7c91a423ffe2pSN3vy5TXT7wW): Initial NO-GO; required gaps fixed (targeted command + Surefire count, real method/exception pairs, delegated-arg assertions). Final GO.
- code-reviewer (subagent ses_d7c8d0569ffeQAA8CQBMZfKmAW): GO.
- coverage-auditor (subagent ses_d7c8d0568ffeYX8mAyJuhUgQGy): GO. No new production branches; all tests assert real outcomes; suggested optional plain unquoted If-Match case (not required).
- devsecops (subagent ses_d7c8d0568ffdKxtJ6tNGWlrSBh): GO. No secrets/PHI/supply-chain issues; synthetic data only.
- qa-reviewer (subagent ses_d7c8c4942ffe5mGGe11r43gB4E): GO (qualified). Controller-owned behavior proven; cross-tenant "looks like not found" and full HTTP wiring not provable at this unit layer (service-owned/covered elsewhere). N/A documented honestly.

## Lessons for workers
- For thin controllers, map "edge cases" to the adapter's real contract (parse/delegate/pass-through/response shape). Don't fake service/DB-owned behavior (role, tenant concealment, idempotency, timezone conversion) in Mockito controller tests; document N/A and point to the HTTP/service tests that own it.
- When a reviewer asks for "real service outcome pairs," only assert exceptions a service method can actually produce (e.g. chart list does not 404 missing/cross-tenant; it returns empty view).

## Why this is not finished
Not unfinished. Task completed within scope.

N/A cases (documented, not fake-tested): 
- Same idempotency key sent twice / concurrently: ChartController has no Idempotency-Key input and the standalone chart route has no idempotency filter; duplicate/replay behavior is not a controller-owned branch.
- Facility time zone field/conversion: no timezone field exists; controller passes `Instant` values through unchanged (midnight/DST/offset instants asserted as pass-through).
- Wrong role / other-tenant identifier looks like not found / stale version decision: servi
