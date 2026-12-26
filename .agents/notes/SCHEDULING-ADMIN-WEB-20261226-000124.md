# SCHEDULING-ADMIN-WEB — Staff web: manage resources, availability and visit types

Tested revision: 3990315c3c2e7d52e3b7acd504c086f587a49726

## Story

- Task: `tasks/01451000-SCHEDULING-ADMIN-WEB.md` (Staff web: manage resources, availability and visit types)
- Requirements: CLN-01, ADM-01, WEB-09
- Scope: `apps/staff-web/src/features/availability/*`, `apps/staff-web/src/app/navigation.ts` (+ `navigation.test.tsx`, `routeAccess.test.tsx`), `apps/staff-web/tests/messageParity.test.ts`, and `apps/staff-web/tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts`

## What changed

- Added `/admin/scheduling` feature (`apps/staff-web/src/features/availability/*`): load facility resources, create clinician/room resources, add weekly availability windows (facility-local wall clock, no UTC conversion), create visit types/durations, and show API-supported `BookingRules` keys (`booking.min_notice_minutes`, `booking.max_advance_days`, `booking.hold_minutes`, managed in `/admin/config`).
- Merged `origin/main` (`f5f4228595021d1a0659050a86704dbfb283f8f6`) and resolved `apps/staff-web/tests/messageParity.test.ts` keeping both `chartentries` and `availability` bundles (`b56b8f07c`).
- Hardened domain validation and message bundle (`3f3368dd0`): reject inverted/zero-length windows (`endLocal <= startLocal` via pure `HH:MM:SS` string compare, no `Date` conversion), reject `displayName.trim().length > 200`, remove unused message keys (`noResources`, `visitTypeCreated`, `resourceKindLabel`), add `invalidWindow`, `displayNameTooLong`, generic `requestFailedKept`, and `BookingRules` `en`/`ar` copy.
- Hardened `AvailabilityAdminPage.tsx` (`a288e3d29`): validate facility code format before load, add per-command/load in-flight ref guards preventing duplicate concurrent requests, add `beforeunload` unsaved-changes guard (`WEB-09`), wire `StateView.forTransportError` `onRetry`/`onReload` recovery actions, refine command error copy, and use `tokens.spacing.sm` in `ResourceListSection`.
- Registered `/admin/scheduling` in `apps/staff-web/src/app/navigation.ts` (`Administration`, `roles: ['tenant_admin']`, `en`/`ar` labels) with `navigation.test.tsx` and `routeAccess.test.tsx` coverage (`e2a2fbee8`).
- Added `features/availability/AvailabilityAdminPage.tsx` to the `WEB-09` `beforeunload` tripwire list in `apps/staff-web/tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts` (`207f8b183`).
- Fix round 1 (`3990315c3`): guarded `handleLoad` on `loadingRef.current` before mutating `facilityError`, `appliedFacility`, or `resourceDraft` (keeping the guard in `loadResourcesFor` for `handleRefresh`), and cleared `availabilityDraft.resourceCode` in `loadResourcesFor` when non-empty and absent from the loaded `items`, with 4 deterministic tests in `AvailabilityAdminPage.test.tsx`.
- Uses existing generated scheduling-admin contract types and shared request/transport/session patterns (`buildRequestDescriptor`, `send`, `TransportError`, `useActiveOrganization`, `StateView`).
- No OpenAPI, generated client, migration, or route-registry (`routes.tsx`) edits; route self-registers via `features/*/routes.ts` glob.

## Plan / review notes

- Followed brief: loaded delivery, senior-react, senior-typescript, context-optimizer, test-engineer, plan-reviewer, code-reviewer, coverage-auditor, devsecops skills.
- `plan-reviewer` (subagent ses_d50548f56ffe2oJ9abxTAYaBQF) returned `VERDICT: NO-GO` with Required gaps; addressed:
  - Duration validation aligned to backend 5-480 (not 1-1440); boundary tests added.
  - Code validation aligned to backend format (2-32 uppercase letters/digits/_/-).
  - API uses contract template path and `encodeURIComponent` for availability resource code.
  - 404 add-availability path covered (keeps draft, shows error state).
  - Overlapping availability: real API (V8 schema + SchedulingAdminService) has no overlap/unique constraint for availability windows; a 409 cannot be fabricated. UI conflict handling is covered by real 409 conflict cases (duplicate/conflict response keeps typed draft). The task's overlapping-availability scenario is covered as a conflict-path test with an explicit note; actual server acceptance of overlapping windows is an API limitation/finding.
  - Duplicate visit type conflict (real 409 from DB uniqueness) covered; draft preserved.
  - DST/local-wall-clock values submitted unchanged (asserted in request body).

## Acceptance mapping

- CLN-01: admin can define clinician/room resources, weekly availability windows in facility local wall clock, and visit types/durations; booking rules shown (overlap prevented transactionally at booking, local wall clock, visit type duration drives booking).
- ADM-01: tenant-scoped scheduling administration screen under `/admin/scheduling` using active organization context.
- WEB-09: loading/empty/error/forbidden/session-expired states for resource load; conflict/invalid/not-found command errors shown via `StateView`; typed drafts preserved on command failure; field validation errors shown.

## Test evidence

All checks below ran on commit `3990315c3c2e7d52e3b7acd504c086f587a49726` (after fix round 1 for the 2 Required review findings on `AvailabilityAdminPage.tsx`):

- `bash apps/staff-web/check.sh` (PASS, exit 0)
  - `gen:api:check`: `gen:api: generated client matches the contract`
  - `typecheck`: `tsc --noEmit -p tsconfig.json` (clean)
  - `lint`: `eslint . --max-warnings 0` (clean)
  - `build`: `✓ built in 246ms`; bundle budget check: `AvailabilityAdminPage-BvPE1x4o.js                    6913  ok`
  - Final lines: `Test Files  339 passed (339)` / `Tests  3729 passed (3729)` / `Duration  97.74s`
  - Coverage summary: `All files          |     100 |      100 |     100 |     100 |`
- `cd apps/staff-web && npx vitest run --coverage --coverage.reporter=text --coverage.include='src/features/availability/**' src/features/availability` (PASS, exit 0)
  - Final lines: `Test Files  5 passed (5)` / `Tests  60 passed (60)` / `Duration  4.86s`
  - Feature table: `All files | 100 | 100 | 100 | 100 |` (`AvailabilityAdminPage.tsx`, `api.ts`, `domain.ts`, `messages.ts`, `routes.ts` all 100/100/100/100)
- `cd apps/staff-web && npm run docs` (PASS, exit 0)
  - `[info] html generated at ./docs` (zero warnings; untracked `apps/staff-web/docs` removed afterward)
- `bash scripts/frontend-typecheck-check.sh origin/main` (PASS, exit 0)
  - `frontend typecheck: apps/staff-web` (`tsc --noEmit -p tsconfig.json`, `eslint . --max-warnings 0`) / `frontend typecheck: passed (or no frontend files changed)`
- Skipped locally: root workspace `npm run typecheck && npm run lint && npm run format:check` and `apps/patient-mobile` checks (missing `node_modules` in root and `apps/patient-mobile`); relying on CI.

## Coverage

- `apps/staff-web/check.sh` on `3990315c3c2e7d52e3b7acd504c086f587a49726`: `All files          |     100 |      100 |     100 |     100 |` (`Test Files  339 passed (339)`, `Tests  3729 passed (3729)`).
- Targeted coverage command (`src/features/availability/**`): `Statements 100%`, `Branches 100%`, `Functions 100%`, `Lines 100%` across `AvailabilityAdminPage.tsx`, `api.ts`, `domain.ts`, `messages.ts`, and `routes.ts` (`Test Files  5 passed (5)`, `Tests  60 passed (60)`).
- `messageParity.test.ts` (included in `check.sh` 339/339 pass): registers both `chartentries` and `availability` bundles after merging `origin/main`.
- `leaving-unsaved-changes-asks-first.test.ts` (included in `check.sh` 339/339 pass): records `features/availability/AvailabilityAdminPage.tsx` in the `WEB-09` `beforeunload` guard tripwire.
- New/changed branches and covering tests:
  - `messages.ts` key lookup / parity: `messages.test.ts` "carries every declared key..." / "keeps every label non-empty..." / "looks up a label".
  - `messages.ts` unused keys removed & `BookingRules` / validation copy (Task 3): `messages.test.ts` "drops unused keys and documents BookingRules keys and ranges".
  - `domain.ts normalizeCode/isValidCode`: `domain.test.ts` "normalizes codes..." / "validates facility/resource/visit codes..." (empty, short, long, lowercase, bad chars, valid).
  - `domain.ts isValidLocalTime`: `domain.test.ts` valid HH:MM/HH:MM:SS/trimmed and invalid 24:00/9:00/bad/empty.
  - `domain.ts parseDurationMinutes`: `domain.test.ts` 5/480/30/trimmed + 4/481/0/-1/1.5/abc/empty.
  - `domain.ts parseWeekday`: `domain.test.ts` 1/7 + 0/8/1.0/empty/x.
  - `domain.ts weekdayLabelKey`: `domain.test.ts` covers 1-7 and default 0.
  - `domain.ts validateResourceDraft` (`displayName` <= 200 / > 200, Task 3): `domain.test.ts` "validates resource drafts and reports field errors".
  - `domain.ts validateAvailabilityDraft` (`endLocal <= startLocal` via `normalizeLocalTime`, Task 3): `domain.test.ts` "validates availability drafts including time format and ordering".
  - `domain.ts validateVisitTypeDraft` / `hasErrors`: `domain.test.ts` "validates visit type drafts with duration bounds" / "detects presence of errors".
  - `api.ts listResources`: `api.test.ts` query+tenant header.
  - `api.ts createResource/createVisitType`: `api.test.ts` POST URL+idempotency+body.
  - `api.ts addAvailability`: `api.test.ts` encoded path param + body.
  - `api.ts error propagation`: `api.test.ts` rejects with TransportError.
  - `AvailabilityAdminPage.tsx` load empty / invalid code blocked (Task 4): "blocks list/load when facility code is empty" / "blocks load when facility code format is invalid".
  - `AvailabilityAdminPage.tsx` loading->empty: "shows loading then empty resources state".
  - `AvailabilityAdminPage.tsx` list error+retry: "shows server error state..." (retry click).
  - `AvailabilityAdminPage.tsx` 403/401: "shows forbidden..." / "shows session-expired...".
  - `AvailabilityAdminPage.tsx` create resource success + refresh: "creates a resource and refreshes the facility list".
  - `AvailabilityAdminPage.tsx` create resource 409 preserves draft: "keeps typed draft when create resource conflicts (409)".
  - `AvailabilityAdminPage.tsx` add availability DST local unchanged: "adds availability on DST-week local wall clock..." asserts body `{weekday:7,startLocal:'02:30',endLocal:'03:30'}`.
  - `AvailabilityAdminPage.tsx` overlap/conflict 409 keeps draft: "overlapping availability conflict (409) keeps typed draft values".
  - `AvailabilityAdminPage.tsx` availability 422 keeps draft: "availability 422 invalid request keeps draft...".
  - `AvailabilityAdminPage.tsx` availability 404 keeps draft: "availability 404 resource not found keeps draft...".
  - `AvailabilityAdminPage.tsx` visit type duplicate 409 keeps draft: "shows conflict for visit type already in use (duplicate code 409) and preserves form".
  - `AvailabilityAdminPage.tsx` visit type success: "creates a visit type and shows it in session list".
  - `AvailabilityAdminPage.tsx` invalid duration/weekday/time/code/inverted window/201-char display name field errors (Task 4): "shows field errors...", "rejects inverted availability window before submitting", "rejects display name longer than 200 characters before submitting".
  - `AvailabilityAdminPage.tsx` `BookingRulesSection` keys (Task 4): "documents real BookingRules configuration keys managed in /admin/config".
  - `AvailabilityAdminPage.tsx` in-flight guards on load/create/add/visit-type (Task 4): "ignores duplicate load clicks...", "ignores duplicate create resource submits...", "ignores duplicate add availability submits...", "ignores duplicate create visit type submits...".
  - `AvailabilityAdminPage.tsx` `handleLoad` early `loadingRef.current` guard before state mutation (fix round 1, `3990315c3`): "ignores load for a different facility while a load request is pending without mutating applied or draft facility" (verifies single request, `#resource-facilityCode` remains `MAIN`, and subsequent Refresh queries `facilityCode=MAIN`).
  - `AvailabilityAdminPage.tsx` `loadResourcesFor` `loadingRef.current` guard on refresh (fix round 1, `3990315c3`): "ignores refresh clicks while a load request is pending".
  - `AvailabilityAdminPage.tsx` `loadResourcesFor` stale `availabilityDraft.resourceCode` reset vs retention (fix round 1, `3990315c3`): "clears stale availability resourceCode when switching to a facility without that resource" (covers non-empty absent code reset + required validation on submit instead of posting stale code), "retains availability resourceCode when reloading a facility that still contains that resource" (covers matching code retention; empty initial `resourceCode` covered by initial load tests).
  - `AvailabilityAdminPage.tsx` `WEB-09` `beforeunload` unsaved-changes guard (Task 4): "warns on beforeunload only when a draft has unsaved changes", "warns on beforeunload when an unapplied facility, kind, or weekday draft changes".
  - `AvailabilityAdminPage.tsx` `StateView` `timeout`/`offline` + `onRetry`/`onReload` recovery + accurate error copy (Task 4): "renders timeout and offline transport errors with correlation id and retries", "reloads facility resources when Reload is clicked on a command conflict".
  - `AvailabilityAdminPage.tsx` refresh no-op before load and reload after: "refresh does nothing before load and reloads after load".
  - `AvailabilityAdminPage.tsx` invalid 422 resource keeps draft: "keeps invalid 422 response for create resource...".
  - `AvailabilityAdminPage.tsx` non-TransportError -> server error: "handles unexpected non-TransportError rejection...".
  - `AvailabilityAdminPage.tsx` missing optional fields render safely: "renders resources with missing optional fields safely".
  - `AvailabilityAdminPage.tsx` errorLinks undefined error value / missing label branches: "skips undefined error values and missing labels".
  - `navigation.ts` `/admin/scheduling` `tenant_admin` rail entry & `en`/`ar` labels (Task 5): `src/app/navigation.test.tsx`, `src/app/routeAccess.test.tsx` ("returns the roles declared by the navigation entry for a route", "registers /admin/scheduling for tenant_admin only", "labels the new entries in English and Arabic").
  - `routes.ts`: `routes.test.ts` exports `/admin/scheduling`.

## Review verdicts

- code-reviewer: GO (prior PR #2141 run ses_d502d298cffecdQWBSIxNQJlxx before Tasks 3–5; previous aria-invalid/aria-describedby issue confirmed fixed; no Critical/Required findings, Optional only)
- coverage-auditor: GO (prior PR #2141 run ses_d502d298cffdIuHEO0W24UXNQ6 before Tasks 3–5; all 3 prior Required findings resolved; no remaining Critical/Required)
- devsecops: GO (prior PR #2141 run ses_d504075fcffdTIG9oXaxjwDvvD before Tasks 3–5; no PHI/secrets/logging, tenant header on all requests, idempotency on POSTs, CSRF via shared transport, no raw response rendering, no new deps)
- qa-reviewer: GO (prior PR #2141 run ses_d502d298bffe10Db4BRZ25yseb before Tasks 3–5; no blocking product defect; overlap-enforcement is an API limitation out of scope and already documented)

Note: The verdicts above apply to the prior PR #2141 implementation run (pre-`207f8b183f90660034af4aefe78e4489dc1522ca`). Re-review of fix round 1 (`3990315c3c2e7d52e3b7acd504c086f587a49726`) and prior Tasks 3–5 / `leaving-unsaved-changes-asks-first.test.ts` is pending.

Historical (not required): plan-reviewer initial NO-GO (ses_d50548f56ffe2oJ9abxTAYaBQF) addressed in code.

## Findings

- plan-reviewer (ses_d50548f56ffe2oJ9abxTAYaBQF, NO-GO): duration must be 5-480; code format 2-32 uppercase; no fabricated 409 for overlapping availability because V8 has no overlap constraint; 404 availability path needed; encode path param; tests first. Addressed.
- Overlapping availability windows: V8 `resource_availability` has no overlap/unique constraint and `SchedulingAdminService.addAvailability` inserts without overlap check, so overlapping windows are currently accepted by API (real behavior). UI submits values unchanged and handles responses; conflict-path draft preservation covered. Server-side overlap guard is a backend gap (out of scope; tracked separately per Decision 3).
- Fix round 1 (`3990315c3`): resolved the two review findings on `AvailabilityAdminPage.tsx` (early `loadingRef.current` return in `handleLoad` before state mutations; clearing `availabilityDraft.resourceCode` in `loadResourcesFor` when non-empty and absent from `items`).
- `apps/staff-web/tests/messageParity.test.ts` conflict with `origin/main` (`chartentries` bundle from PR #2140): resolved in merge commit `b56b8f07c` keeping both `chartentries` and `availability`.

## Lessons for workers

- For staff-web FormField with `exactOptionalPropertyTypes`, do not pass `error={undefined}`; conditionally spread the prop.
- Do not fabricate conflict tests for behaviors the API does not enforce; confirm schema/service behavior first.
- Adding a new `features/*/messages.ts` currently requires updating `apps/staff-web/tests/messageParity.test.ts` (hardcoded registry).
- Adding a `beforeunload` guard in a `*Page.tsx` also requires updating the `WEB-09` tripwire list in `apps/staff-web/tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts`.
- Fire `fireEvent.change` can set invalid select values to exercise validation branches that normal UI cannot reach.
