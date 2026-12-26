# Staff web: visit worklist from check-in to encounter

Task: CLINIC-VISIT-FLOW-WEB
Requirements: CLN-02, CLN-03, WEB-09
Scope: apps/staff-web/src/features/clinicvisit, apps/staff-web/src/app/navigation.ts, apps/staff-web/src/app/navigation.test.tsx, apps/staff-web/src/app/routeAccess.test.tsx, apps/staff-web/tests/app/NavigationDrawer.test.tsx, apps/staff-web/tests/messageParity.test.ts, apps/staff-web/tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts

## Plan

- Sync branch `swarm/CLINIC-VISIT-FLOW-WEB-2083` with `origin/main` (`408791f9e`) and resolve the 3-hunk insertion conflict in `apps/staff-web/tests/messageParity.test.ts` keeping `chart`, `chartentries`, and `clinicvisit` (`e2169b842`).
- Align `domain.ts` and `api.ts` with backend Java contracts (`WorkflowInputs.java`, `CheckInService.java`, `WorklistPolicy.java`, `ActionPolicy.java`, `AppointmentService.java`, `ChartService.java`) (`9b3f88f50`).
- Authorize `clinician` alongside `reception` on `/checkin` in `apps/staff-web/src/app/navigation.ts` and update `navigation.test.tsx`, `routeAccess.test.tsx`, and `tests/app/NavigationDrawer.test.tsx` (`a60e3a884`, `1bf169f0b`).
- Refactor `ClinicVisitPage.tsx` into cohesive modules (`ClinicVisitSections.tsx`, `ClinicVisitConflictPanel.tsx`, `useClinicVisitAppointment.ts`) to satisfy ESLint limits, fix contract bindings, role gating, `tokens.spacing.sm`, message catalog cleanup, and `WEB-09` resilience/a11y/BiDi (`c1ba63b99`, `6f55e0b46`, `d01f5e90c`, `213aa54f2`).
- Re-verify all checks and independent `review-2148` verdicts after fix round 1 (`213aa54f2`).

## Acceptance mapping

- CLN-02: Identity verification uses only the 5 bounded backend identifier categories (`MRN`, `GOV_ID`, `PATIENT_ACCOUNT`, `DOB`, `VISIT_DATE`, >=2 distinct and >=1 strong in `{MRN, GOV_ID, PATIENT_ACCOUNT}`) or `documented_alternate` (zero raw PII collection); facility worklist loads with `AbortSignal`; check-in works for newly verified booked appointments before they appear on the worklist (and disables when switching to a walk-in row); walk-in intake posts to `/api/v1/clinic/worklist/intake`; assignment and handoff send versioned `If-Match` commands with dedicated `assignError` and active-assignee gating; `/checkin` authorizes `['reception', 'clinician']`; action gating matches `WorklistPolicy.java` and `ActionPolicy.java`.
- CLN-03: Vitals capture is role-gated (reception blocked; clinician/clinical_assistant allowed), validates numeric value, unit, and ISO-8601 timestamp, and persists via `POST /api/v1/chart/records/entries` (`type: 'VITAL'`, `source: 'CLINICIAN_OBSERVED'`, `presence: 'PRESENT'`, `clinicalAuthor: null`, `Idempotency-Key`, `X-Active-Organization`); open encounter navigates to `/patients/:patientId/chart`; reschedule uses pure `validateReschedule` (optional `overrideReason`, 200-char bound, no `RangeError`) and surfaces `OUTSIDE_AVAILABILITY`.
- WEB-09: Loading, empty, error, offline, forbidden, conflict (409/412), and session-expired states render via `StateView.forTransportError` with `onCompare`, `onReload`, `onCopy` (clipboard + selectable fallback), `onRetry`, and `onSignIn` (`/signed-out`) without losing typed work; synchronous `inFlightRef` + `submitting` + `aria-busy` block double submission; `window.addEventListener('beforeunload', warn)` guards unsaved edits (`leaving-unsaved-changes-asks-first.test.ts` updated); `AbortController` cancels superseded `listWorklist`/`getAppointment` calls; `withAppointment` verifies `appointment.id === appointmentId`; `organizationId` switch resets `facilityCode`, `loadedFacility`, selection, cached appointment, drafts, errors, and compare panel; worklist table uses a single unique `.table-region[role="region"]`, `<button aria-pressed>`, and `<bdi dir="ltr">` / `MixedScriptText` BiDi isolation.

## Test evidence

Tested revision: 213aa54f20963f585a4172c4b8981c7d0321c68f

- `bash apps/staff-web/check.sh` (on `213aa54f2`) -> `CHECK_SH_EXIT=0`:
  - `npm run gen:api:check` -> `gen:api: generated client matches the contract`
  - `npm run typecheck` -> `tsc --noEmit -p tsconfig.json` (exit 0)
  - `npm run lint` -> `eslint . --max-warnings 0` (exit 0, 0 errors, 0 warnings)
  - `npm run build` -> `vite build` (`248 modules transformed`) and `check-bundle-size.mjs` (all chunks ok; `ClinicVisitPage` ~9 KB gzip, largest chunk `index` ~83 KB gzip < 256,000 B limit)
  - `vitest` -> `Test Files  338 passed (338)`, `Tests  3706 passed (3706)`
  - Coverage -> `All files | 100 | 100 | 100 | 100`
- `cd apps/staff-web && npm run docs && rm -rf docs` (on `213aa54f2`) -> `[info] html generated at ./docs`, `DOCS_EXIT=0` (0 errors, 0 warnings; untracked `docs/` removed).
- `bash scripts/frontend-check.sh` (earlier run on `d01f5e90c`, prior to `1bf169f0b`/`213aa54f2` test/fix commits) -> `FRONTEND_CHECK_EXIT=1` due solely to pre-existing advisories and an unrelated `apps/patient-mobile` failure (`package.json`/`package-lock.json` untouched):
  - `apps/staff-web` `npm audit`: `9 vulnerabilities (6 moderate, 2 high, 1 critical)`
  - `apps/patient-mobile` `npm audit`: `28 vulnerabilities (23 moderate, 5 high)`
  - `apps/patient-mobile` Jest: `FAIL src/features/enrollment/patientAccessFlows.test.tsx` (pre-existing on `origin/main`, outside PR #2148 scope)
- Note: `review-2148` independently verified `typecheck`, `eslint src/features/clinicvisit/`, `typedoc --options typedoc.json --emit none`, and `npx vitest run src/features/clinicvisit --coverage` (`4/4` files, `35/35` tests, 100% per-file) read-only on `213aa54f2`.

## Coverage

- Full `apps/staff-web/check.sh` (`213aa54f2`): `All files` = **100% Stmts / 100% Branch / 100% Funcs / 100% Lines** (`perFile: true`).
- `src/features/clinicvisit/` (all 8 source files: `ClinicVisitConflictPanel.tsx`, `ClinicVisitPage.tsx`, `ClinicVisitSections.tsx`, `api.ts`, `domain.ts`, `messages.ts`, `routes.ts`, `useClinicVisitAppointment.ts`): **100% Stmts / 100% Branch / 100% Funcs / 100% Lines**.
- `src/app/navigation.ts`: **100% Stmts / 100% Branch / 100% Funcs / 100% Lines**.
- Targeted suites covering this change: `src/features/clinicvisit/{domain.test.ts,api.test.ts,routes.test.tsx,ClinicVisitPage.test.tsx}`, `src/app/{navigation.test.tsx,routeAccess.test.tsx}`, `tests/app/NavigationDrawer.test.tsx`, `tests/messageParity.test.ts`, and `tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts` — all pass.

## Review verdicts

Independent re-check by `review-2148` on `213aa54f20963f585a4172c4b8981c7d0321c68f` (fix range `1bf169f0b..213aa54f2`, full PR range `408791f9e..213aa54f2`):

- code-reviewer: GO (review-2148 re-check: 0 Critical, 0 Required open)
- coverage-auditor: GO (review-2148 re-check: 100% V8 per-file coverage across all 8 `clinicvisit` files + `navigation.ts`)
- devsecops: GO (review-2148 re-check: org-switch isolation fixed, zero suppressions/XSS/storage/raw-PII collection, zero lockfile changes)
- qa-reviewer: GO (review-2148 re-check: all 4 prior Required findings resolved and verified with regression tests)

## Findings

### Prior Required findings (all resolved in `213aa54f2`)
- Resolved (C4 conflict reload): `ClinicVisitPage.tsx:150-151` now resolves `selected?.appointmentId ?? appt.appointment?.id ?? null` in `reloadAll()`; regression test proves C4 `412` -> Reload -> Check in sends `If-Match` `['5', '6']`.
- Resolved (Walk-in wrong-patient target): `ClinicVisitPage.tsx:201-203` scopes the `verifyForm.appointmentId` fallback strictly to `selected === null`; regression test proves switching from scheduled `apt-1` to walk-in `patient-2` disables Check in.
- Resolved (Multi-tenant org-switch isolation): `ClinicVisitPage.tsx:110` resets `facilityCode` and `loadedFacility` on `trackedOrg !== organizationId`; test confirms no `org-1` `facilityCode=MAIN` request reaches `org-2`.
- Resolved (WCAG `landmark-unique`): `ClinicVisitSections.tsx:153` removes duplicate `aria-labelledby="clinic-worklist-heading"` from the outer `<section>` so `.table-region[role="region"][aria-label={t('worklist')}]` is the single unique `"Worklist"` landmark.

### Non-blocking Optional / Nit items (from `review-2148`, intentionally untouched)
- Optional: `ClinicVisitPage.tsx:213` — consider a dedicated `canIntake(role)` helper in `domain.ts` instead of reusing `canHandoffRole(role)` for `IntakeSection` (`WorklistPolicy.INTAKE_LINK`).
- Optional: `useClinicVisitAppointment.ts:159` — validate `MAX_REASON_LENGTH` (200 chars) client-side in `onNoShow` as `validateReschedule` does.
- Optional: `ClinicVisitPage.tsx:129-138` — guard post-`await` state updates in `runCommand` against a mid-flight `organizationId` switch.
- Nit: `ClinicVisitPage.test.tsx:388` — `blocks reception vitals submit` unmounts before initial `useApi` settles, emitting a benign React `act(...)` warning on stderr.
- Nit: `api.ts:283` — trailing blank line at EOF flagged by `git diff --check`.
- Out-of-scope repository items: adding `clinical_assistant` to the global 12-role `navigation.ts` union, OpenAPI schema projections for `/api/v1/clinic/*`, auto-drafting clinical notes on `open-encounter`, and pre-existing `npm audit` / `apps/patient-mobile` test issues reported above.

## Lessons for workers

- Run `npx tsc --noEmit`, `npx eslint --max-warnings 0`, and `npm run docs` early; strict boolean-expression, complexity (12), `max-lines-per-function` (150), and TypeDoc rules catch structural issues immediately.
- Use URL-keyed `mockImplementation` (never brittle FIFO `mockResolvedValueOnce` queues) when worklist and appointment reloads run concurrently.
- Wait for command-button re-enable (`submitting === false`) before firing a second sequential command in tests so `inFlightRef` lock tests stay deterministic.
