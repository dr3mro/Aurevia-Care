# START-149 · API: edge-case tests for `StaffService`

PR #1978, tested branch tip e2a2f27979e19925f058198f0821b4ac10984475.

Task: START-149

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added missing service-level edge-case tests for `StaffService` (IAM-02/ARC-02) in a new test class only. No production code, contract, migration, or existing test was changed.

## Affected requirements
- IAM-02 (staff lifecycle: invite/deactivate/read/history authorization, validation, audit, concealment)
- ARC-02 (tenant-scoped access/fail-closed denial and not-found concealment behavior at service boundary; RLS analogue only)

## Risk class
Routine (test-only change in existing staff service test package).

## Review owner
Orchestrator / integrator.

## Data changes
none

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior:
- wrong role (`reception`, active membership) on deactivate/get/history returns 403 FORBIDDEN "missing action permission" and appends DENIED audit with correct action/resource; no follow-on business read/mutation.
- cross-tenant/invisible identifier cases are not reasserted as new tests because existing StaffServiceTest already covers empty-repo concealment (404 NOT_FOUND + NOT_FOUND audit) for get/history/deactivate. DB FORCE RLS is not claimed by this service-layer test.

## Migration and rollout considerations
none

## Test evidence
Tested revision: 3b2e9bd8da0b602f6490340db15a57a20fdd0345

Commands run (all from repo root `/__w/Aurevia-Care/Aurevia-Care`):
1. `mvn -f apps/api/pom.xml -Dtest=StaffServiceEdgeCasesTest test`
   - EXIT: 0
   - Final lines: `Tests run: 21, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  20.813 s`
2. `mvn -f apps/api/pom.xml -Dtest=StaffServiceEdgeCasesTest,StaffServiceTest,StaffListServiceTest test`
   - EXIT: 0
   - Final lines: `Tests run: 60, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  19.953 s` (initial run)
3. `mvn -f apps/api/pom.xml -Dtest=StaffServiceEdgeCasesTest,StaffServiceTest,StaffListServiceTest test` (after removing redundant cross-tenant tests per plan-reviewer Required gap)
   - EXIT: 0
   - Final lines: `Tests run: 57, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  20.003 s`
4. `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
   - EXIT: 0
   - Final lines: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS` / `Total time:  28.167 s`
5. `python3 -I -m unittest discover -s scripts/tests`
   - EXIT: 1 (unrelated/environment; no scripts/opencode.json files changed by this task)
   - Failures (5): `test_check_pack.PackTests.test_committed_opencode_json_is_generated` (`.opencode/opencode.json is stale: run scripts/gen-opencode.py` in this worktree state; I did not touch opencode.json/generator/skills/agents and cannot edit protected files), `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections` (same stale opencode.json), `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill` (same), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` (no archives in worktree), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup; environment/process flake).
   - Ran: 2652 tests, FAILED (failures=5, skipped=1) in 131.171s (second run similar: 2652 tests, failures=5, skipped=1).

Did not run `scripts/check.sh` / full `mvn verify` / integration test suites: swarm worker rule forbids full verify and integration suites (`scripts/check.sh` delegates to full `apps/api/check.sh`); integrator runs full gate.

Entry point to test trace:
- `StaffService.invite/get/deactivate/history` input validation and authorization branches -> `StaffServiceEdgeCasesTest` (Mockito service-level, synchronous TransactionTemplate).

## Coverage
Touched production files: none (test-only change).
Touched test file: `apps/api/src/test/java/com/aurevia/staff/StaffServiceEdgeCasesTest.java`.

Coverage command/result for touched area (targeted, no full verify per worker rule):
- `mvn -f apps/api/pom.xml -Dtest=StaffServiceEdgeCasesTest,StaffServiceTest,StaffListServiceTest test` => 57 tests, 0 failures, 0 errors, 0 skipped.

New/covered cases (each has assertions):
- empty subject "" on invite -> 422 INVALID_SUBJECT (`emptySubjectInviteRejected`)
- empty subject "" on get -> 422 INVALID_SUBJECT (`emptySubjectGetRejected`)
- empty subject "" on deactivate -> 422 INVALID_SUBJECT (`emptySubjectDeactivateRejected`)
- empty subject "" on history -> 422 INVALID_SUBJECT (`emptySubjectHistoryRejected`)
- null subject on get -> 422 INVALID_SUBJECT (`nullSubjectGetRejected`)
- null subject on deactivate -> 422 INVALID_SUBJECT (`nullSubjectDeactivateRejected`)
- null subject on history -> 422 INVALID_SUBJECT (`nullSubjectHistoryRejected`)
- max-length subject 64 chars on invite accepted (`maxLengthSubjectInviteAccepted`)
- max-length displayName 200 chars on invite accepted (`maxLengthDisplayNameInviteAccepted`)
- empty displayName "" on invite -> 422 INVALID_DISPLAY_NAME (`emptyDisplayNameInviteRejected`)
- Arabic display name accepted (`unicodeDisplayNameArabicAccepted`)
- RTL mark display name accepted (`unicodeDisplayNameRtlMarkAccepted`)
- emoji display name accepted (`unicodeDisplayNameEmojiAccepted`)
- Arabic subject rejected 422 INVALID_SUBJECT (`arabicSubjectRejected`)
- emoji subject rejected 422 INVALID_SUBJECT (`emojiSubjectRejected`)
- wrong role on deactivate -> 403 FORBIDDEN + DENIED audit + no currentStatus read (`deactivateDeniedWrongRoleAndAudits`)
- wrong role on get -> 403 FORBIDDEN + DENIED audit + no findBySubject read (`getDeniedWrongRoleAndAudits`)
- wrong role on history -> 403 FORBIDDEN + DENIED audit + no findBySubject read (`historyDeniedWrongRoleAndAudits`)

## Clinical and architecture review
Not required (test-only, no clinical workflow/data model/contract change). Security/coverage/code review verdicts recorded below.

## Review verdicts
- plan-reviewer: GO (after fixing Required gaps: removed redundant cross-tenant concealment duplicates; kept explicit invite mocks; used exact commands; documented not-applicable cases)
- test-engineer: GO (bounded confirmation of applicable cases; noted cross-tenant service-layer concealment already covered)
- code-reviewer: GO (read-only review; test-only scope, real assertions, no fake cases, no prod changes)
- coverage-auditor: GO (read-only audit; 18 tests map to existing StaffService branches, all assertions real, no skips/exclusions; no production code changed)
- devsecops: GO (synthetic data only, no secrets/PHI/logging, deny/audit assertions present, no deps/workflows changed)
- qa-reviewer: GO (independent matrix confirmed behavior matches code; N/A cases justified; no DB RLS claim; no prod/contract/migration changes)

## Findings
- Inapplicable templated cases (no fake tests): stale version is not applicable because `StaffService` has no version/precondition input; nearest real protection is deactivate on already-revoked status -> 409 CONFLICT (already covered by `StaffServiceTest#deactivateConflictsOnAlreadyRevoked`). Same idempotency key twice / at same time is not applicable because `StaffService` has no idempotency key input; nearest real protections are duplicate subject -> 409 and `DuplicateKeyException` -> 409 (covered by `StaffServiceTest#inviteRejectsExistingSubject` and `#inviteRejectsConcurrentDuplicate`); concurrent same-time duplicate is a DB/transaction concern with no service hook. Midnight/DST/facility time zones are not applicable because `StaffService` has no date/time/timezone input (repository uses DB `now()`).
- Cross-tenant identifier "looks like not found" (RLS-invisible analogue) is already covered at service layer by `StaffServiceTest#getConcealsMissingStaff`, `historyConcealsMissingStaff`, `deactivateConcealsMissingStaff`; this test class did not duplicate it. DB FORCE RL
