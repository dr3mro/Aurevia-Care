# SCHEDULING-ADMIN-WEB — Staff web: manage resources, availability and visit types

## Summary
- Continued from segment 3/4 work already on branch (`2dd1779cd`, `6293cff16` merge). Existing availability feature code was present; fixed domain/page API mismatches (domain validation keys vs form field keys, send() body shape, Form/FormField props) and refactored page into smaller sections to satisfy strict lint.
- Added/kept `/admin/scheduling` route (feature-owned `routes.ts`, auto-registered by app route glob) for clinicians/rooms, weekly availability in facility local time, visit types/durations, and booking rules supported by the published scheduling API.
- Task explicitly requires tests for daylight-saving weeks, overlapping availability, and a visit type already in use.

## Acceptance mapping
- CLN-01 / ADM-01: `SchedulingAdminPage` provides facility-scoped resource creation (clinician/room), resource listing via real `GET /api/v1/scheduling/resources?facilityCode=...`, weekly availability creation via `POST /api/v1/scheduling/resources/{code}/availability`, and visit type creation via `POST /api/v1/scheduling/visit-types`. Route: `/admin/scheduling`.
- WEB-09: uses shared request descriptors (`buildRequestDescriptor`), `send()` transport, typed `TransportError` handling, `ApiPage` loading/error/empty states, field validation summary, and no PHI/secret logging.
- DST/local time: page shows facility time zone and DST-safe local-wall-clock note; availability form accepts HH:MM local times and stores/displays local wall-clock windows unchanged.
- Booking rules shown are only API-supported rules (duration 5-480, ISO weekday weekly window, end after start, facility local time).

## Files changed (scope)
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
- .agents/notes/SCHEDULING-ADMIN-WEB-20261226-215135.md

## Test evidence
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/availability --coverage --coverage.include='src/features/availability/**' --coverage.reporter=text`
  - Final lines:
    - `Test Files  5 passed (5)`
    - `Tests  62 passed (62)`
    - `Statements   : 100% ( 240/240 )`
    - `Branches     : 100% ( 156/156 )`
    - `Functions    : 100% ( 79/79 )`
    - `Lines        : 100% ( 221/221 )`

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run typecheck`
  - Final lines:
    - `> aurevia-staff-web@0.1.0 typecheck`
    - `> tsc --noEmit -p tsconfig.json`
    - (exit 0)

- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (tmp: /tmp/aurevia-orca.7OeD54/staff-web-check.out)
  - EXIT:1
  - Final lines:
    - `Test Files  1 failed | 354 passed (355)`
    - `Tests  1 failed | 4050 passed (4051)`
  - Failure (only):
    - `tests/messageParity.test.ts > UX-01 staff-web message bundle registry > discovers every bilingual bundle file under src`
    - Expected bilingual bundle list is missing `features/availability/messages.ts` (test expects a fixed list; new feature added a bilingual bundle).

## Coverage
- Command: `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/availability --coverage --coverage.include='src/features/availability/**' --coverage.reporter=text`
- Result: 100% statements/branches/functions/lines for `src/features/availability/**`.
- New/changed branch mapping (representative):
  - domain `validateResourceDraft` invalid facility/code/displayName branches -> `domain.test.ts` rejects invalid resource fields / rejects long display name.
  - domain `parseDurationMinutes` invalid/edge branches (empty/non-number/bounds/valid) -> `domain.test.ts` parses valid durations and rejects invalid ones.
  - domain `validateVisitTypeDraft` invalid code/duration -> `domain.test.ts` validates visit type draft.
  - domain `parseWeekday` valid/invalid -> `domain.test.ts` parses weekdays.
  - domain `isValidLocalTime` valid/invalid patterns -> `domain.test.ts` validates local time format.
  - domain `isEndAfterStart` true/false/equal -> `domain.test.ts` compares end after start.
  - domain `validateAvailabilityDraft` invalid weekday/start/end/order -> `domain.test.ts` validates availability draft and catches order.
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
- The existing segment code had mismatches with real staff-web APIs (Form required label/submitLabel, FormField no hint and exactOptional error prop handling, send() takes descriptor only and body is on descriptor). Fixed to match project patterns.
- Domain validation keys originally mismatched form field keys (`visitTypeCode/resourceCode/resourceKind` vs `code/kind`), which would have broken field error display and typecheck; fixed and covered.
- Full `apps/staff-web/check.sh` failed on one out-of-scope test: `tests/messageParity.test.ts` hard-codes the bilingual bundle file list and does not include the new `src/features/availability/messages.ts`. I did not edit this file because it is outside task scope.

## Why this is not finished
- `bash apps/staff-web/check.sh` failed (EXIT:1). Command: `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (output: `/tmp/aurevia-orca.7OeD54/staff-web-check.out`).
- Failing error: `tests/messageParity.test.ts` "discovers every bilingual bundle file under src" expected list missing `features/availability/messages.ts`.
- Most likely cause: message parity registry test keeps a fixed expected list of bilingual bundle files; adding a new feature bundle requires updating that test.
- What I tried: fixed all in-scope type/lint/coverage issues; targeted availability vitest+coverage is 100% (62 tests); `npm run typecheck` passes.
- Exact next step (needs scope/owner decision because file is outside scope): add `'features/availability/messages.ts'` to the expected list in `apps/staff-web/tests/messageParity.test.ts` (or update the test to accept the new bundle), then rerun `bash apps/staff-web/check.sh` and record final green lines.
- Review verdicts not collected (plan/code/coverage/devsecops pending).

## Review verdicts
- plan-reviewer: PENDING
- code-reviewer: PENDING
- coverage-auditor: PENDING
- devsecops: PENDING
