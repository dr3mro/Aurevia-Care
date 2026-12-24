# START-157 · API: edge-case tests for `ExchangeTaskService`

PR #1987, tested branch tip 5c5ea1e1bc63d991e7fac28c1d12e8274a54a60e.

Task: START-157

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `ExchangeTaskServiceEdgeCasesTest` (test-only) to pin missing edge-case behavior for `ExchangeTaskService` (XCH-01, ARC-02). The tests cover max-length valid orderRef/reason boundaries, Unicode/RTL/emoji reason acceptance, Unicode/RTL/emoji orderRef rejection, wrong-role execute denial for workflow and transmission commands, cross-tenant/missing identifier concealment as NOT_FOUND with no state/audit leak, and midnight UTC clock binding for clinical acknowledgment. No production code, existing test, contract, or migration changed.

## Affected requirements

- XCH-01
- ARC-02

## Risk class

Cross-boundary (exchange workflow authorization/tenant concealment behavior) — test-only coverage change.

## Review owner

senior-backend / test-engineer (brief-named); security review for role/tenant assertions.

## Data changes

None.

## Authorization boundaries and audit events

No changes. Tests assert existing behavior: wrong-role execute (reception) is denied with 403 and DENIED audit (`EXCHANGE_WORKFLOW` / `EXCHANGE_TRANSMISSION`), and no task load/state/event write occurs. Cross-tenant/missing identifiers (repository returns empty, modeling RLS concealment) return 404 with no history/SUCCESS audit/state mutation.

## Migration and rollout considerations

None (test-only).

## Test evidence

Tested revision: 0968468d4f1f433284212c5388edfd118bf77f07

Commands run (from /__w/Aurevia-Care/Aurevia-Care):

```sh
git rev-parse HEAD
# 0968468d4f1f433284212c5388edfd118bf77f07

mvn -f apps/api/pom.xml -Dtest=ExchangeTaskServiceEdgeCasesTest test
# [INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.439 s -- in com.aurevia.exchange.task.ExchangeTaskServiceEdgeCasesTest
# [INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0
# [INFO] BUILD SUCCESS
# [INFO] Total time:  21.898 s

mvn -f apps/api/pom.xml -Dtest=ExchangeTaskServiceEdgeCasesTest,ExchangeTaskServiceTest test
# [INFO] Tests run: 25, Failures: 0, Errors: 0, Skipped: 0
# [INFO] BUILD SUCCESS
# [INFO] Total time:  21.887 s

mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
# EXIT:0 (no SpotBugs findings; -q produced no output)

python3 -I scripts/check-pack.py
# Delivery tooling validated: 39 agents, 39 skills

python3 -I scripts/gen-opencode.py --check
# EXIT:0

python3 -I scripts/check-docs.py && python3 -I scripts/check-secrets.py && python3 -I scripts/check-names.py && python3 -I scripts/check-wiring.py && python3 -I scripts/check-constraints.py && python3 -I scripts/check-migrations.py --require-baseline && python3 -I scripts/swarm_gate.py validate-tasks --dir tasks
# Swarm gate: task validation valid: 1444 task files

bash scripts/quick-check.sh
# EXIT:1 (environment/worker-image false positives in scripts/tests; not caused by this change)
# Failing tests observed: test_check_pack.PackTests.test_committed_opencode_json_is_generated, test_simulated_user_skills_need_no_process_sections, test_system_namespace_skill_is_not_a_project_skill (compare working-tree .opencode/opencode.json CI profile vs gen.render(); but check-pack.py and gen-opencode.py --check both pass and file is skip-worktree S), test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape (empty archives in this worktree), test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant (background descendant 85818 survived gate cleanup). No scripts/opencode files changed by this task.
```

Entry point to test trace:
- `ExchangeTaskService.create/get/execute` -> `ExchangeTaskServiceEdgeCasesTest` (direct service unit tests with mocked `ExchangeTaskRepository`/`AuditAppender`, real `ExchangeActionPolicy`, fixed `Clock`, inline `TransactionTemplate`).

## Coverage

Targeted test command: `mvn -f apps/api/pom.xml -Dtest=ExchangeTaskServiceEdgeCasesTest test` — 9 tests, 0 failures, 0 errors, 0 skipped.

New/covered cases (each has assertions):
- `createAcceptsMaxLengthOrderReference` — max-length orderRef (128 chars, valid charset) accepted; asserts stored orderRef returned, `insert` called with 128-char ref, create event appended. Covers `orderRef()` length==128/pass boundary.
- `createRejectsOrderReferenceWithArabicRtlOrEmoji` — Arabic/RTL-mark/emoji in orderRef rejected (422 INVALID_ORDER_REF); asserts no `insert`. Covers regex/charset rejection branch for non-ASCII/RTL/emoji.
- `rejectAcceptsMaxLengthReason` — reason length==500 accepted on REJECT; asserts result/state/event carry 500-char reason. Covers reason length==500 pass branch.
- `rejectAcceptsUnicodeReason` — Arabic + RTL mark + emoji reason accepted on REJECT; asserts trimmed reason stored/passed to event. Covers Unicode reason pass branch.
- `cancelAcceptsUnicodeReason` — Arabic/emoji reason accepted on CANCEL; asserts reason stored/passed to event. Covers other reason-required workflow command path.
- `executeWorkflowDeniedForWrongRole` — reception attempts ACCEPT; asserts 403/FORBIDDEN, no load/update/event, DENIED audit for `EXCHANGE_WORKFLOW`. Covers authorize denied branch for workflow execute.
- `executeTransmissionDeniedForWrongRole` — reception attempts SEND; asserts 403/FORBIDDEN, no load/update/event, DENIED audit for `EXCHANGE_TRANSMISSION`. Covers authorize denied branch for transmission execute.
- `crossTenantIdentifierLooksNotFound` — repo returns empty for `get` and `execute` (RLS-concealed/missing); asserts 404/NOT_FOUND, no history, no READ SUCCESS audit, no update/event, no EXECUTE SUCCESS audit. Covers concealment/not-found branch (mock proves service decision only; real FORCE RLS isolation proven by existing Postgres ITs).
- `acknowledgeBindsMidnightUtcClockInstant` — fixed midnight UTC `2026-03-29T00:00:00Z`; asserts reviewedAt/reviewedRevision bound and actor not caller-supplied. Covers clock binding at midnight UTC instant boundary.

Already covered by existing tests (not duplicated): stale version/CAS conflict (`ExchangeTaskServiceTest.staleVersionAndLostUpdateAreConflictsWithoutHistory`), duplicate orderRef conflict (`duplicateOrderReferenceIsAuditedAsConflict`), null/blank/oversized/malformed orderRef rejections, null/malformed id, blank/oversized reject reason rejections, non-clinician/inactive acknowledge denial.

Not applicable (no such service input; named per AGENTS rule 13): same idempotency key twice/concurrently — `ExchangeTaskService.create/execute` has no idempotency-key parameter; nearest real protection is the unique orderRef DB constraint / `DuplicateKeyException` mapped to 409 (already covered). DST/facility time zone date fields — service has no timezone/date input and uses injected `Clock` instant only; midnight UTC instant binding is covered.

## Clinical and architecture review

N/A — test-only change; no clinical workflow/state machine/contract change. Security-sensitive assertions included for role denial and tenant concealment.

## Review verdicts

- plan-reviewer: GO (after addressing Required gaps: added transmission wrong-role case with EXCHANGE_TRANSMISSION audit assertion; corrected cross-tenant get/execute assertions to no history/no SUCCESS audit/no state write; named N/A cases explicitly)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO (test-only change; verified no production/contract/migration diff, service is controller-wired, assertions match real service behavior: max-length orderRef/reason boundaries, ASCII-only orderRef rejection for RTL/emoji, Unicode reason acceptance, wrong-role execute denied with no load/mutation and correct dimension audit, cross-tenant/missing concealed as 404 with no history/SUCCESS audit/state write; mock proves service decision only and note states real RLS isolation is proven by existing Postgres ITs; idempotency-key and facility-timezone cases correctly marked N/A with named missing inputs per rule 13)

## Findings

- `Exch
