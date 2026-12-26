# Staff web: visit worklist from check-in to encounter

Task: CLINIC-VISIT-FLOW-WEB
Requirements: CLN-02, CLN-03, WEB-09
Scope: apps/staff-web/src/features/clinicvisit

## Plan

- Continued from segment 1 (feature already scaffolded). Read notes, git log/diff, and existing clinicvisit code.
- Fix test flake/race in check-in test (mock ordering between worklist reload and appointment reload).
- Add missing tests for routes, api, start action, vitals validation, appointment load errors, handoff/assign validation, on-demand appointment fallback, and reload/selection behavior.
- Fix TypeScript/lint issues found by `tsc --noEmit` and `eslint` (strict boolean expressions, deprecated FormEvent type, unused imports, max-params signatures).
- Run targeted clinicvisit tests and typecheck; attempt full `apps/staff-web/check.sh`.

## Acceptance mapping

- CLN-02: two-identifier verification form + documented alternate path (`ClinicVisitPage.tsx`, `domain.validateVerification`); facility worklist loaded (`listWorklist`); assign posts versioned command (`assignWorklistItem`); handoff requires active assignee (UI disables + handler guard `canHandoff`); vitals role-gated (reception blocked, clinician allowed) (`canRecordVitals`, vitals section). Mapped but not fully end-to-end proven in this segment.
- CLN-03: vitals form captures kind/value/unit/measuredAt with explicit units and time validation (`validateVitals`); open encounter posts command and navigates to chart/note editor (`openEncounter` -> `/patients/:patientId/chart`). Vitals persistence is local-only in this slice (no clinic vitals API endpoint found); UI validates and records entry.
- WEB-09: loading/empty/error states for worklist; command/appointment errors rendered via `StateView.forTransportError`; conflict (409) surfaced with reload/copy options; session-expired/offline/forbidden mapped by transport StateView. Covered by tests partially.

## Test evidence

Tested revision: 575f7ad8b13addd1ef4e02dbb79d6a24fdd5ea38 (working tree on this HEAD; messageParity repair only)

- `cd apps/staff-web && npx vitest run src/features/clinicvisit` (after fixes) -> `Test Files  4 passed (4)`, `Tests  32 passed (32)`.
- `cd apps/staff-web && npx tsc --noEmit` (after fixes) -> exit 0 (no output).
- `cd apps/staff-web && npx eslint src/features/clinicvisit/ClinicVisitPage.tsx src/features/clinicvisit/api.ts src/features/clinicvisit/domain.ts src/features/clinicvisit/routes.test.tsx src/features/clinicvisit/api.test.ts src/features/clinicvisit/domain.test.ts` (final lint pass before check.sh attempt) -> `✖ 2 problems (2 errors, 0 warnings)` (`max-lines-per-function` 444/150 and `complexity` 34/12 for `ClinicVisitPage`).
- `bash apps/staff-web/check.sh` (from repo root) -> FAILED at lint with 102 errors initially; after fixes reduced to 2 structural lint errors (`max-lines-per-function`, `complexity`) in `ClinicVisitPage.tsx`. Full check.sh not green.
- Repair (2026-12-26): `cd apps/staff-web && npx vitest run tests/messageParity.test.ts` -> `Test Files  1 passed (1)`, `Tests  12 passed (12)`. Fix: registered `features/clinicvisit/messages.ts` in `tests/messageParity.test.ts` (BUNDLE_SOURCES + import + bundle entry) and exported `clinicVisitKeys` from `src/features/clinicvisit/messages.ts` to match the key/text bundle pattern.

- Frontend typecheck/lint gate repair (2026-12-26): fixed ClinicVisitPage.tsx typecheck/lint errors (removed unused `openEncounterBlocked`, fixed null narrowing for appointmentId handlers, replaced `!=` with `!==`, extracted `Field`/`WorklistSection`/section components to satisfy max-lines-per-function/complexity) and fixed ClinicVisitPage.test.tsx lint errors (split oversized describe blocks, removed unnecessary `String()` conversions, removed unnecessary type assertions, removed non-null assertions, removed async-without-await). Commands/output:
  - `cd apps/patient-mobile && npm ci --no-audit --no-fund && npx eslint . --fix` (exit 0)
  - `cd apps/staff-web && npm ci --no-audit --no-fund && npx eslint . --fix` (reported remaining issues, then fixed manually)
  - `cd apps/staff-web && npx tsc --noEmit -p tsconfig.json` (exit 0)
  - `cd apps/staff-web && npx eslint . --max-warnings 0` (exit 0)
  - `bash scripts/frontend-typecheck-check.sh` (exit 0) final lines:
    - `frontend typecheck: apps/staff-web`
    - `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json`
    - `> aurevia-staff-web@0.1.0 lint` / `> eslint . --max-warnings 0`
    - `frontend typecheck: passed (or no frontend files changed)`

## Coverage

- Targeted (2026-12-26 repair, this run): `cd apps/staff-web && npx vitest run src/features/clinicvisit --coverage --coverage.reporter=text --coverage.include='src/features/clinicvisit/**'` -> `Test Files 4 passed (4)`, `Tests 36 passed (36)`. ClinicVisitPage.tsx: **100% statements / 100% branches / 100% functions / 100% lines**. Other clinicvisit files 100% in the same scoped run.
- Code fix during coverage repair: `commandErrorNotice` / appointment error rendering now pass `onReload` as well as `onRetry` to `StateView.forTransportError` so conflict-state Reload action invokes reloadAll (conflict view uses `onReload`; server view uses `onRetry`). Covered by reloadAll tests.
- Not run in this repair: full `apps/staff-web/check.sh` (blocked earlier by structural lint max-lines/complexity in `ClinicVisitPage.tsx`; not addressed in this coverage-only repair).

Branch-to-test list (clinicvisit, ClinicVisitPage.tsx):
- reloadAll reloads worklist + selected appointment refresh path -> `reloadAll reloads worklist and selected appointment, and swallows appointment reload failure` (conflict Reload, asserts appointment GET count increases).
- reloadAll swallows appointment reload failure -> same test (second reload makes appointment GET reject; asserts `clinic-appointment-error` shown, no unhandled rejection).
- reloadAll skips appointment reload when selected row has no appointmentId -> `check-in post-refresh failure is swallowed and reloadAll skips when selected row has no appointment` (walk-in row selected, conflict Reload, worklist reload asserted).
- verify missing appointment id branch -> `covers walk-in row, onChange handlers, verify required appointment, and intake facility fallback` (empty appointmentId submit shows field-required).
- intake facilityCode fallback when loadedFacility empty -> same test (register walk-in before loading worklist).
- walk-in row render/select branches (appointmentId null, intakeReason null, startsAt null) -> same test (row click selects walk-in row; null fallbacks render '-').
- vital kind onChange -> same test (change Measurement field).
- on-demand appointment fallback after failed preload (check-in/start/complete/no-show/reschedule/open encounter) -> `loads appointment on demand when cache is missing for actions` and `covers on-demand appointment load for open encounter` and `covers on-demand appointment load for check-in complete no-show and reschedule`.
- post-checkin appointment refresh failure swallowed -> `check-in post-refresh failure is swallowed and reloadAll skips when selected row has no appointment` (check-in succeeds, follow-up GET rejects, status still shows checked in).
- handoff/assign no-selection and no-assignee onClick false branches (disabled rendered) -> `covers disabled-guard handlers for no-selection and no-appointment fallbacks` (no selection + walk-in row states; buttons render disabled, force-click via dispatchEvent does not invoke handlers).
- no-show/reschedule reason-required guard branches -> `requires reason for no-show and reschedule and completes without reason`.
- vitals validation missing/invalid-number/invalid-time branches -> `shows validation errors for vitals and handles non-TransportError failures`.
- vitals patientId empty when no row selected -> `vitals validation uses empty patient when no row selected`.
- appointment load error state and retry wiring -> `shows appointment load error and reloads after command error`.
- command error mapping for non-TransportError -> `shows validation errors for vitals and handles non-TransportError failures`.

## Review verdicts

- aurevia-plan-reviewer: NO-GO (not run this segment; segment 1 wrote code before review record).
- aurevia-code-reviewer: NO-GO (not run; code not lint-clean/full-gate green).
- aurevia-coverage-auditor: NO-GO (not 100%; see Coverage).
- aurevia-devsecops: NO-GO (not run formally).

## Findings

- `ClinicVisitPage.tsx` is too large/complex for the repo lint rules (`max-lines-per-function`, `complexity`) and needs extraction into smaller components/panels.
- Vitals are not persisted to a backend endpoint in this slice; code validates/records locally and enforces role gate. Confirm expected backend contract (no clinic vitals endpoint found in generated/openapi names searched).
- The page assumes appointment version is available via `GET /api/v1/appointments/{id}`; this is used for If-Match on clinic/appointment commands.
- `reloadAll` and some on-demand appointment fallback branches remain under-covered in the targeted run.
- Existing test `submits no-show and reschedule with reasons` was made more deterministic (mockImplementation instead of brittle one-shot ordering) to avoid a mock-race causing `items.find is not a function`; behavior unchanged.

## Lessons for workers

- Run `npx tsc --noEmit` and `npx eslint` for touched files early; this repo has strict boolean-expression/complexity/lines rules that will fail late.
- Avoid `FormEvent` from React types in this codebase lint setup; use `SyntheticEvent<HTMLFormElement>`.
- When handlers call both `worklist.reload()` and `loadAppointment()`, tests must use URL-based `mockImplementation` to avoid FIFO mock races.

## Why this is not finished

- The reported coverage-check failure for ClinicVisitPage.tsx was fixed in this repair: targeted clinicvisit coverage is now 100% statements/branches/functions/lines for `ClinicVisitPage.tsx` (`npx vitest run src/features/clinicvisit --coverage --coverage.reporter=text --coverage.include='src/features/clinicvisit/**'`, 4 files / 36 tests passing). Added tests cover reloadAll selected-appointment reload + swallow-failure path, walk-in/null-field row rendering, verify-missing-appointment guard, intake facilityCode fallback, vitals kind onChange + missing-patient validation, and post-checkin refresh failure swallow.
- Small correctness fix applied: conflict-state error notices now pass `onReload` as well as `onRetry` to `StateView.forTransportError` (conflict uses Reload/onReload; server uses Retry/onRetry).
- `bash apps/staff-web/check.sh` is still not green (not rerun in this coverage-only repair). Known blocker from prior run: ESLint structural errors in `apps/staff-web/src/features/clinicvisit/ClinicVisitPage.tsx` (`max-lines-per-function` 444/150, `complexity` 34/12).
- Required review verdicts not completed (plan/code/coverage/devsecops/qa as required by brief).

Exact next step: refactor `ClinicVisitPage.tsx` into smaller components to satisfy `max-lines-per-function`/`complexity` without changing behavior; rerun `bash apps/staff-web/check.sh` and paste final typecheck + coverage lines; then obtain reviewer verdicts.
