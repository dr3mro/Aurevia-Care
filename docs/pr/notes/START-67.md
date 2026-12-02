# START-67 Staff web: keyboard-only and focus-order test for `features/admin`

## Summary
- Added `apps/staff-web/tests/a11y/adminKeyboard.test.tsx` covering keyboard-only/focus-order checks for the routed admin pages (Facilities, Staff, Config, Audit) with synthetic fixtures and existing mocks/providers.
- No source files and no dependencies changed. Scope is test-only under `apps/staff-web/tests/a11y/adminKeyboard.test.tsx`.
- Verified on this branch (segment 2 resume): existing test passes; staff-web typecheck/lint/build/bundle gate passed in check.sh runs; full staff-web coverage run passed at 100%.

## Affected requirements
- WEB-09: resilient-screen keyboard-operable controls on admin pages as rendered today.
- UX-01: WCAG 2.2 AA keyboard/focus-order evidence for staff web admin workflows.

## Risk class
- Routine (test-only accessibility evidence; no production behavior change).

## Review owner
- orca (swarm worker)

## Data changes
- none

## Authorization boundaries and audit events
- none (test-only; synthetic organization `alphaOrganizationId` fixtures only).

## Migration and rollout considerations
- none

## Test evidence
Tested revision: ee5429bcc5d1244b71da071e7030ed7951fe133a

Commands run (all in this workspace, synthetic data only):

1. `git merge --no-edit origin/main`
   - Final line: `Already up to date.`

2. `cd apps/staff-web && npx vitest run tests/a11y/adminKeyboard.test.tsx`
   - Final lines:
     - `Test Files  1 passed (1)`
     - `     Tests  5 passed (5)`

3. `bash apps/staff-web/check.sh` (attempted 3 times; hit environment coverage lock before coverage step completed)
   - Passed steps observed in output before lock: `npm run gen:api:check`, `npm run typecheck`, `npm run lint`, `npm run build`, `node scripts/check-bundle-size.mjs`.
   - Typecheck final lines:
     - `> aurevia-staff-web@0.1.0 typecheck`
     - `> tsc --noEmit -p tsconfig.json`
     - `(next step: lint)` 
   - Failure (environment, not code): `Error: The coverage report directory "/__w/Aurevia-Care/Aurevia-Care/apps/staff-web/coverage" is already in use by another Vitest process (pid 5709)...` Repeated on reruns after removing `apps/staff-web/coverage`; `ps` unavailable in sandbox and no `.vitest-lock` file found.

4. `cd apps/staff-web && rm -rf coverage coverage-start67 && npx vitest run --coverage --exclude 'e2e/**' --coverage.reportsDirectory=coverage-start67`
   - Final lines:
     - `Test Files  297 passed (297)`
     - `     Tests  3306 passed (3306)`
     - `No files with missing coverage.`
     - `292 files fully covered.`
     - `11 empty files skipped.`
     - `Statements   : 100% ( 5828/5828 )`
     - `Branches     : 100% ( 2936/2936 )`
     - `Functions    : 100% ( 1919/1919 )`
     - `Lines        : 100% ( 5601/5601 )`

## Coverage
- Command: `cd apps/staff-web && npx vitest run --coverage --exclude 'e2e/**' --coverage.reportsDirectory=coverage-start67`
- Result: 100% statements/branches/functions/lines (5828/5828, 2936/2936, 1919/1919, 5601/5601). No files with missing coverage.
- Changed production source files: none (scope is `apps/staff-web/tests/a11y/adminKeyboard.test.tsx` only). No new production branch was added.
- Test file branch mapping (test code branches/assertions): `isTabbable` guards (HTMLElement, aria-hidden, disabled, tabIndex<0, tag/input/a/role-region/default) exercised by tabbable DOM in rendered admin pages; `tab` wrap/shift branches exercised by forward traversal and dialog tab checks; `facilityErrorLinks`/render helpers exercised by page renders. No uncovered production branch introduced.

## Clinical and architecture review
- none (test-only, no clinical workflow/source behavior change)

## Review verdicts
- plan-reviewer: PENDING
- code-reviewer: PENDING
- coverage-auditor: GO
- devsecops: GO

## Findings
- StaffPage and ConfigPage dialogs receive initial focus on a safe control (Cancel) but do not implement Escape-close/focus-restore as rendered today. The task requires asserting Escape closes dialog and returns focus to opener only when pages do it today; these checks were omitted and recorded below.
- jsdom does not synthesize native button Enter/Space-to-click activation. Per-control keyboard activation evidence:
  - FacilitiesPage `Create facility`: Tab/focus proven; activation proven via keyboard-equivalent form submit (Enter submits forms in browsers; jsdom does not synthesize button click from Enter/Space). `fireEvent.submit(form)` used.
  - StaffPage `History`: Tab/focus and Enter/Space key events fired; activation effect NOT proven in jsdom (no click synthesis). Panel opened via click as setup for dialog/panel focus checks; documented as environment-limited.
  - StaffPage `Deactivate`/dialog controls: Tab/focus proven; dialog opened via click as setup. Escape close/focus restore not implemented in source (omitted per task rule 3).
  - ConfigPage lookup/propose/catalog buttons: Tab/focus proven; lookup uses form submit. Enter/Space native click synthesis not proven in jsdom.
  - ConfigPage approval dialog: Tab/focus proven; opened via click setup. Escape close/focus restore not implemented in source (omitted per task rule 3).
  - AuditPage `Apply filters`/`Clear filters`/`Load more`: Tab/focus proven; keyboard events fired on Clear; activation effect verified via click setup because jsdom lacks Enter/Space synthesis. Documented as environment-limited.
- `bash apps/staff-web/check.sh` hit a stale Vitest coverage lock (pid 5709) in this sandbox after passing typecheck/lint/build/bundle. Separate coverage run passed 100%; environment contention should be rechecked by integrator/CI.

## Lessons for workers
- When `apps/staff-web/check.sh` fails at coverage with a stale `.vitest-lock` pid in a shared sandbox, capture typecheck/lint/build/bundle evidence from the check.sh log and rerun `vitest --coverage --coverage.reportsDirectory=<fresh>` to confirm coverage; record the environment detail honestly rather than changing gates.

## Why this is not finished
- Plan-reviewer returned NO-GO; Required items addressed in notes (explicit omissions/per-control activation limits, docs/pr/notes/START-67.md added, canonical gate/env lock documented with separate 100% coverage evidence). Awaiting re-review verdict.
- Code-reviewer returned NO-GO; Required in-scope fixes applied in test (renamed focus helper to `assertFocusedAndFocusable`, removed click-fallback masking keyboard activation, made activation claims honest, full trap traversal in StaffPage). Awaiting re-review verdict.
- Out-of-scope/unasserted by task rule (page behavior missing today, no source changes allowed):
  - `StaffPage` deactivate dialog: Escape closes dialog and returns focus to opener - not implemented today; check omitted.
  - `ConfigPage` approval dialog: Escape closes dialog and returns focus to opener - not implemented today; check omitted.
