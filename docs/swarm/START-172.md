# START-172 · API: edge-case tests for `FinanceController`

PR #2001, tested branch tip ba2b90579a0d29e8d20d09a9eec9d2c27948fd18.

Task: START-172

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-172 — API: edge-case tests for `FinanceController`

## Summary
Added controller-boundary edge-case tests for `FinanceController` (FIN-01, ARC-02) in a new test class only: `apps/api/src/test/java/com/aurevia/finance/FinanceControllerEdgeCasesTest.java`. No production code, existing test, contract, or migration changed.

## Requirements / acceptance mapping
- FIN-01 / ARC-02: pinned observable finance controller HTTP mapping (401/403/404 concealment, 412 stale version, If-Match preconditions) and thin-delegate pass-through behavior with synthetic fixtures.
- Empty/null/maximum-length input: covered via create/entry/void pass-through cases (max-length description 120, serviceReference 200, reference 128, reason 500; null/empty optional fields delegated unchanged).
- Arabic text, RTL mark, emoji: covered in create description/serviceReference and entry/void reason/reference with Arabic + `\u200F` + emoji.
- Wrong role: service 403 FORBIDDEN mapped for create/get/issue/payment/credit/refund/void/reconcile.
- Other-tenant identifier looks like not found: service 404 fixed message `invoice not found` mapped for get/issue/payment/void; asserted no 403 leak.
- Stale version: service 412 STALE_VERSION mapped for payment; If-Match missing/blank -> 428 PRECONDITION_REQUIRED, malformed/"0" -> 422 INVALID_IF_MATCH, weak quoted valid `W/"2"` parsed and delegated.
- Same idempotency key sent twice and at the same time: **N/A at controller boundary** (no `Idempotency-Key` header exists; no concurrent controller test). Deterministic evidence added: same reference/body delegated twice and service.postEntry invoked twice. Durable replay/dedup owned by `FinanceService.postEntry` (covered by existing `FinanceNegativePathsTest`/`FinanceServiceEdgeCasesTest`).
- Midnight/DST/facility time zones: midnight + EU DST spring/fall UTC cursor strings passed through on list. Facility time zone is **N/A** (no facility-time-zone/date-time field on finance commands; only cursor Instant string exists).

## Test evidence
Tested revision: 05622d347e96b3621a863beaec4d7791d1b916e9

Commands:
- `git merge --no-edit origin/main`
  - Final line: `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest=FinanceControllerEdgeCasesTest test`
  - Final lines: `Tests run: 8, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest=FinanceControllerEdgeCasesTest,InvoiceListControllerTest test`
  - Final lines: `Tests run: 13, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`
- `mvn -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - Final lines: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest=FinanceControllerEdgeCasesTest test` (after Javadoc/import cleanup)
  - Final line: `BUILD SUCCESS`

## Skills loaded (evidence)
- aurevia-delivery: matched (all stories require delivery loop/checkpoints).
- aurevia-senior-backend: matched (finance controller/service boundary and Spring MockMvc test style).
- aurevia-senior-java-build: matched (Maven test/SpotBugs verification commands).
- aurevia-context-optimizer: matched (identified smallest relevant finance files/tests).
- aurevia-test-engineer: matched (edge-case test design and coverage mapping).
- aurevia-plan-reviewer: matched (pre-code plan review requested by brief).
- aurevia-code-reviewer: matched (post-code review required before done).
- aurevia-coverage-auditor: matched (branch/case coverage audit required).
- aurevia-devsecops: matched (security/non-disclosure review required).

## Coverage
No production code changed (test-only). New test class `FinanceControllerEdgeCasesTest` branches/cases covered:
- `unauthenticatedRequestsReturn401`: missing X-Synthetic-Subject on get/id, reconcile, create, issue, payment, credit, refund, void -> 401 UNAUTHENTICATED; service not called.
- `wrongRoleDeniedReturns403`: service-thrown 403 mapped on create/get/issue/payment/credit/refund/void/reconcile -> 403 FORBIDDEN.
- `otherTenantIdConcealedAs404`: service-thrown 404 fixed message mapped on get/issue/payment/void -> 404 NOT_FOUND `invoice not found` (non-disclosure mapping).
- `staleVersionAndIfMatchPreconditionsMapped`: service 412 stale mapped on payment; missing/blank If-Match -> 428; malformed/"0" -> 422; weak quoted `W/"2"` parsed/delegated to service; void missing/malformed If-Match -> 428/422.
- `maxLengthAndUnicodeFieldsPassedThroughOnCreate`: max-length description(120)/serviceReference(200) + unitAmountMinor 0 delegated; unicode Arabic+RTL+emoji with null serviceReference delegated; empty serviceReference/empty description delegated.
- `maxLengthAndUnicodeFieldsPassedThroughOnEntryAndVoid`: max-length reference(128)/reason(500) with Arabic+RTL+emoji delegated on payment/credit/refund and void; exact record equality verified.
- `midnightAndDstUtcCursorsPassedThroughOnList`: midnight UTC, DST spring UTC, DST fall UTC cursor strings passed through to service.list.
- `sameReferenceRequestDelegatedTwiceNoFakeConcurrency`: identical payment request delegated twice; service.postEntry invoked twice (no idempotency header/concurrency at controller).

## Findings
- FinanceController is a thin HTTP adapter: it parses If-Match and delegates; auth/validation/replay/tenancy/version business decisions are service-owned.
- Existing coverage already present: `InvoiceListControllerTest` (list 401/403/422/ok/passthrough) and `FinanceNegativePathsTest` controller block (issue If-Match 428/422/0/weak valid). New class covers missing endpoints/cases without duplicating those exact issue precondition cases.
- N/A mapping (real behavior): no `Idempotency-Key` header in finance controller; no concurrent controller test; replay dedup is reference+digest in `FinanceService.postEntry`. No facility-time-zone/date field exists; only cursor Instant string.
- Senior-backend specialist (subagent, bounded): confirmed controller is thin delegate; 403/404/412 decisions service-owned (controller mapping only); max lengths 120/200/128/500; amount 0 invalid at service but controller delegates; no idempotency key/TZ. Recorded as reviewer/tool evidence.
- Test-engineer specialist (subagent, bounded): proposed MockMvc standalone structure, explicit body/If-Match fixtures, eq(record) pass-through assertions, and N/A notes. Recorded as reviewer/tool evidence.
- Plan-reviewer: required explicit request bodies/mock returns/split create case/named If-Match matrix/verification command; all addressed.
- Coverage-auditor flagged a Required Javadoc overclaim (payment/credit/refund/void named but only payment+void preconditions exercised); fixed by narrowing Javadoc to actual exercised endpoints. No production branch gap.

## Lessons for workers
- For finance controller MockMvc tests use `tools.jackson.databind.ObjectMapper` (Jackson 3), not `com.fasterxml.jackson.databind.ObjectMapper`.
- When a task asks for "idempotency key twice/concurrent" but the controller has no idempotency header, do not fake it: prove deterministic delegation and document the real replay owner.

## Review verdicts
- plan-reviewer: GO (after re-review addressing required gaps)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO
