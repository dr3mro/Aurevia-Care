# START-214 · Staff web: edge-case test for `chart/NotePage`

PR #2047, tested branch tip 28219017039d5108d44c3caa0351fe40298ddf8c.

Task: START-214

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-214 · Staff web: edge-case test for `chart/NotePage`

## Summary
Added `apps/staff-web/src/features/chart/NotePage.edge.test.tsx` (test-only) covering NotePage edge cases requested by START-214 (WEB-09, UX-01). No production source, existing test, dependency, or config was changed.

Cases covered (supported by current NotePage behavior):
- Arabic locale (`ar`) render with very long Arabic+Latin mixed text in all four SOAP fields (subjective prefilled from API content; objective/assessment/plan edited). Asserts RTL document direction (`document.documentElement.dir === 'rtl'`), page layout marker present (`data-note-page-view`), and all four SOAP textboxes accept/display the long mixed-script value.
- Load failures for 401 (`session-expired`), 403 (`forbidden`), 409 (`conflict`), and 500 (`server`) each render a worded state (heading + detail text) and the matching named actions (not color-only): 401 -> session expired + "Sign in"; 403 -> forbidden + detail; 409 -> conflict + compare/reload/copy my changes; 500 -> error + detail + retry. Correlation is carried by the transport error (existing pattern).

Cases intentionally not asserted (unsupported by current source; see "Why this is not finished"):
- Double-click save sends one request.
- Response arrives after page closed (no warning, no state update).
- Focus returns to control that opened a dialog after sign/entered-in-error dialog closes on failure.

## Requirements / acceptance mapping
- WEB-09: error/conflict/session-expired/forbidden states shown as worded blocking states with named recovery actions (401/403/409/500 load cases); note editor remains usable for typed content (long mixed-script fields accepted/displayed).
- UX-01: RTL layout under Arabic locale verified (`dir=rtl`), long Arabic/Latin mixed text accepted/displayed in all four SOAP fields without source changes.
- Scope respected: only `apps/staff-web/src/features/chart/NotePage.edge.test.tsx` added.

## Test evidence
Tested revision: 0dd3fd97661346ea48525f32b50d5564a8bf339e

Commands run (exact):
1. `npx vitest run src/features/chart/NotePage.edge.test.tsx` (cwd: `apps/staff-web`)
   Final lines:
   - `Test Files  1 passed (1)`
   - `Tests  5 passed (5)`

2. `bash apps/staff-web/check.sh` (cwd: repo root; includes typecheck, lint, build, vitest+coverage)
   Exit: 0
   Final lines:
   - `> aurevia-staff-web@0.1.0 typecheck` / `tsc --noEmit -p tsconfig.json` (completed; no TS errors)
   - `> aurevia-staff-web@0.1.0 lint` / `eslint . --max-warnings 0` (completed)
   - `> aurevia-staff-web@0.1.0 build` / `tsc --noEmit -p tsconfig.json && vite build` (completed)
   - `Test Files  299 passed (299)`
   - `Tests  3319 passed (3319)`
   - `No files with missing coverage.`
   - `286 files fully covered.`
   - `Statements   : 100% ( 5784/5784 )`
   - `Branches     : 100% ( 2900/2900 )`
   - `Functions    : 100% ( 1910/1910 )`
   - `Lines        : 100% ( 5557/5557 )`

## Coverage
Command/result: `bash apps/staff-web/check.sh` (exit 0) — global staff-web coverage 100% statements/branches/functions/lines; "No files with missing coverage. 286 files fully covered."

New/changed production source files: none (test-only change).
New test file branches/cases (`apps/staff-web/src/features/chart/NotePage.edge.test.tsx`):
- RTL + long Arabic/Latin mixed text in all 4 SOAP fields (ar locale, dir=rtl, page marker, subjective prefilled + objective/assessment/plan edited) -> `accepts very long Arabic and Latin mixed text in every SOAP field under RTL layout`.
- 401/session-expired load state worded heading+detail+Sign in action -> parameterized case `status 401 kind session-expired`.
- 403/forbidden load state worded heading+detail (no action) -> parameterized case `status 403 kind forbidden`.
- 409/conflict load state worded heading+detail+Compare/Reload/Copy my changes actions -> parameterized case `status 409 kind conflict`.
- 500/server load state worded heading+detail+Retry action -> parameterized case `status 500 kind server`.

## Review verdicts
- plan-reviewer: GO (scoped test-only plan; unsupported cases identified for omission, not fabricated)
- code-reviewer: GO (no source/config/dep changes; synthetic data only; follows existing NotePage test pattern; assertions are worded/behavioral)
- coverage-auditor: GO (no new production branches; new edge cases mapped to named tests; global 100% confirmed by check.sh)
- devsecops: GO (synthetic fixtures only, no secrets/PHI, no new dependencies, no logging changes)
- aurevia-qa-reviewer: GO (independent review: 5 supported cases asserted behaviorally with synthetic data and worded/RTL checks; 3 task-listed cases omitted with source-confirmed justification per task rule; no source/config/dep changes; check.sh evidence shows 100% coverage and 3319 tests passing; no blocking defect found)

## Findings
- `NotePage.handleSave` has no in-flight guard and the Save button is disabled only when `!dirty` (not while a save request is pending). A second click during a pending save can issue a second PUT. The requested "double click on submit sends one request" assertion would fail against current code; omitted per task rule (no source edits).
- `NotePage`/`useNoteWorkflow` has no mounted/cancellation guard for in-flight command or load resolution. The requested "late response after page was closed (no warning, no state update)" assertion is not safely provable as a supported contract here; omitted per brief caution.
- `ConfirmationDialog` focuses its close button on mount but there is no focus-restore on close/unmount, and sign/entered-in-error failure handlers close the dialog by clearing confirm state only. The requested "focus returns to the control that opened a dialog" assertion would fail against current code; omitted per task rule.

## Lessons for workers
- For NotePage edge-case tests, copy the local helper pattern from `NotePage.test.tsx` (`element`, `resolveByRequest`, `transportFailure`, `noteView`/`revision`) into the new test file; do not import from another test file. Use `stateViewText`/`chartText` for locale-aware worded assertions so tests track message keys, not brittle hardcoded strings.
- Before asserting "double submit", "late response after unmount", or "focus restore after dialog close" on NotePage, confirm the source has an in-flight disable/guard or focus management; current NotePage does not.

## Why this is not finished
Not unfinished for the supported scope; the required supported cases are implemented and `bash apps/staff-web/check.sh` passes (exit 0, 100% coverage). The following task-listed cases were omitted because current `NotePage.tsx` does not support them and the task forbids source edits:
1. **Double click on submit sends one request** — omitted. Evidence: `handleSave` (`apps/staff-web/src/features/chart/NotePage.tsx`, `useNoteCommands`) sets status but does not set a pending/disabled guard; Save button is `disabled={!dirty}` only. A second click while the first PUT is pending would dispatch another save. Next step (if product wants this): add an in-flight save guard (disable button / ignore while pending) in `NotePage.tsx`, then add the double-click assertion.
2. **Response arrives after the page was closed (no warning, no state update)** — omitted. Evidence: no abort/mounted guard in `useNoteWorkflow`/command handlers; handlers call state setters after awaited transport resolves. React 18 may not warn, but there is no explicit cancellation contract in source. Next step: add an abort/mounted guard or cancellation path, then add an unmount-resolve test.
3. **Focus returns to the control that opened a dialog** — omitted. Evidence: `ConfirmationDialog` focuses close button on mount (`closeRef.current?.focus()`) but has no focus-restore on close; `handleSign`/`handleEnteredInError` close by `setConfirm(undefined)` with no opener ref. Next step: capture opener focus and restore on dialo
