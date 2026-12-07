# START-70 · Staff web: keyboard-only and focus-order test for `features/patients`

PR #1901, tested branch tip d1bb43cc50344befa57a254c37a674f84d3cef44.

Task: START-70

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add keyboard-only and focus-order a11y tests for `apps/staff-web/src/features/patients` (PatientsPage, PatientOverviewPage) covering WEB-09/UX-01. Test-only change; no source files, dependencies, or generated artifacts changed.

## Affected requirements

- WEB-09
- UX-01

## Risk class

Routine (test-only a11y coverage addition; docs/WORKFLOW.md).

## Review owner

orca (swarm worker) with read-only specialist reviews: plan-reviewer, code-reviewer, coverage-auditor, devsecops.

## Data changes

none

## Authorization boundaries and audit events

none

## Migration and rollout considerations

none

## Test evidence

Tested revision: ef139f5305c65756942e61c33b74379e024341bb

Commands run (from /__w/Aurevia-Care/Aurevia-Care/apps/staff-web unless noted):

1. `npx vitest run tests/a11y/patientsKeyboard.test.tsx --reporter=verbose`
   - Result: 1 file passed, 6 tests passed.
   - Final lines: `Test Files  1 passed (1)` / `Tests  6 passed (6)` / `Duration  823ms ...`

2. `npx tsc --noEmit -p tsconfig.lint.json`
   - Result: exit 0, no output.

3. `bash apps/staff-web/check.sh` (from repo root: `cd apps/staff-web && bash check.sh`)
   - Result: pass (gen:api:check, typecheck, lint, build, bundle budget, test:coverage).
   - Typecheck final lines:
     - `> aurevia-staff-web@0.1.0 typecheck`
     - `> tsc --noEmit -p tsconfig.json`
     - (no output, exit 0)
   - Coverage/test final lines:
     - `Test Files  298 passed (298)`
     - `Tests  3314 passed (3314)`
     - `No files with missing coverage.`
     - `292 files fully covered.`
     - `Statements   : 100% ( 5828/5828 )`
     - `Branches     : 100% ( 2936/2936 )`
     - `Functions    : 100% ( 1919/1919 )`
     - `Lines        : 100% ( 5601/5601 )`

Entry point to test trace: `apps/staff-web/src/features/patients/routes.ts` pages (`/patients` -> PatientsPage, `/patients/:id` -> PatientOverviewPage) are rendered by `apps/staff-web/tests/a11y/patientsKeyboard.test.tsx` with RouterProvider/ActiveOrganizationProvider/I18nProvider/ThemeProvider and mocked transport responses.

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with Vitest v8, 100% thresholds for `src/**/*.{ts,tsx}`).

Result: 100% statements/branches/functions/lines across covered src files (292 files fully covered, no missing coverage). No src files changed; added test file is outside src coverage include.

New/changed branch map (test file is the only changed file; no production src branches changed):

| Branch/behavior in changed test | Covering test |
|---|---|
| PatientsPage tab order reaches search input, search submit, Register in DOM order with visible focus, no trap/wrap | `reaches search and register controls by Tab in DOM order with visible focus` |
| Register button activates by Enter and opens dialog | `activates Register with Enter and opens the registration dialog` |
| Register button activates by Space and opens dialog | `activates Register with Space and opens the registration dialog` |
| Search submit activates by keyboard and loads results through mocked send | `activates search submit with keyboard and loads results` |
| Register dialog controls reachable in DOM order with visible focus, no trap (scoped to dialog) | `keeps register dialog controls keyboard reachable in DOM order with no trap` |
| PatientOverviewPage chart link reachable by Tab with visible focus, no trap/wrap | `reaches the chart link by Tab with visible focus and has no keyboard trap` |

## Clinical and architecture review

none (test-only keyboard a11y coverage; no clinical workflow, data, contract, or architecture change)

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- Plan reviewer (GO after fixes): aligned PatientOverviewPage assertions to actual tabbables (chart link only), aligned route/id fixture to `patient-a1`, scoped dialog tab cycle to dialog, and documented Escape/focus-restore limitation as source behavior.
- Senior-react proposal: confirmed provider stack (Theme>I18n>ActiveOrganization>Router), reuse chartKeyboard helpers, no SessionProvider needed, RegisterPatientForm has `role="dialog"` but no Escape handler/focus restore/focus trap - assert current behavior only.
- Senior-typescript proposal: used strict typed RequestDescriptor mock, avoided `any`/`!`/casts; kept helpers typed. `toBeInTheDocument` avoided because jest-dom not configured in setup.
- Code-reviewer (GO, Optional): `expectFocusVisible` is jsdom-limited (inline outline suppression only); `pressTab` simulates tab sequence, not browser focus-trap behavior - same accepted limitation as chartKeyboard.
- Coverage-auditor (GO, Optional): `expectFocusVisible` checks active element and inline outline suppression; jsdom cannot prove stylesheet `:focus-visible` ring. Acceptable for this jsdom test; browser/e2e can supplement if computed-style proof is required.
- RegisterPatientForm (`apps/staff-web/src/features/patients/RegisterPatientForm.tsx`) has no Escape key handler and no focus-restore/focus-move behavior. Task step 3 requires listing a failed/unimplemented requested check under "Why this is not finished" when not editing source; see that section.

## Lessons for workers

- For staff-web a11y keyboard tests, copy the chartKeyboard helper pattern (`tabbables`, `pressTab`, `expectFocusVisible`, `activateByKeyboard`) and keep assertions scoped to actual DOM behavior; jsdom has no native Tab traversal or `:focus-visible` styling.
- Before asserting overview tab targets, verify which elements are actually tabbable (identity `<p>` text is not focusable; chart link is).

## Why this is not finished

- PatientsPage register dialog (`apps/staff-web/src/features/patients/RegisterPatientForm.tsx`): task step 2 requests "Escape closes a dialog and returns focus to the control that opened it". Current source has no Escape handler and no focus restore/move management (confirmed by inspection; no keydown/focus logic in RegisterPatientForm or PatientsPage). Task step 3 prohibits editing source files; this check is omitted from the test and recorded here as required. This is a source limitation outside START-70 scope, not missing keyboard/focus-order test coverage. Next step: if required, create/fix in a scoped task that owns RegisterPatientForm behavior, then add the Escape/focus-return assertion.
