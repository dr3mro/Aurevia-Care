# START-126 · API: edge-case tests for `RxService`

PR #1918, tested branch tip dc37a24b04e29be088de685351281fc87f25bf3e.

Task: START-126

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `RxServiceEdgeCasesTest` (service-level, mocked repository/audit) to cover missing RxService edge cases for RX-01/ARC-02: invalid/null/blank/oversized inputs, max-length and Arabic/RTL/emoji text acceptance, wrong-role/no-membership denial, cross-tenant/invisible identifiers concealed as NOT_FOUND, stale version, and wrong-prescriber ownership check. No production code, contracts, or migrations changed.

## Affected requirements
- RX-01
- ARC-02

## Risk class
Cross-boundary (prescription service authorization/tenant boundary tests; test-only change).

## Review owner
orca

## Data changes
none

## Authorization boundaries and audit events
No changes. Tests assert existing behavior: missing active membership / wrong role -> 403 FORBIDDEN with DENIED audit; cross-tenant/invisible patient or prescription -> 404 NOT_FOUND; wrong prescriber on owned command -> 403 FORBIDDEN with DENIED audit.

## Migration and rollout considerations
none

## Test evidence
Tested revision: d83e641c12edf3f22d156a3255e7ce42722468e0

Commands run (from `/__w/Aurevia-Care/Aurevia-Care`):
- `git merge --no-edit origin/main`
  - final line: `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.prescription.rx.RxServiceEdgeCasesTest,com.aurevia.prescription.rx.*Test' test`
  - final lines: `Tests run: 41, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  34.367 s`
- `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
  - final lines: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.prescription.rx.RxServiceEdgeCasesTest' test` (rerun after reviewer optional fixes: added no-insert assertion on wrong-role create, asserted max-quantity result, added non-applicability javadoc)
  - final lines: `Tests run: 17, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`

## Coverage
Scope is test-only (new test file `apps/api/src/test/java/com/aurevia/prescription/rx/RxServiceEdgeCasesTest.java`); no production Java lines changed, so no production coverage delta.

New/covered cases and the test that asserts them:
- null medication rejected (422 INVALID_MEDICATION) -> `createRejectsNullMedication`
- blank strength rejected (422 INVALID_STRENGTH) -> `createRejectsBlankStrength`
- oversized dose rejected (422 INVALID_DOSE) -> `createRejectsOversizedDose`
- max-length (128) medication with Arabic/RTL mark/emoji accepted; Arabic/RTL/emoji route/frequency accepted -> `createAcceptsMaxLengthArabicRtlAndEmojiText`
- null prescriptionId rejected (422 INVALID_PRESCRIPTIONID) -> `createRejectsNullPrescriptionId`
- invalid patientId rejected (422 INVALID_PATIENTID) -> `createRejectsInvalidPatientId`
- null/0/1000 quantity rejected (422 INVALID_QUANTITY) -> `createRejectsInvalidQuantityBoundaries`
- max quantity 999 accepted (result asserted) -> `createAcceptsMaximumQuantity`
- invalid prescriber subject rejected (422 INVALID_PRESCRIBERSUBJECT) -> `createRejectsInvalidPrescriberSubject`
- no active membership denied (403 FORBIDDEN + DENIED audit, no insert) -> `createDeniesCallerWithoutActiveMembership`
- wrong role denied (403 FORBIDDEN + DENIED audit, no insert) -> `createDeniesCallerWithWrongRole`
- cross-tenant/invisible patient concealed as 404 NOT_FOUND (no insert, DENIED audit) -> `createConcealsPatientFromAnotherTenantAsNotFound`
- cross-tenant/invisible prescription concealed as 404 NOT_FOUND on read (no events, DENIED audit) -> `getConcealsPrescriptionFromAnotherTenantAsNotFound`
- stale version rejected (412 STALE_VERSION, no attest mutation, DENIED audit) -> `attestRejectsStaleVersion`
- wrong prescriber denied before state/version (403 FORBIDDEN, no attest mutation, DENIED audit) -> `attestDeniesWrongPrescriberBeforeStateOrVersion`
- wrong role on attest denied (403, DENIED audit, no load) -> `attestDeniesCallerWithWrongRole`
- stale version on cancel rejected (412 STALE_VERSION, no state change, DENIED audit) -> `cancelRejectsStaleVersion`

## Clinical and architecture review
Not required (test-only change; no clinical workflow/data contract change).

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Requested case "same idempotency key sent twice and at the same time" is not applicable to current `RxService`: the service has no Idempotency-Key/header handling and no idempotency repository. `create` validates caller-supplied `prescriptionId` and inserts once; duplicate-ID/concurrent conflict is a DB constraint behavior that cannot be honestly asserted through the mocked repository boundary without fabricating behavior.
- Requested case "dates at midnight, daylight-saving changes and different facility time zones" is not applicable to current `RxService`: no command accepts a date/time input and the service does not perform facility-timezone logic; timestamps are persisted/returned as `Instant` values.
- Existing tests inspected: `LocalPrescriptionPrintTest`, `RxInputsUuidTest`, `RxPrintableControllerTest`, `RxPrintableHttpTest`, `RxPrintableServiceTest` (no existing `RxService` command edge-case coverage beyond printable path).
- Addressed optional reviewer findings: added `insert`-never-called assertion on wrong-role create denial; asserted returned prescription id on max-quantity acceptance; documented idempotency/timezone non-applicability in test Javadoc. Plan-reviewer optional suggestions (cancel wrong-prescriber / invalid reason) not added because existing attest wrong-prescriber covers the same `lockedByPrescriber` ownership-before-state/version invariant and cancel invalid-reason was outside the requested missing-case list; no Required gaps.

## Lessons for workers
- For RxService edge-case tests, mock `TransactionTemplate` to execute the callback directly and set/clear `TenantContext`; use real `RxActions` so role matrix is exercised.
- Before adding "idempotency" or "timezone" tests, confirm the service actually accepts those inputs; otherwise document the gap as non-applicable instead of faking a passing test.

## Why this is not finished
Not finished for the requested idempotency/date-time cases only because they are not representable in current `RxService` API/behavior:
- Idempotency key twice/concurrent: no idempotency key input or dedupe path in `RxService.create`/commands; only DB-level duplicate handling exists. Next step: if product wants this, add an explicit idempotency-key contract and repository/service support (new task), then test same key twice and concurrent duplicate submission.
- Midnight/DST/facility time zones: no date/time command input and no timezone conversion in `RxService`. Next step: if a command accepts facility-local times, add tests with fixed clock/timezone fixtures around DST transitions.
