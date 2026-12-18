# START-206 · Staff web: edge-case test for `admin/ConfigEditor`

PR #2039, tested branch tip 4ddc5c8fdf027c589f89cbf73e6457944d81d026.

Task: START-206

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-206 — Staff web: edge-case test for `admin/ConfigEditor`

## Requirements
- WEB-09 (resilient screens / typed UI states; conflict does not lose typed work)
- UX-01 (English/Arabic, RTL direction, mixed-script clinical text; long values wrap)

## Scope
- `apps/staff-web/src/features/admin/ConfigEditor.edge.test.tsx` (new test only)

## What changed
- Added `apps/staff-web/src/features/admin/ConfigEditor.edge.test.tsx` with three edge-case tests for `ConfigEditor` using existing `ThemeProvider` + `I18nProvider` wrapper, synthetic fixtures, and `adminText` keys (same pattern as `admin-components.test.tsx`).
- No production source, existing test, dependency, route, migration, or OpenAPI change.

## Acceptance mapping
- Very long text and Arabic/mixed-script text in every editable field: covered by typing long mixed-script values into both `proposedValue` and `effectiveFrom` controlled inputs and asserting the inputs retain the typed values (no submit). Also renders long mixed-script value/approver in table rows.
- Right-to-left layout of the page: renders with locale `ar`, asserts `document.documentElement.dir === 'rtl'` and Arabic labels/region/button are present.
- Double click on submit sends one request: **not asserted** (not current behavior). `ConfigEditor.submit()` / `Form` have no double-submit guard; two clicks would call `onPropose` twice. Asserting "one request" would be a fake passing test for behavior the component does not have. Out of scope to fix (would require source change). See "Why this is not finished".
- Response arrives after the page was closed (no warning, no state update): covered by resolving a deferred async `onPropose(true)` after `unmount()` inside `act`; asserts no `console.error` and no thrown rejection. This proves no crash/warning on the post-unmount async resolution path (React 18 does not warn on unmounted setState); it does not claim an internal guarded-state mechanism beyond the observable behavior.
- 401, 403, 409 and 500 responses show the matching state with words and not only colour: **not applicable to `ConfigEditor`**. `ConfigEditor` does not perform HTTP or render transport/error states; those states are owned by `ConfigPage` (see `ConfigPage.test.tsx` forbidden/session-expired/conflict/error cases). No fake assertion added. See "Why this is not finished".
- Focus returns to the control that opened a dialog: **not applicable to `ConfigEditor`**. `ConfigEditor` has no dialog; the approve confirmation dialog/focus behavior is in `ConfigPage`. No fake assertion added. See "Why this is not finished".

## Test evidence
Tested revision: 02d018edb5520e66a99f6cad933a17526ca7d964

Commands run:
- `cd apps/staff-web && npx vitest run src/features/admin/ConfigEditor.edge.test.tsx`
  - Final lines: `Test Files  1 passed (1)` / `Tests  3 passed (3)`
- `cd apps/staff-web && npx prettier --check src/features/admin/ConfigEditor.edge.test.tsx` (initially warned; fixed with `--write`, then clean)
- `bash apps/staff-web/check.sh` (includes gen:api:check, typecheck, lint --max-warnings 0, build, bundle budget, coverage) — PASS (exit 0)
  - Final lines:
    - `Test Files  297 passed (297)`
    - `Tests  3302 passed (3302)`
    - `No files with missing coverage.`
    - `286 files fully covered.`
    - `Statements   : 100% ( 5784/5784 )`
    - `Branches     : 100% ( 2900/2900 )`
    - `Functions    : 100% ( 1910/1910 )`
    - `Lines        : 100% ( 5557/5557 )`

Post-review fix (code-reviewer optionals: try/finally spy restore, typed generics, clarified test name; no behavior change) re-verified:
- `cd apps/staff-web && npx prettier --check src/features/admin/ConfigEditor.edge.test.tsx && npx eslint src/features/admin/ConfigEditor.edge.test.tsx --max-warnings 0 && npx tsc --noEmit -p tsconfig.json && npx vitest run src/features/admin/ConfigEditor.edge.test.tsx`
  - Final lines: `All matched files use Prettier code style!` / `Test Files  1 passed (1)` / `Tests  3 passed (3)`

## Coverage
- Production source changed: none (`ConfigEditor.tsx` unchanged). This is a test-only change.
- New test branches/behaviors exercised in `ConfigEditor.edge.test.tsx`:
  - RTL/Arabic locale render path (`locale='ar'`, `document.documentElement.dir==='rtl'`, Arabic labels/region/button) — `shows long and Arabic/mixed-script values in every editable field and table content under RTL`.
  - Long/mixed-script table content render (value/approver) and controlled `onChange` for both fields (`proposedValue`, `effectiveFrom`) retaining typed mixed-script values — same test.
  - `submit()` sync path where `onPropose` returns `false` with long mixed-script trimmed value; draft retained (no clear) — `keeps a long mixed-script draft visible when propose returns false`.
  - `submit()` async Promise path resolving `true` after unmount (`accepted !== false` -> clear-state branch executed post-unmount) observed as no crash/no console.error — `does not warn or throw when an async propose resolves after unmount`.
- Existing tests already cover sync true clear, async false keep, invalid date, empty value, empty state, approve trigger, async false keep (real-API adaptation), not-applicable effectiveFrom.
- Coverage command/result: `bash apps/staff-web/check.sh` passed with 100% statements/branches/functions/lines and no files with missing coverage (see Test evidence).

## Review verdicts
- plan-reviewer: GO (after Required gap fixed: named verification commands and ran them)
- code-reviewer: GO (optional fixes applied: try/finally for console spy restore, typed getByLabelText generics, test name clarified)
- coverage-auditor: GO (optional: mounted async-true-clear path is pre-existing/not START-206 regression; unmount test asserts no crash/console.error which is weaker on React 18 but non-vacuous)
- devsecops: GO
- qa-reviewer: GO

## Findings
- `ConfigEditor` has no double-submit guard (`Form`/`submit()` call `onPropose` on every click). Task requested "double click on submit sends one request" but current behavior sends two; not asserted to avoid a fake test. Would need source change (out of scope).
- 401/403/409/500 transport states and "focus returns to control that opened a dialog" are `ConfigPage` responsibilities, not `ConfigEditor` (no HTTP, no dialog in `ConfigEditor`). Task acceptance list appears component-mismatched for these items; no fake assertions added.
- `effectiveFrom` is a controlled text input but `submit()` requires a valid civil date; Arabic/mixed text can be typed/displayed (covered) but cannot be submitted as a valid date by design.

## Lessons for workers
- For edge-case test tasks, read the component's actual responsibility boundary before asserting: `ConfigEditor` is a pure draft/editor component while `ConfigPage` owns transport/error/dialog behavior.
- When a requested assertion contradicts real component behavior, do not fake it; document the mismatch under "Why this is not finished" with the owning component.

## Why this is not finished
- No blocking code/test issue remains for the scoped deliverable (`ConfigEditor.edge.test.tsx` added; targeted + full `apps/staff-web/check.sh` green).
- Not applicable / cannot be honestly asserted within scope (would require source change or is owned by another component) — documented per task instruction, no fake assertions added:
  - Double-click submit sends one request: `ConfigEditor`/`Form` has no guard; current behavior would send multiple requests. Fix would require production change to `ConfigEditor.tsx` or `Form.tsx` (out of scope).
  - 401/403/409/500 matching state with words (not only colour): handled by `ConfigPage` transport states, not `ConfigEditor`.
  - Focus returns to the control that opened a dialog: `ConfigPage` owns the approve dialog; `ConfigEditor` has no dialog.

Next step (if product wants these cases covered): add a double-submit guard in `ConfigEditor`/`Form` (new task, source ch
