# START-71 · Staff web: keyboard-only and focus-order test for `features/scheduling`

PR #1903, tested branch tip 9d4800115b560ac3e28e8bb9c37d2000046fc444.

Task: START-71

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add keyboard-only and focus-order accessibility test for staff-web scheduling feature (`apps/staff-web/tests/a11y/schedulingKeyboard.test.tsx`) covering WEB-09, UX-01. Test-only change; no source files modified.

Skill loading evidence (task start):
- `aurevia-delivery`: delivery loop applies to every story.
- `aurevia-senior-react`: task touches `apps/staff-web` React/TSX test patterns and a11y behavior.
- `aurevia-senior-typescript`: task touches strict TypeScript test code in staff-web.
- `aurevia-context-optimizer`: used to identify smallest relevant files/spec sections.
- `aurevia-test-engineer`: task is test design/coverage for keyboard/focus behavior.
- `aurevia-plan-reviewer`: required pre-code plan review.
- `aurevia-code-reviewer`: required post-code review.
- `aurevia-coverage-auditor`: required post-code coverage review.
- `aurevia-devsecops`: required post-code security review (test-only, no security surface expected).
- no additional skill matched.

## Affected requirements

- WEB-09
- UX-01

## Risk class

Routine (test-only addition in existing staff-web a11y test pattern; no production code, API, migration, or security boundary change).

## Review owner

orca (swarm worker)

## Data changes

none

## Authorization boundaries and audit events

none

## Migration and rollout considerations

none

## Test evidence

Tested revision: ef139f5305c65756942e61c33b74379e024341bb

Targeted test:
- `cd apps/staff-web && npx vitest run tests/a11y/schedulingKeyboard.test.tsx`
  - Final lines: `Test Files  1 passed (1)` / `Tests  3 passed (3)` / `Duration  772ms`

Full gate (latest rerun after review fixes):
- `bash apps/staff-web/check.sh` (exit 0)
  - Final lines: `Test Files  298 passed (298)` / `Tests  3311 passed (3311)`
  - `No files with missing coverage.`
  - `292 files fully covered.`
  - `Statements   : 100% ( 5828/5828 )`
  - `Branches     : 100% ( 2936/2936 )`
  - `Functions    : 100% ( 1919/1919 )`
  - `Lines        : 100% ( 5601/5601 )`


## Coverage

Command/result (apps/staff-web):
- `bash apps/staff-web/check.sh` (exit 0)
- `No files with missing coverage.` / `292 files fully covered.`
- `Statements 100% (5828/5828), Branches 100% (2936/2936), Functions 100% (1919/1919), Lines 100% (5601/5601)`

Test-only change: no production source branch added. New test assertions/branches covered by the test itself:
- Tab traversal reaches all rendered tabbables in DOM order, asserts active element + visible focus each step, and wrap has no trap: `reaches every scheduling control by Tab in DOM order with visible focus and no trap (WEB-09, UX-01)` in `apps/staff-web/tests/a11y/schedulingKeyboard.test.tsx`
- Enter activates "New booking" and focus moves to booking facility field; no API coupling (`sendMock` called once): `activates the New booking button with Enter and moves focus to the booking form`
- Space activates "New booking" and focus moves to booking facility field; no API coupling (`sendMock` called once): `activates the New booking button with Space and moves focus to the booking form`


## Clinical and architecture review

N/A (test-only accessibility coverage; no clinical data flow change).

## Review verdicts

- plan-reviewer: GO (after revised plan)
- senior-react: PENDING (proposal)
- senior-typescript: PENDING (proposal)
- test-engineer: PENDING (proposal)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings

### plan-reviewer (NO-GO, pre-code)
- Required: jsdom breakpoint/focusable set unspecified. `useBreakpoint()` defaults to `expanded` when `matchMedia` unavailable, so compact worklist scroll region (`tabIndex=0`) will not render in default jsdom. Plan must state assumption/deterministic mode; compact scroll region out of scope unless explicitly tested.
- Required: keyboard activation case underspecified/vacuous. Must name specific control and observable effect. Suggested: "New booking" focuses `#booking-facility` (sync, no API), or Day/Week/filter with observable pressed/refetch. Async command needs mocked responses and awaited assertion.
- Required: fixture/render setup underspecified. Must specify synthetic `AppointmentPageResponse`/`AppointmentViewResponse` shape (like `apps/staff-web/src/features/scheduling/SchedulingPage.test.tsx`), include at least one booked row so CheckInPanel renders, state `nextCursor`, `initialLocale='en'`, no RouterProvider for SchedulingPage, await loaded worklist before collecting tabbables.
- Required: referenced pattern file path inaccurate (`SchedulingPage.test.tsx` is under `src/features/scheduling/`, different relative depth than `tests/a11y/`).
- Optional: document `activateByKeyboard` jsdom click fallback semantics.
- Optional: note/comment absence of Escape/dialog in scheduling.

### senior-typescript (proposal)
- Copy chart a11y keyboard helpers verbatim (`tabbables`, `pressTab`, `expectFocusVisible`, `activateByKeyboard`).
- Use strict/verbatim type imports; `vi.mocked(send)`; typed mock impl optional.
- No RouterProvider for `SchedulingPage`; wrap with ThemeProvider > I18nProvider > ActiveOrganizationProvider. Fixed `anchorCivilDate`.
- Keep fixtures exact-typed (`null` not `undefined` for nullable fields); synthetic only.
- Handle `noUncheckedIndexedAccess` safely; no `!`, no `any`, no disables.

### senior-react (proposal)
- Model on `apps/staff-web/tests/a11y/chartKeyboard.test.tsx`; use `SchedulingPage.test.tsx` render/wrapper pattern (no RouterProvider).
- Wait for loaded landmark (`table` named `schedulingText('en','appointments')`) before collecting tabbables.
- Use deterministic anchor `anchorCivilDate="2026-03-09"` and simple `sendMock` page response.
- Safe activation target: "New booking" button moves focus to `booking-facility` (no API). Avoid command-triggering controls.

### test-engineer (proposal)
- 3 cases: Tab order/visible focus/no trap; Enter activates New booking; Space activates New booking.
- No dialog/Escape in scheduling src - omission documented in test comment.
- Deterministic: pinned anchor, fixed mock, no matchMedia stub, await landmark. Assert behavior over actual tabbables, not count.


## Lessons for workers

- For staff-web a11y keyboard tests, copy `tabbables`/`pressTab`/`expectFocusVisible`/`activateByKeyboard` from `tests/a11y/chartKeyboard.test.tsx` and keep assertions behavioral (no exact tabbable count/order snapshot) because breakpoint/layout can change rendered focusables.
- `SchedulingPage` has no RouterProvider dependency in tests; use ThemeProvider + I18nProvider + ActiveOrganizationProvider and wait for a loaded landmark (e.g. appointments table) before collecting tabbables.
- "New booking" is a stable non-API keyboard activation target in scheduling: it moves focus to `booking-facility`.


## Why this is not finished

None. Required reviewers returned GO and `bash apps/staff-web/check.sh` passed (exit 0, 100% coverage).
