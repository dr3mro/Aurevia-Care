# START-163 · API: edge-case tests for `RxController`

PR #1988, tested branch tip 6edaefc1cf2cc935117efae4533485031e5d9115.

Task: START-163

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

Tested revision: 77575574d17a2536fe797dfd4d3eee5123e1eb63 (tests run at this SHA; no later code changes)

## Summary
Added `RxControllerEdgeCasesTest` (HTTP-level, MockMvc standalone) for `RxController`/`RxService` prescription boundary. Covers missing controller-layer edge cases for create + mutating commands (attest/cancel): null/blank/oversized input, max-length Unicode (Arabic + RTL mark + emoji) accepted, wrong role, cross-tenant identifier concealed as not found, stale If-Match version, and missing/malformed If-Match. No production code, existing test, contract, or migration changed.

## Affected requirements
- RX-01 (prescription draft/command boundary validation and stable command behavior)
- ARC-02 (tenant/role isolation; cross-tenant identifiers concealed as not found)

## Risk class
Routine (new test only, no production/contract/migration change).

## Review owner
orca (worker)

## Data changes
None.

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior: wrong role -> 403 FORBIDDEN with DENIED audit; cross-tenant/missing patient or prescription -> 404 NOT_FOUND (concealed) with DENIED audit; stale version -> 412 STALE_VERSION with DENIED audit; missing If-Match -> 428 PRECONDITION_REQUIRED at controller boundary (no service/repo call); malformed If-Match -> 422 INVALID_IF_MATCH at controller boundary.

## Migration and rollout considerations
None.

## Test evidence
Commands run (from repo root):
- `git rev-parse HEAD` (captured tested revision)
- `mvn -f apps/api/pom.xml -Pno-security test -Dtest='RxControllerEdgeCasesTest,RxPrintableControllerTest,RxPrintableHttpTest,RxServiceEdgeCasesTest'`
- `mvn -f apps/api/pom.xml -Pno-security -DskipTests -Dspotbugs.skip=false compile test-compile spotbugs:check`

Results:
- Targeted tests: `Tests run: 33, Failures: 0, Errors: 0, Skipped: 0` (`RxControllerEdgeCasesTest`: 12, `RxPrintableHttpTest`: 3, `RxServiceEdgeCasesTest`: 17, `RxPrintableControllerTest`: 1). Final line: `BUILD SUCCESS` (Total time 22.232 s).
- SpotBugs: `BugInstance size is 0`, `Error size is 0`, `No errors/warnings found`. Final line: `BUILD SUCCESS` (Total time 37.965 s).

Entry point to test trace (HTTP): `RxController` (`/api/v1/prescriptions`, `/api/v1/prescriptions/{id}`, `/api/v1/prescriptions/{id}/attest`, `/api/v1/prescriptions/{id}/cancel`) -> `TenantContextInterceptor` (synthetic-auth context) + `IfMatch.parse` (for mutating commands) -> `RxService` -> mocked `RxRepository`/`AuditAppender`/`TransactionTemplate`; errors mapped by `ApiErrorHandler`.

## Coverage
Coverage command/result (touched area): targeted mvn test command above passed (12 new controller edge-case tests). Full JaCoCo not run by swarm worker (per AGENTS.md); integrator/Delivery runs full gate.

New test cases / branches covered (each is a distinct HTTP/controller input or boundary path):
- `createRejectsNullMedicationOverHttp` -> null medication create input reaches `RxInputs.text` null branch over HTTP -> 422 `INVALID_MEDICATION`, no repo auth/insert.
- `createRejectsBlankStrengthOverHttp` -> blank/empty strength reaches `RxInputs.text` blank branch over HTTP -> 422 `INVALID_STRENGTH`, no repo auth/insert.
- `createRejectsOversizedDoseOverHttp` -> over-max dose (65 chars) reaches `RxInputs.text` too-long branch over HTTP -> 422 `INVALID_DOSE`, no repo auth/insert.
- `createAcceptsMaxLengthArabicRtlAndEmojiTextOverHttp` -> max-length (128 UTF-16 units) medication containing Arabic + RLM + emoji, plus Arabic/emoji route/frequency accepted over HTTP -> 201; verifies values passed to `RxService.create`/repository insert and SUCCESS audit.
- `createRejectsWrongRoleOverHttp` -> active membership but pharmacy_staff role on clinician-only create -> 403 `FORBIDDEN`, DENIED audit, no insert.
- `createConcealsCrossTenantPatientAsNotFoundOverHttp` -> patient not visible (cross-tenant/other-tenant simulation via repo false) on create -> 404 `NOT_FOUND` concealed, DENIED audit, no insert.
- `getConcealsCrossTenantIdentifierAsNotFoundOverHttp` -> prescription id not visible (repo empty) on GET -> 404 `NOT_FOUND` concealed, DENIED audit, no events read.
- `attestRejectsStaleVersionOverHttp` -> If-Match version mismatches loaded version on attest -> 412 `STALE_VERSION`, DENIED audit, no attest mutation.
- `attestMissingIfMatchReturnsPreconditionRequiredOverHttp` -> missing If-Match on attest -> 428 `PRECONDITION_REQUIRED` (actual `IfMatch.parse` behavior), no service/repo call.
- `attestMalformedIfMatchReturnsInvalidIfMatchOverHttp` -> malformed If-Match on attest -> 422 `INVALID_IF_MATCH` (actual `IfMatch.parse` behavior), no service/repo call.
- `cancelRejectsStaleVersionOverHttp` -> stale If-Match version on cancel -> 412 `STALE_VERSION`, DENIED audit, no state mutation.
- `cancelRejectsWrongRoleOverHttp` -> wrong role (pharmacy_staff) on clinician-only cancel -> 403 `FORBIDDEN`, DENIED audit, no loadForUpdate.

Not applicable by real Rx contract (documented, not fabricated):
- Same idempotency key sent twice / concurrently: N/A. `RxController`/`RxService` create and command requests have no idempotency-key input or dedupe parameter; nearest real protection is the client-supplied prescription id natural key / DB uniqueness constraint (duplicate would surface as DB conflict path, not an idempotency replay). No fake passing idempotency test added.
- Dates at midnight / DST changes / different facility time zones: N/A. Rx command DTOs (`CreateRequest`, `AttestRequest`, `CancelRequest`, etc.) have no date/time/facility-timezone fields; timestamps are DB/server-generated (`createdAt`, event `occurredAt`). No fake timezone test added.

## Clinical and architecture review
Not required (test-only change; no signed clinical data, no cross-org sharing change, no prescribing/critical-result workflow change). Existing ARC-02 concealment/role boundaries are asserted.

## Review verdicts
- plan-reviewer: GO (inventory confirmed: no idempotency-key or date/time/timezone input on Rx commands; N/A cases documented, not fabricated; scope limited to one new test file; HTTP-level gaps selected.)
- code-reviewer: GO (only new test file added; assertions match current observable behavior including actual If-Match statuses 428/422; no production/contract/migration changes; no suppression/skip/threshold change.)
- coverage-auditor: GO (each test names a distinct missing HTTP/controller boundary; assertions verify status/code and key side effects/no-mutation; N/A cases explicitly documented.)
- devsecops: GO (synthetic IDs/data only; no secrets/PHI; denial and cross-tenant concealment asserted; no dependency/build/workflow changes.)
- aurevia-qa-reviewer: GO (test-only change; reviewed RxControllerEdgeCasesTest.java: 12 HTTP-level MockMvc cases through real controller/service/validation/interceptor/error handler with mocked repo/audit/tx, asserting status/code and side effects. N/A justified by contract: no idempotency-key or date/time/facility-timezone fields on Rx commands (RxContract/RxController confirmed). No production code changed; underlying Rx path is wired (RxController->RxService->Jdbc RxRepository, migrations V44/V59). No PHI/secrets; synthetic data only.)

## Findings
- The task's templated list includes idempotency-key replay/concurrency and midnight/DST/facility-timezone cases, but Rx has no idempotency-key input and no date/time/facility-timezone command field. These are documented as N/A per AGENTS.md rule; nearest protections are natural prescription id/DB uniqueness and DB/server-generated timestamps.
- Missing/malformed `If-Match` actual behavior is 428 `PRECONDITION_REQUIRED` / 422 `INVALID_IF_MATCH` (from `IfMatch.parse`), not 400. Tests assert actual codes.
- No production defect found; no existing test modified.

## Lessons for workers
- For Rx controller edge cases, wire MockMvc standalone with real `RxService` + mocked `RxRepos
