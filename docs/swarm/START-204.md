# START-204 · Staff web: edge-case test for `admin/AuditEventList`

PR #2035, tested branch tip 3ff581e9acb26d625260c87c57a22ae49bfe68db.

Task: START-204

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

Tested revision: 5fc82d2dcbe752ef5aaaa49e8773fcb63ecc5893

## Summary
- Added `apps/staff-web/src/features/admin/AuditEventList.edge.test.tsx` (test-only) covering AuditEventList edge cases that the component supports today: long Arabic/mixed-script values in every string field, Arabic/RTL locale rendering, outcome word labels+glyphs for all four outcomes (words not only colour), keyboard-focus UTC instant hint show/hide (including unknown instant), and neutral empty-state in both table and compact card layouts.
- No production source, existing test, dependency, config, or tracker file changed.

## Affected requirements
- WEB-09 (resilient screen states / audit list renders safely with long/mixed content and defined empty state)
- UX-01 (English/Arabic, RTL direction, mixed-script clinical/admin text remains visible)

## Risk class
- Routine (new test only; no production or contract change).

## Review owner
- senior-react / senior-typescript (test-only staff-web admin component).

## Data changes
- none

## Authorization boundaries and audit events
- none (no API/route/auth/audit emission change; component renders synthetic fixtures only).

## Migration and rollout considerations
- none

## Test evidence
- `cd /__w/Aurevia-Care/Aurevia-Care && git rev-parse HEAD` => `5fc82d2dcbe752ef5aaaa49e8773fcb63ecc5893`
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (includes `gen:api:check`, `tsc --noEmit -p tsconfig.json`, lint, build, bundle budget, vitest coverage). Final lines:
  - `gen:api: generated client matches the contract`
  - `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json` (exit 0, no errors)
  - `Test Files  297 passed (297)`
  - `Tests  3306 passed (3306)`
  - `No files with missing coverage.`
  - `286 files fully covered.`
  - `Statements   : 100% ( 5784/5784 )`
  - `Branches     : 100% ( 2900/2900 )`
  - `Functions    : 100% ( 1910/1910 )`
  - `Lines        : 100% ( 5557/5557 )`
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run typecheck` (clean rerun for explicit typecheck evidence). Final lines:
  - `> aurevia-staff-web@0.1.0 typecheck`
  - `> tsc --noEmit -p tsconfig.json`
  - (exit 0)
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (rerun after coverage-auditor fix: compact DENIED+SUCCESS outcome-tone coverage + lint split). Final lines:
  - `Test Files  297 passed (297)`
  - `Tests  3306 passed (3306)`
  - `No files with missing coverage.`
  - `286 files fully covered.`
  - `Statements   : 100% ( 5784/5784 )`
  - `Branches     : 100% ( 2900/2900 )`
  - `Functions    : 100% ( 1910/1910 )`
  - `Lines        : 100% ( 5557/5557 )`

## Coverage
- Command: `bash apps/staff-web/check.sh` (staff-web gate: typecheck + lint + build + bundle budget + Vitest coverage).
- Result: 100% statements/branches/functions/lines; no files with missing coverage (286 files fully covered).
- Production code changed: none (no new/changed production branches). `AuditEventList.tsx` remains covered at 100%.
- New test-only assertions/branches exercised by `AuditEventList.edge.test.tsx`:
  - Long Arabic/mixed-script values render in all string fields (actor/purpose/scope/correlationId/action/resourceId) in table layout -> `renders very long Arabic/mixed-script text in every string field`.
  - Arabic locale sets RTL and renders Arabic labels while preserving mixed-script values -> `renders Arabic locale with RTL direction and Arabic labels`.
  - All four outcomes render word labels + glyphs (SUCCESS/DENIED/NOT_FOUND/CONFLICT) -> `shows word labels and glyphs for every outcome, not color only`.
  - `renderInstant` focused true/false (keyboard focus shows UTC hint, blur hides it) and empty `occurredAt` unknown branch -> `reveals UTC instant on keyboard focus and hides it on blur`.
  - Empty chain neutral state (no tamper claim) in table layout -> `shows neutral no-events state without a tamper claim`.
  - Compact card layout populated branch (`useBreakpoint() === 'compact'`, `AuditCardList`/`cardFields`) including UTC focus hint and both outcome-tone sides in cardFields (DENIED false branch, SUCCESS true branch at `AuditEventList.tsx:106`) -> `renders the compact card layout with long mixed-script values and UTC focus hint`.
  - Compact card layout empty branch -> `shows neutral empty state in compact card layout`.

## Clinical and architecture review
- none (no clinical workflow, signed data, cross-org sharing, prescribing, or critical-result change; synthetic data only).

## Review verdicts
- plan-reviewer: NO-GO (initial plan) -> gaps addressed (added compact/card layout coverage; explicit notes structure and scoped Why-not-finished).
- code-reviewer: GO
- coverage-auditor: GO (after fix for compact cardFields outcome-tone both branches covered)
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- `AuditEventList` is a synchronous presentational component (no submit, no fetch, no dialog, no HTTP error handling). The task's requested submit/double-click, async unmounted response, HTTP 401/403/409/500 state mapping, and dialog-focus-return cases are not behaviors of this component; they belong to `AuditPage`/`ApiPage`/`useApi`/`StateViews`.
- The compact card layout branch was not exercised by existing admin component tests; added deterministic `matchMedia` stubbing for compact coverage.
- Coverage auditor identified compact cardFields outcome-tone false branch (`AuditEventList.tsx:106`) not covered by initial compact test; fixed by rendering both DENIED and SUCCESS outcomes in compact layout.
- No production defects found in `AuditEventList.tsx`; no source changes made.

## Lessons for workers
- For staff-web edge-case tests, check `useBreakpoint()` branches: jsdom defaults can hide compact/card layout code paths unless `matchMedia` is stubbed (see ResultsScreen tests for the pattern).
- Map requested edge cases to the component that actually owns the behavior before asserting; list non-owned cases explicitly as not applicable with owner instead of fabricating tests.

## Why this is not finished
- Not applicable to `AuditEventList` (synchronous render component; no submit/fetch/dialog/HTTP-state handling). Owner noted for each:
  - "Double click on submit sends one request" — not applicable: `AuditEventList.tsx` has no submit button or request path. Owned by `AuditPage` filter form/submit flow (`apps/staff-web/src/features/admin/AuditPage.tsx`, `ApiPage`/`useApi`).
  - "Response arrives after page was closed (no warning, no state update)" — not applicable: `AuditEventList.tsx` renders synchronously from props and performs no async fetch/state update. Owned by `AuditPage`/`ApiPage`/`useApi` async loading lifecycle.
  - "401, 403, 409 and 500 responses show the matching state with words and not only colour" — not applicable: HTTP/session/conflict/error states are rendered by `ApiPage`/`StateViews` (`apps/staff-web/src/components/StateViews.tsx`), not by `AuditEventList`. `AuditEventList` only receives already-loaded events.
  - "Focus returns to the control that opened a dialog" — not applicable: `AuditEventList.tsx` has no dialog or open/close dialog control. No dialog behavior exists in this component.
- These cases were not asserted to avoid fabricated behavior (task instruction: "Only assert behaviour the page has today"). No source/config changes were made.
