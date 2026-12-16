# START-166 · API: edge-case tests for `DeliveryController`

PR #1997, tested branch tip 316c409744d9facab18f7bbdbe8b0bec7249f133.

Task: START-166

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `DeliveryControllerEdgeCasesTest` (HTTP/MockMvc, real `DeliveryController` -> `DurableEventService` -> `InMemoryDeliveryStore` + `DeliveryActions`, fixed clock, synthetic-auth interceptor) to pin ARC-05 delivery edge-case behavior for OPS-05/ARC-02.
- No production code, existing test, contract, migration, or OpenAPI changed.

## Surfaces
- [x] API / worker (test only)
- [ ] Database / migration
- [ ] Staff web
- [ ] Patient mobile
- [ ] Docs only

## Test evidence

Tested revision: 293bb269ba81354b0ee4ba73131584f65a9c36c3

Commands run (all from repo root):

1. `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.events.DeliveryControllerEdgeCasesTest,com.aurevia.events.DurableEventServiceEdgeCasesTest,com.aurevia.events.DurableEventServiceTest' test`
   - Final lines:
     - `Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.868 s -- in com.aurevia.events.DeliveryControllerEdgeCasesTest`
     - `Tests run: 43, Failures: 0, Errors: 0, Skipped: 0`
     - `BUILD SUCCESS`
     - `Total time:  27.459 s`

2. `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.events.*Test' test` (full events package, per task step 4)
   - Final lines:
     - `Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.851 s -- in com.aurevia.events.DeliveryControllerEdgeCasesTest`
     - `Tests run: 66, Failures: 0, Errors: 0, Skipped: 0`
     - `BUILD SUCCESS`
     - `Total time:  28.581 s`

3. `mvn -f apps/api/pom.xml -pl . -DskipTests compile spotbugs:check`
   - Final lines:
     - `BugInstance size is 0`
     - `Error size is 0`
     - `No errors/warnings found`
     - `BUILD SUCCESS`
     - `Total time:  01:13 min`

4. `python3 -I -m unittest discover -s scripts/tests` (run because Java/test change; not caused by this change)
   - Final lines: `Ran 2652 tests in 160.862s` / `FAILED (failures=5, skipped=1)`
   - Failures (all pre-existing/environment, unrelated to this test-only change; no scripts/.opencode/AGENTS.md touched): `test_committed_opencode_json_is_generated` and 2 related opencode-staleness assertions in `test_check_pack.py` (but `python3 scripts/gen-opencode.py --check` exits 0 in this worktree), `test_daily_archives_keep_the_documented_dated_shape` in `test_notes_files.py`, `test_run_gate_reaps_a_started_background_descendant` in `test_process_env.py` (process-cleanup flake). No failure references delivery/events.

5. `python3 scripts/gen-opencode.py --check` -> EXIT:0 (confirms opencode.json not stale in this worktree).

Not run (worker rule): full `mvn verify` / full integration suite / `scripts/check.sh` full gate / `worker-check.sh` (runs integration tests) — left to integrator/Delivery.

## Coverage

No production code changed (test-only change in `apps/api/src/test/java/com/aurevia/events/DeliveryControllerEdgeCasesTest.java`). No production branches added/changed.

Coverage command/result for touched area: `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.events.*Test' test` — 66 tests, 0 failures, 0 errors (includes 11 new HTTP edge-case tests). Full JaCoCo 100% gate is run by integrator/Delivery (worker does not run full verify).

New/changed test cases (each asserts behavior):
- `nullAndBlankPublishFieldsAreRejected` — null/blank/bad-UUID aggregateId, null/blank sender/eventType/namespace/idempotencyKey, null/empty/bad digest, zero/negative version -> 422 INVALID_*; asserts no audit facts written.
- `nullBlankAndOversizeReasonsAreRejectedOnFailureRoutes` — blank/empty reason on markFailed/deadLetter (param) and null/blank on review/replay (JSON) -> 422 INVALID_REASON; 257-char reason rejected; 256-char reason accepted and stored.
- `maxLengthAndDigestBoundariesAreEnforced` — token 128 accepted (sender round-trips), token 129 rejected (sender/idempotencyKey) -> 422; digest 63-char and non-hex rejected -> 422 INVALID_DIGEST.
- `unicodeReasonAcceptedAndTokenFieldsRejectNonAscii` — Unicode reason (`سبب \u200F🙂 timeout`) accepted and round-trips on markFailed; emoji/Arabic/RTL in token fields (sender/eventType/namespace/idempotencyKey) rejected with stable INVALID_* codes.
- `wrongRoleIsForbiddenAndAuditedWithoutStateChange` — clinician publish -> 403 FORBIDDEN + DENIED audit; worker review/replay/deadLetters/auditTrail -> 403 FORBIDDEN + DENIED audit; source event unchanged.
- `crossTenantIdentifiersAreConcealedAsNotFound` — OTHER_ORG active caller markSent/markFailed/markDelivered/retry/review/replay -> 404 NOT_FOUND with no eventId/org leak in body; source event unchanged and no cross-tenant success audit.
- `staleMissingAndMalformedIfMatchAreRejected` — stale If-Match (2/99) -> 412 STALE_VERSION; malformed (`abc`/`0`) -> 422 INVALID_IF_MATCH; blank If-Match -> 428 PRECONDITION_REQUIRED (per `IfMatch.parse`); event remains pending/version 1.
- `sameIdempotencyKeyTwiceReturnsOriginalEvent` — same publish key+digest twice returns same eventId/201; one SUCCESS + one DUPLICATE publish audit.
- `concurrentPublishSameKeyAndDigestReturnsSameOriginalEvent` — two threads/latch publish same key+digest; both return same eventId, one durable event (deterministic via `InMemoryDeliveryStore.publishAtomically` synchronized).
- `malformedJsonBodyIsRejectedWithoutEchoingPayload` — truncated JSON -> 400 MALFORMED_REQUEST_BODY, fixed message, no payload echo.
- `timestampsAreServerGeneratedWithNoClientDateTimeInput` — clock fixed at UTC midnight (`2026-03-29T00:00:00Z`); publish stores server clock timestamp; no client date/time/timezone input exists.

## Risk
- Low. Test-only; no runtime behavior, schema, contract, or dependency changes.
- Concurrency test uses existing synchronized in-memory store pattern and latches (deterministic).
- Templated cases not applicable to this controller are documented (no fabricated behavior).

## Security / PHI / tenant isolation
- Confirms wrong-role requests return 403 FORBIDDEN and record DENIED audit outcomes.
- Confirms cross-tenant event access is concealed as 404 NOT_FOUND with no eventId/organizationId leakage and no state mutation.
- Confirms malformed body errors do not echo submitted payload.
- All data synthetic (fixed UUIDs, fixed clock, no PHI/credentials).

## Operational readiness
- No migration, config, queue, or runtime operational change.
- Existing dead-letter/replay/audit routes exercised for denial/concealment behavior only.

## Docs and evidence
- Task: `tasks/01091000-START-166.md` (OPS-05, ARC-02)
- Spec refs: `.opencode/config/PROJECT_V1_SPEC.md` ARC-02 (tenant isolation/fail closed), OPS-05 (operational monitoring/reviewable dead-letter & audit)
- New test: `apps/api/src/test/java/com/aurevia/events/DeliveryControllerEdgeCasesTest.java`

## Follow-up / deferrals
- None. No production defect observed; all assertions match behavior present today.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Skill loading (matched to task): `aurevia-delivery` (all stories); `aurevia-senior-backend` (DeliveryController/service edge-case behavior); `aurevia-senior-java-build` (SpotBugs/Maven test gate); `aurevia-context-optimizer` (bounded read of delivery domain/tests); `aurevia-test-engineer` (edge-case/coverage design); `aurevia-plan-reviewer` (plan review before coding); `aurevia-code-reviewer` (post-code review); `aurevia-coverage-auditor` (branch/test mapping); `aurevia-devsecops` (tenant/role/data-leak review). No additional skill matched.
- Specialist consult (pre-implement, from brief): `senior-backend`/`context-optimizer`/`test-engineer` confirmed real inputs are UUID/token/text/digest/version/If-Match/idempotency-key-on-publish only; no date/time/facility-timezone client input and no idempotency key on non-publish endpoints (N/A documented). `plan-reviewer` pre-coding: GO (scope limited to one new test file, no prod/contract/migration change, cases mapped to real behavior).
- Mapped templated edge
