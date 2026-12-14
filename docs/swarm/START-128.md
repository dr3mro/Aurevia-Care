# START-128 · API: edge-case tests for `FinanceService`

PR #1920, tested branch tip 115cf7ccbf7f49287e54774660af468f53edbf6e.

Task: START-128

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added green edge-case unit coverage for `FinanceService` (FIN-01, ARC-02) in a new test-only class `FinanceServiceEdgeCasesTest`. The tests pin boundary-valid inputs, Unicode pass-through, wrong-role denial/audit, tenant non-disclosure (404 not 403), stale-version rejection, and deterministic same-reference replay/conflict behavior using the existing Mockito + `TransactionTemplate` style. No production code, contract, migration, or existing test was changed.

## Affected requirements
- FIN-01 (self-pay finance workflow: fixed-precision amounts, state/version guards, replay dedup/conflict, approvals/reasons, finance-only access)
- ARC-02 (tenant/authorization boundary: role denial audited, invisible identifiers indistinguishable as not-found)

## Risk class
Routine (test-only, single new test file in existing finance test package).

## Review owner
orca (worker)

## Data changes
none

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior: wrong-role commands are denied with 403 `FORBIDDEN` and audited as `DENIED` for the acting tenant/action/resource; invisible IDs return 404 `NOT_FOUND` with fixed message and no leaked fields/mutations; replay/conflict paths emit existing `*_REPLAY`/`CONFLICT` audit outcomes.

## Migration and rollout considerations
none

## Test evidence
Tested revision: d83e641c12edf3f22d156a3255e7ce42722468e0

Commands run (targeted; no full `mvn verify`, no full integration suite):
1. `mvn -f apps/api/pom.xml -Dtest='FinanceServiceEdgeCasesTest,FinanceNegativePathsTest,FinanceLedgerTest,InvoiceListServiceTest,InvoiceListControllerTest,GenerateItemizedSelfPayInvoicesCurrencyInvoiceTest,SupportDraftIssuedPaidPartiallyPaidVoidTest,RecordPaymentRefundCreditLinkedImmutableEntriesTest,ApplyBalanceChangesTransactionallyDeduplicatePaymentReferencesTest,ReconcileDailyTotalsWithoutExposingClinicalNarrativeTest' test`
   - Final lines:
     - `[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.143 s -- in com.aurevia.finance.FinanceServiceEdgeCasesTest`
     - `[INFO] Tests run: 69, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`
     - `[INFO] Total time:  40.093 s`
2. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Final lines:
     - `EXIT:0` (no SpotBugs findings; command completed successfully)

Entry point to test trace:
- `FinanceService.create/issue/postEntry/voidInvoice/get/reconcile` + `FinanceInputs` validation + `FinanceActions` authorization -> `com.aurevia.finance.FinanceServiceEdgeCasesTest` (Mockito service boundary, synthetic fixtures).

## Coverage
No production code changed; coverage impact is test-only (new test class). The new tests exercise existing FinanceService/FinanceInputs branches deterministically:
- max-length valid create fields accepted (description 120, serviceReference 200) -> `maxLengthCreateFieldsAreAccepted` (asserts insertItem/insertInvoice called with max-length values).
- max-length valid credit reference 128 + reason 500 accepted and digest/write path taken -> `maxLengthReferenceAndReasonAreAccepted` (asserts insertEntry digest/args, updateInvoice).
- Unicode Arabic/RTL mark/emoji accepted in text fields (description/serviceReference/reference/reason pass-through) -> `unicodeTextIsAcceptedInTextFields` (asserts stored/passed values and digest).
- wrong role denied+audited for refund/credit/void/reconcile/get (no side effects) -> `wrongRoleDeniedAndAuditedForRemainingCommands` (asserts 403 FORBIDDEN per action, DENIED audit per action/resource, no repo writes/reads).
- other-tenant/invisible id non-disclosure for refund/credit -> `otherTenantsIdLooksLikeNotFoundForRefundAndCredit` (asserts 404 NOT_FOUND fixed message, not 403, no writes/receipt/audit).
- stale version 412 for refund/credit (replay lookup before version check) -> `staleVersionRejectedForCreditAndRefund` (asserts STALE_VERSION, findByReference called, no writes/receipt/SUCCESS audit).
- same reference same payload replay/no second write for credit (stale version accepted) -> `duplicateCreditReferenceSamePayloadReplaysWithoutSecondWrite` (asserts replay audit, no insert/update/receipt).
- same reference same payload replay/no second write for refund (stale version accepted) -> `duplicateRefundReferenceSamePayloadReplaysWithoutSecondWrite` (asserts replay audit, no insert/update/receipt).
- max-length void reason 500 accepted -> `maxLengthVoidReasonIsAccepted` (asserts voidInvoice called with reason, state VOID).
- same reference different payload conflict for credit -> `duplicateCreditReferenceDifferentPayloadConflicts` (asserts 409 REFERENCE_CONFLICT, CONFLICT audit, no writes).
- midnight/DST-boundary UTC canonical cursors accepted by list (canonical Instant parsing boundary) -> `midnightAndDstBoundaryUtcCursorsAreAccepted` (asserts query called with canonical instant/id for each cursor).

JaCoCo was not run (worker constraint: no full `mvn verify`); targeted finance package tests and SpotBugs were run as above.

## Review verdicts
- plan-reviewer: GO (after fixing required gaps: dropped duplicate list case; added refund replay; clarified stale/replay/non-disclosure assertions)
- code-reviewer: GO (optional nit fixed: corrected Javadoc to remove "list" from wrong-role case list)
- coverage-auditor: GO (optional: unicode credit test could also assert returned view; existing insertEntry digest/arg verifications already fail on wrong pass-through)
- devsecops: GO
- aurevia-qa-reviewer: GO (test-only scope verified: 11/11 targeted tests pass on current HEAD; cases cover max-length, Unicode/RTL/emoji, wrong-role denial+audit, tenant non-disclosure 404, stale version, deterministic replay for credit/refund and conflict; same-moment concurrency and facility-local timezone not representable in service/unit boundary and are honestly documented in Why this is not finished; no production/contract/migration changes, no suppressions)

## Findings
- Plan-reviewer (pre-code, NO-GO then fixed): required dropping `list` wrong-role case (already covered by `InvoiceListServiceTest`), making credit/refund replay cases explicit (type-specific replay audit, stale expectedVersion accepted, no second write), and keeping refund/credit stale/non-disclosure cases on valid requests. All required gaps fixed in the test.
- senior-backend (confirmation): `execute()` authorizes all commands with 403 FORBIDDEN + DENIED audit; `list` uses READ/ALL; invisible id maps to 404 NOT_FOUND "invoice not found" via `notFound()`; postEntry does replay lookup before version check (replay wins); max lengths 120/200/500/128/subject/currency as coded; text validation trims/length-checks only so Unicode/RTL/emoji are accepted within Java UTF-16 length; cursor requires canonical `Instant.toString()` + UUID and has no facility timezone logic.
- devsecops (pre-code): GO - synthetic IDs only, no PHI/secrets/logging, tenant non-disclosure and wrong-role denial/audit assertions required, no threaded concurrency test.
- test-engineer (matrix): proposed deterministic gaps; selected cases implemented; concurrency/timezone-not-representable cases documented as not provable.
- code-reviewer (post-code): GO; fixed optional Javadoc nit (removed stale "list" mention). 
- coverage-auditor (post-code): GO; optional suggestion to assert returned view in unicode credit case noted (existing digest/arg verifications already meaningful).
- devsecops (post-code): GO; confirmed synthetic-only, no secrets/PHI/logging, non-disclosure and denial/audit assertions, no flaky concurrency test, no suppressions.

## Lessons for workers
- For FinanceService edge-case tests, reuse `FinanceNegativePathsTest`'s Mockito + `TransactionTemplate` + `TenantContext` pattern and assert audit action/resource/outcome plus "no side effect" repo verifications; replay happens before ver
