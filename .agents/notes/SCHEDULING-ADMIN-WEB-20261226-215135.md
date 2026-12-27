# SCHEDULING-ADMIN-WEB — Staff web: manage resources, availability and visit types

Tested revision: 407f8481823383fc21208ea152e80afb7d6f1ef7 (HEAD at test time; targeted and full staff-web checks ran on this working tree including the repair fixes below)

## Summary
- Continued from segment 3/4 work already on branch (`2dd1779cd`, `6293cff16` merge). Existing availability feature code was present; fixed domain/page API mismatches (domain validation keys vs form field keys, send() body shape, Form/FormField props) and refactored page into smaller sections to satisfy strict lint.
- Added/kept `/admin/scheduling` route (feature-owned `routes.ts`, auto-registered by app route glob) for clinicians/rooms, weekly availability in facility local time, visit types/durations, and booking rules supported by the published scheduling API.
- Task explicitly requires tests for daylight-saving weeks, overlapping availability, and a visit type already in use.
- Repair (this pass): fixed gate/review findings. (1) DevSecOps Required: added `/admin/scheduling` navigation entry in `apps/staff-web/src/app/navigation.ts` (`admin-scheduling`, Administration, `tenant_admin`, en/ar `Scheduling setup`/`إعداد الجدولة`) and route-access tests in `apps/staff-web/src/app/routeAccess.test.tsx` plus updated `apps/staff-web/src/app/navigation.test.tsx` (closes shell URL-paste bypass). (2) Coverage Required: added `validateAvailabilityDraft` start-valid/end-invalid domain test; removed redundant `parseDurationMinutes` `Number.isInteger` guard (Infinity already rejected by `> 480`) and added oversized-digit test; normalized stored visit type on create (`code`/`durationMinutes` always set from validated draft fallback) and strengthened fallback/duplicate list assertions.

## Acceptance mapping
- CLN-01 / ADM-01: `SchedulingAdminPage` provides facility-scoped resource creation (clinician/room), resource listing via real `GET /api/v1/scheduling/resources?facilityCode=...`, weekly availability creation via `POST /api/v1/scheduling/resources/{code}/availability`, and visit type creation via `POST /api/v1/scheduling/visit-types`. Route: `/admin/scheduling` (shell-gated to `tenant_admin` via navigation entry).
- WEB-09: uses shared request descriptors (`buildRequestDescriptor`), `send()` transport, typed `TransportError` handling, `ApiPage` loading/error/empty states, field validation summary, and no PHI/secret logging.
- DST/local time: page shows facility time zone and DST-safe local-wall-clock note; availability form accepts HH:MM local times and stores/displays local wall-clock windows unchanged.
- Booking rules shown are only API-supported rules (duration 5-480, ISO weekday weekly window, end after start, facility local time).

## Files changed (scope + required security-fix touch)
- apps/staff-web/src/features/availability/SchedulingAdminPage.tsx
- apps/staff-web/src/features/availability/SchedulingAdminPage.test.tsx
- apps/staff-web/src/features/availability/api.ts
- apps/staff-web/src/features/availability/api.test.ts
- apps/staff-web/src/features/availability/domain.ts
- apps/staff-web/src/features/availability/domain.test.ts
- apps/staff-web/src/features/availability/messages.ts
- apps/staff-web/src/features/availability/messages.test.ts
- apps/staff-web/src/features/availability/routes.ts
- apps/staff-web/src/features/availability/routes.test.tsx
- apps/staff-web/src/app/navigation.ts (devsecops role-gating fix)
- apps/staff-web/src/app/navigation.test.tsx (updated for new admin nav item)
- apps/staff-web/src/app/routeAccess.test.tsx (route-access coverage for /admin/scheduling)
- apps/staff-web/tests/messageParity.test.ts (registered new `features/availability/messages.ts` bundle)
- .agents/notes/SCHEDULING-ADMIN-WEB-20261226-215135.md

## Test evidence
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/availability --coverage --coverage.include='src/features/availability/**' --coverage.reporter=text`
  - Final lines:
    - `Test Files  5 passed (5)`
    - `Tests  62 passed (62)`
    - `Statements   : 100% ( 249/249 )`
    - `Branches     : 100% ( 133/133 )`
    - `Functions    : 100% ( 76/76 )`
    - `Lines        : 100% ( 238/238 )`

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run typecheck`
  - Final lines:
    - `> aurevia-staff-web@0.1.0 typecheck`
    - `> tsc --noEmit -p tsconfig.json`
    - (exit 0)

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run lint`
  - Final lines:
    - `> aurevia-staff-web@0.1.0 lint`
    - `> eslint . --max-warnings 0`
    - (exit 0)

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run gen:api:check`
  - Final lines:
    - `gen:api: generated client matches the contract`

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run build && node scripts/check-bundle-size.mjs`
  - Final lines:
    - `dist/assets/SchedulingAdminPage-C7tRCuZT.js   24.58 kB │ gzip:  6.89 kB`
    - `✓ built in 192ms`
    - bundle-size check: ok (exit 0)

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/app/routeAccess.test.tsx src/app/navigation.test.ts`
  - Final lines:
    - `Test Files  2 passed (2)`
    - `Tests  83 passed (83)`

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run tests/messageParity.test.ts`
  - Final lines:
    - `Test Files  1 passed (1)`
    - `Tests  12 passed (12)`

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run test:coverage` (full staff-web gate component; equivalent to check.sh coverage step)
  - Final lines:
    - `Test Files  355 passed (355)`
    - `Tests  4058 passed (4058)`
    - `Statements   : 100% ( 8351/8351 )`
    - `Branches     : 100% ( 4628/4628 )`
    - `Functions    : 100% ( 2687/2687 )`
    - `Lines        : 100% ( 7945/7945 )`

## Coverage
- Command: `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/availability --coverage --coverage.include='src/features/availability/**' --coverage.reporter=text`
- Result: 100% statements/branches/functions/lines for `src/features/availability/**` (5 files, 62 tests). Summary: Statements 100% (249/249), Branches 100% (133/133), Functions 100% (76/76), Lines 100% (238/238).
- Branch mapping (new/changed):
  - `SchedulingAdminPage.tsx` handleCreateVisitType `created.durationMinutes ?? Number(visitTypeDraft.durationMinutes.trim())` (API returns durationMinutes) -> `creates a visit type and shows it in the session list` asserts created duration 30.
  - `SchedulingAdminPage.tsx` handleCreateVisitType same nullish (API omits durationMinutes, fallback to validated draft) -> `uses fallback values when create responses omit fields` asserts notice + list item `CONSULT` / `15`.
  - `SchedulingAdminPage.tsx` handleCreateVisitType `created.code ?? normalizeCode(...)` / dedupe filter -> `replaces duplicate visit type code in session list` asserts exactly one FOLLOW_UP list item with 30.
  - domain `validateResourceDraft` invalid facility/code/displayName branches -> `domain.test.ts` rejects invalid resource fields / rejects long display name.
  - domain `parseDurationMinutes` invalid/edge branches (empty/non-number/bounds/oversized Infinity/valid) -> `domain.test.ts` parses valid durations and rejects invalid ones (includes `9`.repeat(400)).
  - domain `validateVisitTypeDraft` invalid code/duration -> `domain.test.ts` validates visit type draft.
  - domain `parseWeekday` valid/invalid -> `domain.test.ts` parses weekdays.
  - domain `isValidLocalTime` valid/invalid patterns -> `domain.test.ts` validates local time format.
  - domain `isEndAfterStart` true/false/equal -> `domain.test.ts` compares end after start.
  - domain `validateAvailabilityDraft` invalid weekday/start/end/order, and start-valid/end-invalid (no window-order) -> `domain.test.ts` validates availability draft / catches order / start-valid end-invalid case.
  - api `asSchedulingTransportError` pass-through vs wrap -> `api.test.ts`.
  - api `createVisitType` invalid duration guard -> `api.test.ts` rejects invalid visit type duration defensively.
  - api `addResourceAvailability` invalid weekday guard -> `api.test.ts` rejects invalid availability weekday defensively.
  - page facility lookup success/no match/failure/no-code/code-present/blank code -> page tests.
  - page resource list load/empty/error -> page tests.
  - page create resource success/conflict/no-code/fallback code -> page tests.
  - page create room resource kind select room/clinician branch -> `creates a room resource...` test.
  - page visit type conflict (already in use) and no-code error and fallback values -> page tests.
  - page availability overlap conflict (API) -> `reports overlapping availability conflict from the API`.
  - page DST/local-time display and unchanged wall-clock values -> DST test and availability add test.
  - page availability invalid weekday/start/end/order/no selected resource -> page tests.
  - page weekdayLabel fallback for unexpected API weekday -> `renders an unexpected weekday value defensively`.
  - routes lazy import -> `routes.test.tsx` renders lazy component.
  - messages parity/drift and lookups -> `messages.test.ts`.

## Findings
- DevSecOps required fix applied: `/admin/scheduling` was reachable by direct URL without shell role gate because navigation had no entry. Fixed by adding tenant_admin navigation entry and route-access tests.
- Coverage-auditor required fixes applied: added start-valid/end-invalid domain case; removed redundant `Number.isInteger` guard; normalized stored visit type and strengthened fallback/duplicate assertions.
- Existing segment code had mismatches with real staff-web APIs (Form required label/submitLabel, FormField no hint and exactOptional error prop handling, send() takes descriptor only and body is on descriptor). Fixed to match project patterns.
- `tests/messageParity.test.ts` keeps a fixed registry of bilingual bundle files. Added `features/availability/messages.ts` to its source list/imports/bundle registry (correctness fix, not a threshold/exclusion change).

## Review verdicts
- aurevia-code-reviewer: GO
- aurevia-coverage-auditor: GO
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO
