# START-68 · Staff web: keyboard-only and focus-order test for `features/chart`

PR #1891, tested branch tip ab564daf34b261a95393c706c14f5fc2049fdbd8.

Task: START-68

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added keyboard-only and focus-order accessibility test coverage for the staff-web chart feature pages (`ChartPage`, `NotePage`) in `apps/staff-web/tests/a11y/chartKeyboard.test.tsx`. The test renders each route page with synthetic data and verifies Tab reachability/order, visible focus indicator presence (non-suppressed outline on focused active element), Enter/Space button activation through keyboard-event helpers, and no keyboard trap by cycling tab sequence. NotePage sign-confirmation dialog focus entry and in-dialog keyboard reachability are covered. No production source files were changed.

## Affected requirements

- WEB-09
- UX-01

## Risk class

Routine (test-only addition in scoped test path).

## Review owner

swarm worker (START-68)

## Data changes

none

## Authorization boundaries and audit events

none

## Migration and rollout considerations

none

## Test evidence

Tested revision: 86816972c855d0876b2dbaf01608f70c8e7a1851

- `git merge --no-edit origin/main`
  - Final lines: `Already up to date.`

- `cd apps/staff-web && npx vitest run tests/a11y/chartKeyboard.test.tsx --reporter=verbose`
  - Final lines:
    - `Test Files  1 passed (1)`
    - `Tests  7 passed (7)`
    - `Duration  1.32s (tests 39%, environment 34%, transform 12%, setup 11%, import 4%, worker 1%)`

- `bash apps/staff-web/check.sh` (exit 0)
  - Final lines:
    - `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json`
    - `> aurevia-staff-web@0.1.0 lint` / `> eslint . --max-warnings 0`
    - `> aurevia-staff-web@0.1.0 build` / `> tsc --noEmit -p tsconfig.json && vite build`
    - `Test Files  297 passed (297)`
    - `Tests  3308 passed (3308)`
    - `Statements   : 100% ( 5828/5828 )`
    - `Branches     : 100% ( 2936/2936 )`
    - `Functions    : 100% ( 1919/1919 )`
    - `Lines        : 100% ( 5601/5601 )`
    - `No files with missing coverage.`
  - Note: jsdom "Not implemented: navigation" warnings appeared in test output (known jsdom noise); check exited 0.

## Coverage

- `bash apps/staff-web/check.sh` (exit 0) — includes `npm run test:coverage`.
  - Final lines: `Statements 100% (5828/5828), Branches 100% (2936/2936), Functions 100% (1919/1919), Lines 100% (5601/5601)`, `No files with missing coverage.`
- Touched files: `apps/staff-web/tests/a11y/chartKeyboard.test.tsx` (new test-only file). No production source files changed; staff-web coverage gate covers `src/**/*.{ts,tsx}` per `apps/staff-web/vite.config.ts`, so this test file is outside production coverage thresholds but all src files remain 100%.
- New/changed branches in touched test file:
  - `tabbables` selector/filter path (visible focusable controls): exercised by ChartPage and NotePage tab-order tests collecting and traversing controls.
  - `tabbables` `aria-hidden`/inline hidden-style filter branches: defensive, not exercised by current synthetic chart pages (no aria-hidden/inline-hidden tabbables rendered). Not in src coverage scope.
  - `pressTab` forward tab wrap and next-index selection: exercised by ChartPage and NotePage tab-cycle tests.
  - `pressTab` Shift+Tab branch and empty-list return: defensive helper branches, not exercised; not in src coverage scope.
  - `expectFocusVisible` outline suppression assertions: exercised on every focused control in ChartPage/NotePage tab and dialog tests.
  - `activateByKeyboard` Enter/Space key dispatch + button click fallback: exercised by ChartPage Load more Enter/Space tests and NotePage amend/sign/cancel keyboard activation tests.

## Clinical and architecture review

none (test-only, no clinical workflow/data model change)

## Review verdicts

- plan-reviewer: GO (re-review after mitigations; initial plan NO-GO on reference paths/jsdom keyboard/focus-visible/Escape handling/command scope was addressed in implementation and documented)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings

- **NotePage ConfirmationDialog keyboard behavior (WEB-09/UX-01 gap in existing page):** `apps/staff-web/src/features/chart/NotePage.tsx` `ConfirmationDialog` has `role="dialog"` and focuses the Cancel button on mount, but it does not handle `Escape` to close and does not restore focus to the control that opened it on close. Per task instruction, Escape-close/focus-restore was not asserted; see "Why this is not finished".
- **jsdom keyboard limitations:** jsdom does not apply stylesheet `:focus-visible` or synthesize native button activation from Enter/Space. The test uses explicit helpers: focus-visible is asserted as active element without inline outline suppression; button activation dispatches keydown/keyup and falls back to `click` to mirror browser button activation semantics. This is documented in test comments.
- **Tab simulation limitation:** `pressTab` moves focus in DOM order because jsdom does not move focus on Tab. This verifies reachable tabbable sequence but cannot detect a component that traps Tab via custom keydown handler. No such handler was observed in scoped chart pages.
- **ChartScreen not treated as routed page:** `ChartScreen.tsx` exists in chart feature but is not registered in `features/chart/routes.ts`; task says "each page of the chart feature" so ChartPage and NotePage were covered.

## Lessons for workers

- For staff-web a11y keyboard tests in jsdom, do not assume Tab/Enter/Space browser defaults work; write small explicit helpers and document their limits. Also check dialog components for actual Escape/focus-restore behavior before asserting it.
- Run `bash apps/staff-web/check.sh` early after adding a test file; strict lint (`@typescript-eslint/no-unnecessary-type-assertion`) catches RTL/HTMLElement assertions that are easy to miss in targeted vitest runs.

## Why this is not finished

- **NotePage dialog Escape/focus restore not supported by current page (omitted per task):** The task requires checking "Escape closes a dialog and returns focus to the control that opened it". ChartPage has no dialog. NotePage's sign/entered-in-error confirmation uses `ConfirmationDialog` (`apps/staff-web/src/features/chart/NotePage.tsx`) which does not handle `Escape` keydown and does not restore focus to the opener on close. I did not change source files (out of scope / task forbids). The omitted failing check is: **NotePage ConfirmationDialog — Escape does not close dialog and focus is not restored to the control that opened it.** A follow-up task should add Escape handling and focus restoration to `ConfirmationDialog`, then extend this a11y test to assert it.
