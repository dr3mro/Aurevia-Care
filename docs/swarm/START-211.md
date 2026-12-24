# START-211 · Staff web: edge-case test for `chart/ChartPage`

PR #2046, tested branch tip 872d8e8c8338023753bd8c0c2eefe6191b237b47.

Task: START-211

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-211 · Staff web: edge-case test for `chart/ChartPage`

## Summary

- Added edge-case tests for `apps/staff-web/src/features/chart/ChartPage.tsx` in a new test-only file `apps/staff-web/src/features/chart/ChartPage.edge.test.tsx`.
- Covered WEB-09 resilient states (session-expired/401-kind, forbidden/403, conflict/409, server/500-kind) with word-based assertions and correlation id where rendered.
- Covered UX-01 long Arabic/mixed-script values and Arabic RTL rendering.
- Covered duplicate Load more action guard (button disabled while loading, single next-page request) and unmount-during-pending response (no state-update warning / no state update after abort).

## Requirements

- WEB-09: Resilient screens (error/conflict/session-expired/forbidden states shown with words; conflict keeps work/copy options visible; correlation id shown).
- UX-01: English and Arabic, RTL direction, mixed-script clinical text, long text wraps without breaking layout.

## Acceptance mapping

- Long Arabic/mixed-script values in fields -> `renders long Arabic and mixed-script patient name and chart entry text` (long Arabic patient displayName + mixed-script entry originalText rendered; patient id rendered).
- Right-to-left layout of the page -> `renders Arabic locale with right-to-left document direction and chart labels` (`document.documentElement.dir === 'rtl'`, `lang === 'ar'`, Arabic chart heading/table present).
- Double click on submit sends one request -> mapped to real control: Load more button (ChartPage has no form submit). `double-clicking Load more while loading issues only one next-page request` asserts button disabled while loading and only one request contains `cursor=cursor-2` before/after deferred resolution.
- Response arrives after page closed (no warning, no state update) -> `ignores a chart response that resolves after unmount without state-update warnings` (pending patient+chart deferreds resolved after unmount; console error/warn spy asserts no unmounted/act/state-update warning).
- 401/403/409/500 responses show matching state with words and not only colour -> four explicit tests assert `stateViewText` headings/details/actions and correlation id where component renders it.
- Focus returns to control that opened a dialog -> not applicable (no dialog exists in ChartPage; see `## Why this is not finished`).

## Scope

- `apps/staff-web/src/features/chart/ChartPage.edge.test.tsx` (new test file only)

No production source, existing test, dependency, workflow, script, or tracker file changed.

## Test evidence

Tested revision: ff154630896547aaf5637bebda8ad717ba1fefdb

Commands run:

```sh
cd apps/staff-web && npx vitest run src/features/chart/ChartPage.edge.test.tsx --reporter=verbose
```

Final lines:

```text
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > renders long Arabic and mixed-script patient name and chart entry text 94ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > renders Arabic locale with right-to-left document direction and chart labels 65ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > double-clicking Load more while loading issues only one next-page request 64ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > ignores a chart response that resolves after unmount without state-update warnings 10ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > shows the session-expired state with words for a 401-kind response 16ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > shows the forbidden state with words for a 403 response 13ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > shows the conflict state with words for a 409 response 29ms
 ✓ src/features/chart/ChartPage.edge.test.tsx > ChartPage edge cases (WEB-09 / UX-01) > shows the server error state with words and correlation id for a 500-kind response 13ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
```

```sh
cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh
```

Final lines:

```text
 Test Files  299 passed (299)
      Tests  3322 passed (3322)
   Start at  13:48:27
   Duration  183.51s (environment 40%, tests 38%, setup 16%, worker 3%, import 2%, transform 1%)

=============================== Coverage summary ===============================
Statements   : 100% ( 5784/5784 )
Branches     : 100% ( 2900/2900 )
Functions    : 100% ( 1910/1910 )
Lines        : 100% ( 5557/5557 )
================================================================================
EXIT:0
```

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `vitest --coverage` with 100% thresholds).
Result: 100% statements/branches/functions/lines (5784/5784, 2900/2900, 1910/1910, 5557/5557). No files with missing coverage. 286 files fully covered.

No production source files changed; this task adds test coverage only. New test cases and the behavior they exercise:

- Long Arabic/mixed-script patient name + entry text render (UX-01) -> `renders long Arabic and mixed-script patient name and chart entry text` (asserts rendered name/text/id).
- Arabic RTL document direction + localized chart labels (UX-01) -> `renders Arabic locale with right-to-left document direction and chart labels` (asserts `dir`, `lang`, heading, table label).
- Load more double-click guard while loading (WEB-09 duplicate-action resilience) -> `double-clicking Load more while loading issues only one next-page request` (asserts disabled state and exactly one `cursor=cursor-2` request before and after resolve).
- Deferred response after unmount ignored (WEB-09 no stale state update) -> `ignores a chart response that resolves after unmount without state-update warnings` (asserts no console unmounted/act/state-update warning).
- Session-expired 401-kind state words -> `shows the session-expired state with words for a 401-kind response` (heading/detail/sign-in action).
- Forbidden 403 state words -> `shows the forbidden state with words for a 403 response` (heading/detail).
- Conflict 409 state words + recovery actions -> `shows the conflict state with words for a 409 response` (heading/detail/compare/reload/copy actions).
- Server 500-kind error state words + correlation id -> `shows the server error state with words and correlation id for a 500-kind response` (heading/detail/correlation id).

## Review verdicts

- plan-reviewer: NO-GO (initial) -> Required gaps fixed (deterministic deferred Load-more sequence with explicit cursor-call count; console spy asserts no unmounted/act/state-update warning; error cases use `mockRejectedValue` for both parallel requests because ChartPage loads patient+chart in parallel). Final plan accepted after fixes.
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings

- ChartPage has no form submit and no dialog/modal. Task "double click on submit sends one request" mapped to the real Load more control (button disabled during loading prevents duplicate request). "Focus returns to the control that opened a dialog" is not applicable because no ChartPage control opens a dialog.
- Plan-reviewer Required fixes applied before final check: deterministic deferred Load-more sequence with explicit cursor-call count; console error/warn spy for unmount no-warning assertion; `mockRejectedValue` (not Once) for 401/403/409/500 because ChartPage issues parallel patient+chart requests.

## Lessons for workers

- When a task template mentions "submit/dialog" generically, confirm the actual page controls before writing tests; map to the real control or record N/A with evidence.
- For ChartPage error-state tests, reject both parallel requests (`mockRejectedValue`) because the page loads patient and ch
