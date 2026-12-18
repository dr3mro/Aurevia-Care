# START-210 · Staff web: edge-case test for `admin/StaffPage`

PR #2041, tested branch tip 3960433b14477c24d17973fdbc3efd4c4f531446.

Task: START-210

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `apps/staff-web/src/features/admin/StaffPage.edge.test.tsx` (START-210) to cover WEB-09 resilient error-state wording and UX-01 RTL/long mixed-script handling for the staff administration page, using only synthetic data and asserting behavior that exists today.

## Affected requirements

- WEB-09
- UX-01

## Risk class

- Routine (test-only, single new test file in scoped staff-web feature area; no production code, contract, migration, or dependency change)

## Review owner

- orca (worker) with read-only reviewer verdicts recorded below

## Data changes

- None.

## Authorization boundaries and audit events

- None changed. Tests use synthetic fixtures and mocked transport only; no real tenant/user/PHI data.

## Migration and rollout considerations

- None.

## Test evidence

Tested revision: 4e10da9a89b41e8b108d6be8518c305d44e9ca47

Commands run (all from repo root unless noted):

1. `git rev-parse HEAD`
   - Final line: `4e10da9a89b41e8b108d6be8518c305d44e9ca47`

2. `bash apps/staff-web/check.sh` (initial run; failed on lint in new test file, fixed, reran)
   - Final relevant lines:
     - `✖ 2 problems (2 errors, 0 warnings)`

3. `npx eslint src/features/admin/StaffPage.edge.test.tsx --max-warnings 0` (from `apps/staff-web`)
   - Final line: (no output, exit 0)

4. `bash apps/staff-web/check.sh` (rerun after async-render assertion fix)
   - Final relevant lines:
     - `Test Files  1 failed | 296 passed (297)`
     - `Tests  1 failed | 3309 passed (3310)`

5. `bash apps/staff-web/check.sh` (final, passing)
   - Final lines:
     - `Test Files  297 passed (297)`
     - `Tests  3310 passed (3310)`
     - `No files with missing coverage.`
     - `286 files fully covered.`
     - `11 empty files skipped.`
     - `Statements   : 100% ( 5784/5784 )`
     - `Branches     : 100% ( 2900/2900 )`
     - `Functions    : 100% ( 1910/1910 )`
     - `Lines        : 100% ( 5557/5557 )`

6. `cd apps/staff-web && npx vitest run src/features/admin/StaffPage.edge.test.tsx` (after applying code-reviewer optional assertion tightening)
   - Final lines:
     - `Test Files  1 passed (1)`
     - `Tests  11 passed (11)`

Notes:
- The full staff-web check includes `gen:api:check`, `tsc --noEmit`, `eslint --max-warnings 0`, build, bundle budget, and Vitest coverage.
- I observed jsdom "Not implemented: navigation to another Document" console noise in the full test run output; the run completed with all tests passing and exit 0.
- Post-review change was test-only (added two assertions requested as Optional by code-reviewer: preserve full invite form on 401 invite, preserve deactivation reason on 401 deactivate). No production code changed.

## Coverage

- Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` / Vitest 100% coverage gate)
- Result: 100% statements/branches/functions/lines (5784/5784, 2900/2900, 1910/1910, 5557/5557); no files with missing coverage; 286 files fully covered; 11 empty files skipped.
- New production branches: none (test-only change; no production source files changed).
- New/changed test file: `apps/staff-web/src/features/admin/StaffPage.edge.test.tsx` (11 tests). Each test contains explicit assertions on rendered text, DOM attributes/values, dialog presence, or status content.

## Clinical and architecture review

- Not required (no clinical workflow behavior, API contract, migration, or production code change). Change is a bounded staff-web test addition.

## Review verdicts

- plan-reviewer: GO (after follow-up confirming notes/evidence exist)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO (after follow-up confirming "Why this is not finished" is recorded)

## Findings

- Domain specialist findings (self-recorded, no source changes made):
  - `senior-react` (UI behavior): StaffPage renders list rows from `accumulated` populated by `PageSink` effect, so tests must wait for row content (`findByText`) not only table presence. Confirmed by initial failing run and fixed in the new test.
  - `senior-typescript` (strict typing): kept test strictly typed (no `any`, no suppressions); used typed `screen.getByLabelText<HTMLInputElement>(...)` where a value assertion was needed.
  - `test-engineer`: selected cases that match implemented behavior (worded transport states, RTL dir/labels, controlled input retention, deactivation reason preserved in status). Avoided fabricated assertions for missing behaviors.
- Known gaps (not implemented in current `StaffPage.tsx`, therefore not asserted):
  - No double-submit/in-flight guard in `handleInvite` (a double click can issue two POSTs).
  - No focus restore to the triggering control after deactivation dialog close (cancel focuses on open, but close does not restore focus).
  - No unmount/abort guard in invite/deactivate handlers; response-after-close "no warning/no state update" is not provably assertable here without adding brittle console spying, so omitted.

## Lessons for workers

- For `StaffList`, wait for row text (`findByText`) after load because rows render from `accumulated` after `PageSink` appends; waiting only for the table can race the empty tbody.
- When a task asks for behavior that source does not implement (double-submit guard, focus restore), do not invent a passing test; record the missing behavior in notes and keep scope test-only.

## Why this is not finished

Task acceptance includes cases that current `apps/staff-web/src/features/admin/StaffPage.tsx` does not implement. Per task instructions I did not change source and did not assert absent behavior:

1. **Double click on submit sends one request** — `handleInvite` has no in-flight/disabled guard; double submit can send multiple POSTs. Source change would be required.
2. **Focus returns to the control that opened a dialog** — deactivation dialog sets initial focus to Cancel on open, but closing does not restore focus to the triggering "Deactivate" button. Source change would be required.
3. **Response arrives after the page was closed (no warning, no state update)** — invite/deactivate handlers have no unmount/abort guard; React 18 does not emit the old unmounted-setState warning, but there is no explicit guard to prove "no state update" behavior. Omitted to avoid a brittle/false assertion.

Exact next step: if product wants these behaviors, create/follow a scoped task to implement them in `StaffPage.tsx` (and add matching tests) for double-submit protection, dialog focus restore on close, and safe async completion handling on unmount; then add the corresponding edge assertions.
