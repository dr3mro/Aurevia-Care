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

## Coverage

- Targeted: `cd apps/staff-web && npx vitest run src/features/clinicvisit --coverage --coverage.reporter=json --coverage.reporter=text --coverage.include='src/features/clinicvisit/**'` -> improved from ~83% to ~95.45% statements / 88.62% branches for ClinicVisitPage (remaining uncovered: reloadAll selected-appointment branch paths, some `appointment ?? loadAppointment` fallback branches, and guard branches tied to disabled-button-only flows). Not 100%.
- Not run: full `apps/staff-web/check.sh` green (blocked by lint/coverage gaps above).

Branch-to-test list (clinicvisit, current known gaps from previous targeted run):
- `ClinicVisitPage.tsx` reloadAll selected-appointment refresh path -> needs test: reload with selected appointment triggers appointment reload and preserves/updates selection.
- `ClinicVisitPage.tsx` `appointment ?? loadAppointment(...)` fallback branches in command handlers -> needs tests exercising handlers when appointment detail is not preloaded (on-demand load path).
- `ClinicVisitPage.tsx` disabled-button/guard branches (canHandoff false, missing selected/assignee) -> needs tests asserting disabled state prevents action / handler guard no-ops where reachable.
- `messages.ts` clinicVisitKeys/clinicVisitText mapping -> covered by `tests/messageParity.test.ts` ("discovers every bilingual bundle file under src" + parity checks) after registry fix.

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

- The reported coverage-check failure (`tests/messageParity.test.ts` expecting the bilingual bundle list without `features/clinicvisit/messages.ts`) was fixed in this repair: clinicvisit bundle is registered in the parity test and `clinicVisitKeys` is exported. `npx vitest run tests/messageParity.test.ts` passes (1 file, 12 tests).
- `bash apps/staff-web/check.sh` is still not green. Last blocker from prior run: ESLint structural errors in `apps/staff-web/src/features/clinicvisit/ClinicVisitPage.tsx` (`max-lines-per-function` 444/150, `complexity` 34/12). Earlier in the same run there were 102 lint errors (strict-boolean-expressions, deprecated FormEvent, max-params, non-null assertion, unused imports) which were mostly fixed; the structural errors remain.
- Coverage is not 100% for touched clinicvisit files (targeted report ~95.45% statements / 88.62% branches / 95.81% lines for `ClinicVisitPage.tsx`; 100% for other clinicvisit files in that targeted run). Missing branches include reloadAll selection path and several disabled-button/on-demand fallback branches.
- Required review verdicts not completed (plan/code/coverage/devsecops/qa as required by brief).

Most likely cause: the page was implemented as one large component, conflicting with lint complexity/line limits; coverage gaps remain from defensive guards and untested reload/fallback paths.

What I already tried: fixed mock race in tests; added route/api/domain/page tests; fixed TS errors; fixed most lint errors; confirmed `vitest run src/features/clinicvisit` (32 tests) and `tsc --noEmit` pass; fixed messageParity registry for clinicvisit bundle.

Exact next step: refactor `ClinicVisitPage.tsx` into smaller components (e.g. `ClinicVisitPage` + `WorklistSection` + `VerifyCheckInSection` + `IntakeAssignHandoffSection` + `VitalsActionsSection`) to satisfy `max-lines-per-function`/`complexity` without changing behavior; then add tests for remaining uncovered branches (reloadAll with selected appointment, on-demand fallbacks, disabled-guard paths if kept) until clinicvisit coverage is 100%; run `bash apps/staff-web/check.sh` and paste final typecheck + coverage lines here; then obtain reviewer verdicts.
