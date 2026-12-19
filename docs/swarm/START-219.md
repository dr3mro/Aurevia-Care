# START-219 · Staff web: edge-case test for `scheduling/AppointmentWorklist`

PR #2050, tested branch tip 31966fb15c49fc5ff80e6b552a982b70383f40c8.

Task: START-219

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added a scope-only edge-case test for `AppointmentWorklist` (WEB-09, UX-01) covering long/Arabic mixed content rendering, RTL/Arabic labels, and actual double-click callback behavior. No production code changed.

## Affected requirements
- WEB-09 (reception worklist keeps clinical columns/actions readable across breakpoints)
- UX-01 (English/Arabic, RTL/LTR, mixed-script and long-content display)

## Risk class
Routine (test-only, no production behavior change).

## Review owner
- plan-reviewer (pre-code plan review)
- code-reviewer
- coverage-auditor
- devsecops

## Data changes
none

## Authorization boundaries and audit events
none (no route/auth/audit change; synthetic UI test only)

## Migration and rollout considerations
none

## Test evidence
Tested revision: ef1100b9000761213a1361e77f6b907218bf6fb8

Commands run (from /__w/Aurevia-Care/Aurevia-Care):
- `bash apps/staff-web/check.sh` (includes gen:api:check, typecheck `tsc --noEmit -p tsconfig.json`, lint `eslint . --max-warnings 0`, build/bundle budget, Vitest with coverage)
  - Final lines:
    - `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json` (exited 0)
    - `> aurevia-staff-web@0.1.0 lint` / `> eslint . --max-warnings 0` (exited 0)
    - `Test Files  303 passed (303)`
    - `     Tests  3343 passed (3343)`
    - `No files with missing coverage.`
    - `286 files fully covered.`
    - `=============================== Coverage summary ===============================`
    - `Statements   : 100% ( 5784/5784 )`
    - `Branches     : 100% ( 2900/2900 )`
    - `Functions    : 100% ( 1910/1910 )`
    - `Lines        : 100% ( 5557/5557 )`
    - `EXIT=0`

Entry point to test trace (test-only change):
- `AppointmentWorklist` (`apps/staff-web/src/features/scheduling/AppointmentWorklist.tsx`, presentational worklist row/cell rendering, action dispatch) -> exercised by `apps/staff-web/src/features/scheduling/AppointmentWorklist.edge.test.tsx` via `render`/`@testing-library/react` with `ThemeProvider` + `I18nProvider`.

## Coverage
Command: `bash apps/staff-web/check.sh` (Vitest v8 coverage, staff-web gate). Result: 100% statements/branches/functions/lines; no files with missing coverage (286 files fully covered).

New/changed production branches: none (test-only; no production source changed).
New test branches/assertions in `apps/staff-web/src/features/scheduling/AppointmentWorklist.edge.test.tsx`:
- Long/mixed Arabic-Latin rendering path (unknown-id identity fallback row) -> `renders very long and Arabic mixed text in worklist fields without dropping content` asserts rowheader latin name, visitType, assignee, fallback clinician (`resourceId`), fallback room (`facilityCode`), fallback MRN (`synthetic-edge-apt-1`), and wrapping styles (`whiteSpace: normal`, `overflowWrap: anywhere`) on every `td`/`th` cell.
- RTL/Arabic locale rendering -> `renders the worklist in RTL with Arabic labels for Arabic locale` asserts `document.documentElement.dir === 'rtl'`, Arabic table/column/button labels via `schedulingText('ar', ...)`, and local-script patient name.
- Action callback invocation behavior (no debounce/dedupe) -> `invokes the action callback on each click with no dedupe (two clicks => two calls)` clicks check-in twice and asserts `onCheckIn` called twice with the appointment id.

## Clinical and architecture review
none (no clinical workflow/data-contract/architecture change; presentational test only)

## Review verdicts
- plan-reviewer: GO (final; initial Required gaps addressed: MRN fallback, row/role location, th+td wrapping, inapplicable cases/mismatch documented)
- code-reviewer: GO (final; Required finding addressed: START-219 notes file exists at .agents/notes/START-219-20261218-190312.md with mismatch and inapplicable cases recorded; optional test-name ambiguity fixed)
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO (test-only; targeted `AppointmentWorklist.edge.test.tsx` 3/3 pass confirmed; assertions cover long/mixed Arabic-Latin rendering, RTL/Arabic labels, wrapping styles, and per-click callback dispatch (2 clicks => 2 calls) matching actual component behavior; inapplicable story cases with no matching component behavior documented as N/A, not fabricated; no production/source/config change, synthetic data only)

## Findings
- Plan-reviewer (initial NO-GO, addressed): added explicit MRN fallback assertion (`synthetic-edge-apt-1`), asserted row by role (`rowheader`/closest `tr`), and kept wrapping assertions on all `td`/`th` cells including rowheader. Inapplicable story cases are documented (not fabricated).
- Code-reviewer (initial NO-GO, addressed): confirmed notes file exists at `.agents/notes/START-219-20261218-190312.md` and records the double-click/request mismatch and inapplicable cases (response-after-close, 401/403/409/500, focus-after-dialog). Renamed test to make no-dedupe/two-calls behavior explicit. Optional Arabic-local-name-in-EN-locale note: `displayLocalName` returns Latin in `en` by design; Arabic local name is asserted in the `ar` locale case and Arabic script is asserted in mixed fields (visitType/assignee/facility/resource) in the EN case.
- Story case mismatch (recorded, not fabricated): story text asked for "a double click on submit sends one request". `AppointmentWorklist` is presentational and issues no request and has no debounce/submit handler; the real observable behavior is callback invocation. The test asserts actual behavior (two clicks => callback called twice) and does not claim one request.
- Inapplicable story cases (no matching component behavior; no assertion added): "response arrives after the page was closed (no warning, no state update)" — component has no fetch/async response/stateful close handling. "401, 403, 409 and 500 responses show the matching state with words and not only colour" — component has no request/error states/props. "focus returns to the control that opened a dialog" — component has no dialog/open-close focus management.
- No production code, existing test, dependency, or config changed.

## Lessons for workers
- For presentational components, map "request/error/dialog" story cases to observable props/callback behavior before writing tests; assert what exists and record N/A cases explicitly instead of fabricating network/UI state the component does not own.

## Why this is not finished
Not unfinished for existing component behavior. The following story-requested cases are not applicable to `AppointmentWorklist` as implemented (pure presentational; no fetch, no error states, no dialog/focus management), so no assertion was added for them:
- Response arrives after the page was closed (no warning, no state update): missing behavior/input — no async request/response lifecycle or page-close state in component.
- 401, 403, 409 and 500 responses show matching state with words and not only colour: missing behavior/input — no request/error rendering/props.
- Focus returns to the control that opened a dialog: missing behavior/input — no dialog.
- Double-click "sends one request": no request/debounce exists; actual behavior (two invocations) is asserted and mismatch recorded.
