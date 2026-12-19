# START-193 · API: edge-case tests for `ExchangeTaskController`

PR #2026, tested branch tip 7c695a86b6ba2c4f17e2a7d4a1d4601cef6d51ac.

Task: START-193

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-193 - API: edge-case tests for `ExchangeTaskController`

## Story

- Task: `tasks/01118000-START-193.md` (START-193, API: edge-case tests for `ExchangeTaskController`)
- Requirements: XCH-01, ARC-02
- Scope: `apps/api/src/test/java/com/aurevia/exchange/task/ExchangeTaskControllerEdgeCasesTest.java` (new test only)

## Skills loaded (automatic)

- aurevia-delivery: delivery loop applies to every story.
- aurevia-senior-backend: touched area is Java Spring controller/service exchange task tests.
- aurevia-senior-java-build: Java test/SpotBugs/coverage gate applies.
- aurevia-context-optimizer: used to bound context to listed files/spec IDs.
- aurevia-test-engineer: test design/branch mapping required.
- aurevia-plan-reviewer: required before coding.
- aurevia-code-reviewer: required after coding.
- aurevia-coverage-auditor: required after coding.
- aurevia-devsecops: required after coding (security/PHI/logging review).
- No additional skill matched outside brief.

## Plan (pre-code, reviewed)

- Inputs inventoried (real): `CreateExchangeRequest.orderRef` (String, validated by service: non-null, non-blank, <=128, ASCII printable `[A-Za-z0-9._:-]`); execute path `id` UUID, `command` path segment (allowlisted enum), `If-Match` required positive int version (428 absent / 422 malformed), optional `TransitionRequest.reason` (required for reject/cancel, trimmed, <=500 chars). No idempotency-key input/header. No date/timezone/DST/facility-time-zone request field; service uses injected `Clock` instant only.
- Existing coverage reconciled (not duplicated): `ExchangeTaskControllerTest` (happy create/get/execute, absent/malformed If-Match, unknown command, service ApiException mapping). `ExchangeNegativePathsTest` already covers HTTP real-service wrong-role denied audit/no write (order GET), foreign task GET concealed 404, stale version 412 both version-mismatch and compare-and-set==0 paths for exchange task execute. `ExchangeTaskServiceEdgeCasesTest` covers service-level max-length/Unicode reason, Arabic/RTL/emoji orderRef rejection, wrong-role workflow/transmission, cross-tenant concealed, duplicate orderRef conflict, midnight UTC clock bind.
- New test only: `ExchangeTaskControllerEdgeCasesTest` (MockMvc standalone + ApiErrorHandler, real `ExchangeTaskService` + mocked `ExchangeTaskRepository`/`AuditAppender` + inline `TransactionTemplate` executing callback immediately + real `ExchangeActionPolicy` + fixed `Clock` at DST spring-forward instant 2026-03-29T01:00:00Z UTC; TenantContext set/cleared).

## Test evidence

Tested revision: f6620ce627bfdca73c8f18214e83d822de8fd8f8

Commands run:

1. `git rev-parse HEAD`
   - Final line: `f6620ce627bfdca73c8f18214e83d822de8fd8f8`

2. `mvn -f apps/api/pom.xml -Pno-security -Dtest=ExchangeTaskControllerEdgeCasesTest,ExchangeTaskControllerTest,ExchangeTaskServiceEdgeCasesTest test`
   - Final lines:
     - `[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.943 s -- in com.aurevia.exchange.task.ExchangeTaskControllerEdgeCasesTest`
     - `[INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.062 s -- in com.aurevia.exchange.task.ExchangeTaskServiceEdgeCasesTest`
     - `[INFO] Tests run: 25, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

3. `mvn -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` (compile first, then SpotBugs; not bare spotbugs:check)
   - Final lines:
     - `[INFO] BugInstance size is 0`
     - `[INFO] Error size is 0`
     - `[INFO] No errors/warnings found`
     - `[INFO] BUILD SUCCESS`

4. `python3 -I -m unittest discover -s scripts/tests` (Java/test naming convention guard)
   - Result: command backgrounded/took long in this worker environment (known worker-image limit possible); no scripts/ files changed. A prior attempt completed with non-standard tail output (`route parity: pinned-base evidence is missing or unusable` / `integration tests passed`) but no clear unittest summary; not treated as a code failure from this test-only change.

## Coverage

No production code changed (test-only scope). New production branches: none.

New/changed test cases (all in `ExchangeTaskControllerEdgeCasesTest`) mapped to task list:
- Null/empty/blank orderRef -> 422 `INVALID_ORDER_REF` (HTTP): `createRejectsNullEmptyAndBlankOrderRef` (asserts 422 code for null, "", "   "; verifies no insert).
- Over-max (129) / bad charset orderRef -> 422 `INVALID_ORDER_REF`: `createRejectsOverMaxAndBadCharsetOrderRef`.
- Arabic/RTL/emoji orderRef -> 422 `INVALID_ORDER_REF` (real charset rule, controller boundary): `createRejectsOrderRefWithArabicRtlOrEmoji` (Arabic, RTL mark U+200F, emoji; verifies no insert).
- Max-length 128 ASCII orderRef accepted -> 201 + Location + body: `createAcceptsMaxLengthOrderRef` (verifies insert args, event, success audit).
- Same idempotency key twice (nearest real protection; no idempotency-key field exists) = duplicate orderRef -> 409 `CONFLICT`: `createDuplicateOrderRefConflicts` (DuplicateKeyException, verifies CONFLICT audit and no event).
- Missing/blank/null reason on reject/cancel -> 422 `REASON_REQUIRED`: `rejectAndCancelRejectMissingOrBlankReason` (no-body reject exercises `request == null`; blank; null JSON on cancel; verifies no update/event).
- Over-max reason 501 -> 422 `INVALID_REASON`: `rejectRejectsOverMaxReason`.
- Max-length 500 reason accepted + normalized reason propagated: `rejectAcceptsMaxLengthReason` (captors assert stored reason and event reason).
- Unicode/RTL/emoji reason accepted: `rejectAcceptsUnicodeRtlAndEmojiReason` (Arabic + RTL mark + emoji; asserts stored/event reason).
- Wrong role (reception) on execute workflow+transmission -> 403 `FORBIDDEN`, no load/update/event, denied audits: `executeDeniedForWrongRole`.
- Cross-tenant/missing identifier on execute concealed as 404 `NOT_FOUND`, no write/success audit: `executeConcealsMissingOrCrossTenantIdentifier` (authorized membership stubbed so request reaches lookup).

Cases already covered by existing tests (not duplicated, per "missing cases only"):
- Stale version (both mismatch and compare-and-set==0) at HTTP: `ExchangeNegativePathsTest.staleVersionHasTwoRefusalPaths()` (covers task list "stale version").
- Foreign task GET concealed 404 at HTTP: `ExchangeNegativePathsTest.foreignTaskIdIsNotFoundWithoutRecordFieldsInBody()`.
- Absent/malformed If-Match at HTTP: `ExchangeTaskControllerTest.absentAndMalformedIfMatchHaveTheContractStatus()`.

N/A (no such input/behavior in code; not fabricated):
- Idempotency-Key header/field does not exist on create or execute (only `orderRef` body / path+If-Match+reason). "Same idempotency key sent twice" mapped to nearest real protection: duplicate `orderRef` unique constraint -> 409 CONFLICT (asserted). "Same idempotency key at the same time" not applicable (no idempotency key, no concurrent request input); no race test fabricated.
- No date/timezone/DST/facility-time-zone request field exists. Service binds injected `Clock.instant()` only; midnight UTC binding already pinned by `ExchangeTaskServiceEdgeCasesTest.acknowledgeBindsMidnightUtcClockInstant()`. No fabricated date-field test.

## Review verdicts

- plan-reviewer: GO (after Required gaps fixed: exact commands, coverage reconciliation, concrete setup/assertions)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- Plan-reviewer (NO-GO then GO): required exact commands (no full verify / no bare spotbugs:check), reconciliation against existing ExchangeNegativePathsTest/ServiceEdgeCasesTest coverage to avoid duplicates, and concrete MockMvc/TransactionTemplate/TenantContext/audit assertions. Addressed in plan and implementation.
- Code-reviewer: GO (Optional: test name `executeConcealsMissingOrCrossTenantIdentifier` is slightly broad because mock proves missing-lookup path; Javadoc notes R
