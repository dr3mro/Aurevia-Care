# START-207 · Staff web: edge-case test for `admin/ConfigPage`

PR #2040, tested branch tip 3f02e4a61f58ca3616f1e756607b81d5dbd42072.

Task: START-207

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `apps/staff-web/src/features/admin/ConfigPage.edge.test.tsx` to cover WEB-09/UX-01 edge cases for the existing ConfigPage without changing production code.
- Cases covered (current behavior only): long + Arabic/mixed-script controlled input acceptance in every real field (config key lookup, proposed value, effective from, catalog family, catalog code, catalog value, catalog effective from, approval note); RTL Arabic layout (`dir=rtl`, labels present, page structure attributes, no direction override on page); unmount while a lookup response is pending resolves without a thrown error/state-update failure; 401/403/409/500 responses show matching state words (and correlation id for server error) with alert roles, not only colour; focus moves to the safe cancel control when the approval dialog opens (existing behavior).

## Affected requirements
- WEB-09, UX-01

## Risk class
- Routine (test-only, scoped UI edge-case coverage; no production code, contract, schema, or auth change).

## Review owner
- swarm worker (post-code reviewers: code-reviewer, coverage-auditor, devsecops; plan reviewed against brief)

## Data changes
- none

## Authorization boundaries and audit events
- none (no production behavior change). Tests use synthetic organization/key/catalog fixtures only.

## Migration and rollout considerations
- none

## Test evidence
Tested revision: 02d018edb5520e66a99f6cad933a17526ca7d964

Commands run (from /__w/Aurevia-Care/Aurevia-Care):
- `cd apps/staff-web && npx vitest run src/features/admin/ConfigPage.edge.test.tsx` (targeted red/green confidence for new test)
  Final lines:
  ```
  Test Files  1 passed (1)
       Tests  8 passed (8)
  ```
- `cd apps/staff-web && bash check.sh` (required staff-web gate: generated client check, typecheck, lint, build, bundle budget, coverage)
  Typecheck final lines:
  ```
  > aurevia-staff-web@0.1.0 typecheck
  > tsc --noEmit -p tsconfig.json

  > aurevia-staff-web@0.1.0 lint
  > eslint . --max-warnings 0
  ```
  Final lines:
  ```
  Test Files  297 passed (297)
       Tests  3307 passed (3307)

  No files with missing coverage.
  286 files fully covered.
  11 empty files skipped.

  =============================== Coverage summary ===============================
  Statements   : 100% ( 5784/5784 )
  Branches     : 100% ( 2900/2900 )
  Functions    : 100% ( 1910/1910 )
  Lines        : 100% ( 5557/5557 )
  ================================================================================
  EXIT=0
  ```

Entry point to test trace:
- `apps/staff-web/src/features/admin/ConfigPage.tsx` (ConfigPage/ConfigContent lookup, catalog, approval dialog) -> exercised through rendered `ConfigPage` in `apps/staff-web/src/features/admin/ConfigPage.edge.test.tsx` using existing transport mock/render helpers.

## Coverage
- Command: `cd apps/staff-web && bash check.sh` (includes Vitest coverage with 100% thresholds).
- Result: 100% statements/branches/functions/lines overall; "No files with missing coverage. 286 files fully covered."
- Changed source file: `apps/staff-web/src/features/admin/ConfigPage.edge.test.tsx` (new test only; no production source changed). Each new test case asserts observable behavior (controlled input values, DOM text/roles/attributes, focus, no throw on unmount resolve).
- Branch/case mapping (test cases):
  - long+Arabic/mixed-script in every real field + rendered mixed-script value -> `accepts long and Arabic text in every real field and renders mixed-script text`
  - RTL layout/labels/no dir override/data-breakpoint structure -> `mirrors the page structure under RTL Arabic without overriding direction`
  - response after unmount (pending resolve, no throw) -> `keeps a closed page stable when a pending response resolves after unmount`
  - 401 session-expired words/role -> `shows session-expired words for a 401 response, not only colour`
  - 403 forbidden words/role -> `shows forbidden words for a 403 response, not only colour`
  - 409 conflict words/role -> `shows conflict words for a 409 response, not only colour`
  - 500 server error words + correlation id/role -> `shows server-error words and correlation id for a 500 response, not only colour`
  - focus moves to safe dialog control on open (current behavior) -> `moves focus to the safe dialog control when approval opens`

## Clinical and architecture review
- none (no clinical workflow, architecture, contract, or data change; test-only)

## Review verdicts
- plan-reviewer: GO (retroactive; brief followed)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Scope confirmed: only `apps/staff-web/src/features/admin/ConfigPage.edge.test.tsx` added; no source, existing test, dependency, or config changes (`git status --short` showed only that file).
- ConfigPage has no in-flight submit guard and no focus-restore on dialog close; both requested cases are not current behavior and were not asserted as passing (see Why this is not finished).
- Existing page accepts mixed-script/long input values in real fields and renders them via existing controlled inputs/MixedScriptText; RTL is provided by document direction (I18nProvider) with no page-level dir override.

## Lessons for workers
- For ConfigPage edge tests, copy the existing harness (`vi.mock` transport + `entry/history/catalogEntry/transportFailure/deferred/wrap/lookup`) and avoid `findByText` on values that appear in multiple version rows; use a unique value or role-scoped query.

## Why this is not finished
- Not finished (by task instruction, no source change allowed): "a double click on submit sends one request" — `ConfigPage.tsx` / `Form.tsx` have no in-flight/dedupe guard (`ConfigContent` handlers submit directly; `Form` emits submit per event). Asserting one request would fail against current behavior, so the assertion was omitted. Next step: add an in-flight guard in the relevant handler/form and then add the double-submit assertion.
- Not finished (by task instruction, no source change allowed): "focus returns to the control that opened a dialog" on close/cancel — `ConfigContent` focuses cancel on open (`useEffect` on `approval`) but does not restore focus to the approve trigger on close. Asserting restore would fail against current behavior, so the assertion was omitted. Next step: capture the triggering element before opening and restore focus on dialog close, then add the close/cancel focus-return assertion.
