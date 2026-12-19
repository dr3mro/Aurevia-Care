# START-217 · Staff web: edge-case test for `patients/PatientsPage`

PR #2052, tested branch tip 56faf5bfa82215e20479038aa59921d885fe38a6.

Task: START-217

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added edge-case tests for `apps/staff-web/src/features/patients/PatientsPage` in a new test-only file (`PatientsPage.edge.test.tsx`). The tests cover UX-01 long/mixed-script input retention and RTL/Arabic rendering, and WEB-09 resilient/error-handling behavior already implemented by the page (`registering` ref double-submit guard, `useApi` abort guard on unmount, and worded transport-error states for 401/403/409/500 search failures). No production source, existing test, dependency, or contract was changed.

## Affected requirements
- WEB-09 (resilient states / safe command handling): verified double-click Save sends one registration request; verified unmounted search response does not produce React mounted/unmounted warning and does not update state (useApi abort guard); verified 401/403/409/500 search failures show matching worded states.
- UX-01 (localization/RTL/mixed-script): verified long mixed Arabic/Latin values are retained in every registration field and the search field; verified RTL locale renders Arabic labels and `document.documentElement.dir === 'rtl'`.

## Risk class
Routine (test-only coverage addition in staff web feature test; no runtime/API/data/permission change).

## Review owner
staff-web / QA (code-reviewer, coverage-auditor, devsecops, plan-reviewer).

## Data changes
none

## Authorization boundaries and audit events
none (no API/auth/audit code changed). Wrong-role/wrong-tenant UI cases are N/A for this mocked-component test; authorization is enforced by API/transport boundaries covered elsewhere.

## Migration and rollout considerations
none

## Test evidence
Tested revision: ef1100b9000761213a1361e77f6b907218bf6fb8

Commands run (from repo root unless noted):
- `git rev-parse HEAD` (record tested revision)
- `cd apps/staff-web && npx vitest run src/features/patients/PatientsPage.edge.test.tsx` (targeted red/green check after fixing RTL label query)
- `bash apps/staff-web/check.sh` (required staff-web gate: generated-client check, typecheck, lint, build, bundle budget, tests, coverage)
- `cd apps/staff-web && npm run typecheck` (explicit typecheck evidence)

Results:
- Targeted edge test: `Test Files  1 passed (1)` / `Tests  8 passed (8)`.
- `apps/staff-web` typecheck final lines:
  - `> aurevia-staff-web@0.1.0 typecheck`
  - `> tsc --noEmit -p tsconfig.json`
- `bash apps/staff-web/check.sh` final lines:
  - `Test Files  303 passed (303)`
  - `Tests  3348 passed (3348)`
  - `No files with missing coverage.`
  - `286 files fully covered.`
  - `Statements   : 100% ( 5784/5784 )`
  - `Branches     : 100% ( 2900/2900 )`
  - `Functions    : 100% ( 1910/1910 )`
  - `Lines        : 100% ( 5557/5557 )`

Entry point to test trace:
- `apps/staff-web/src/features/patients/PatientsPage.tsx` (`PatientsContent` search/register handlers, `registering` ref, `registerOpen` dialog state) -> exercised through `PatientsPage` render in `apps/staff-web/src/features/patients/PatientsPage.edge.test.tsx`.
- `apps/staff-web/src/api/useApi.ts` abort-signal guard (no state update after unmount) -> exercised by deferred-search unmount test.
- `apps/staff-web/src/components/StateViews.tsx` / `stateViewMessages.ts` worded transport states -> exercised by 401/403/409/500 parameterized search-failure assertions.

## Coverage
No production source changed (test-only). New production branches: N/A.
Coverage command/result (touched staff-web area): `bash apps/staff-web/check.sh` => 100% statements/branches/functions/lines; no files with missing coverage (286 files fully covered).
New/changed test assertions (all in `apps/staff-web/src/features/patients/PatientsPage.edge.test.tsx`):
- Long mixed-script retention across all registration fields + search: input value assertions per field.
- RTL/Arabic locale rendering: `document.documentElement.dir` and Arabic role/name assertions.
- Double-click submit guard: one `sendMock` call after two Save clicks; registration completes once.
- Unmounted deferred search response: `console.error` spy filtered for `not mounted`/`unmounted component` has no matches; only initial request sent.
- 401/403/409/500 search failures: `stateViewText('en', key)` heading visible for session-expired/forbidden/conflict/server.

## Clinical and architecture review
Not required (no clinical workflow/data-contract/architecture change; test-only hardening of existing staff-web page behavior).

## Findings
- Plan-reviewer (pre-code) returned NO-GO: required explicit proof for unmount "no warning/no state update" and required self-contained helper/import consistency for double-click case. Fixed by adding a scoped `console.error` spy with `act` flush around deferred resolution and by including required helpers/imports in the new test file.
- Focus-return after dialog open/cancel is not implemented in `PatientsPage`/`RegisterPatientForm` (no focus ref/restore on Register or Cancel). This requested edge case was not asserted to avoid claiming behavior the page does not have (see Why this is not finished).
- Wrong-role/wrong-tenant not applicable to this mocked component test (no real authz boundary crossed); recorded as N/A.

## Lessons for workers
- For PatientsPage dialog focus tests, confirm source has an actual focus target/ref before asserting focus return; this page currently has none.
- When adding RTL label assertions, prefer `getByRole('textbox', { name })` over `getByLabelText` when the same string appears as form `aria-label` and field label.

## Why this is not finished
- Requested case not implemented by product code, therefore not asserted: "focus returns to the control that opened a dialog" after opening/cancelling registration. Evidence: `apps/staff-web/src/features/patients/PatientsPage.tsx` `handleOpenRegister`/`handleCancelRegister` only toggle state and clear errors; `RegisterPatientForm.tsx` has no focus management; Register trigger button has no ref. Most likely cause: feature not implemented. What I tried: inspected source and existing tests; avoided adding a failing/false assertion. Exact next step: add focus capture/restore in `PatientsPage` (and a focusable dialog initial focus strategy if required), then add a test that opens dialog, cancels, and asserts focus returns to the Register button.
- The unmount case proves "no React mounted/unmounted warning" via `console.error` spy and relies on existing `useApi` abort guard for "no state update"; it does not add a source-level state-transition assertion. If stronger proof is needed, expose/inspect a reducer state in a dedicated harness (would require source/test-harness changes outside this test-only scope).

## Review verdicts
- plan-reviewer: GO (after fixing required gaps: self-contained helpers/imports; unmount case now uses scoped console.error spy with act flush and no mounted/unmounted warning assertion)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO
