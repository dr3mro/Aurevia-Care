# START-220 · Staff web: edge-case test for `scheduling/BookingForm`

PR #2054, tested branch tip 69754284eb65ec666d9084abae5393e25d32d457.

Task: START-220

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added edge-case tests for `scheduling/BookingForm` (WEB-09, UX-01) in a new test-only file. Covered long Latin+Arabic mixed values in every field (render + submit payload), Arabic RTL layout/labels, and double-click submit sending one booking request. No production source changed.

## Affected requirements
- WEB-09 (resilient/clear booking form states; edge-case coverage for existing behavior)
- UX-01 (Arabic/RTL labels/layout; long/mixed-script text in fields)

## Risk class
Routine (test-only, scoped to one new staff-web test file).

## Review owner
- plan-reviewer (plan)
- code-reviewer
- coverage-auditor
- devsecops

## Data changes
None.

## Authorization boundaries and audit events
None. No API/auth/audit code changed; test uses existing synthetic fixtures only.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: b892b3a293ef41a8b37a338a6acebb788b076221

Commands run (from /__w/Aurevia-Care/Aurevia-Care):
- `git rev-parse HEAD` (captured tested revision) -> `b892b3a293ef41a8b37a338a6acebb788b076221`
- `npx vitest run src/features/scheduling/BookingForm.edge.test.tsx` (apps/staff-web) -> `Test Files  1 passed (1)` / `Tests  3 passed (3)`
- `bash apps/staff-web/check.sh` -> exit 0. Final lines:
  - `Test Files  312 passed (312)`
  - `Tests  3395 passed (3395)`
  - `No files with missing coverage.`
  - `286 files fully covered.`
  - `Statements   : 100% ( 5784/5784 )`
  - `Branches     : 100% ( 2900/2900 )`
  - `Functions    : 100% ( 1910/1910 )`
  - `Lines        : 100% ( 5557/5557 )`

Entry point to test trace: `BookingForm.tsx` (form submit/ready/clear behavior) -> `BookingForm.edge.test.tsx` exercises render, field entry, submit, and double-click via the real component with I18n/Theme providers.

## Coverage
No production source changed; new edge test file only (`apps/staff-web/src/features/scheduling/BookingForm.edge.test.tsx`). Staff-web full coverage remained 100% (see Test evidence).

New/changed branches in production code: none.
Test cases added (all map to existing BookingForm behavior):
- Long Latin+Arabic mixed text in every field (facilityCode, patientId, visitType, resourceId, scheduledAt) renders via controlled inputs and submits verbatim -> `submits very long Latin and Arabic mixed values in every field verbatim`.
- Arabic locale RTL layout and Arabic labels/form name render -> `renders the booking form in RTL with Arabic labels in Arabic locale`.
- Double-click submit sends one booking request (first submit clears resource/start so ready becomes false on re-render) -> `sends one booking request when submit is double-clicked`.

## Clinical and architecture review
Not required (routine test-only change; no clinical workflow/data contract change).

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Plan-reviewer (Required, resolved): double-click case must be observed-behavior-first because same closure could fire twice; test was run and observed to pass (`toHaveBeenCalledTimes(1)`) with RTL fireEvent flushing re-render between clicks, so assertion matches current behavior. No source change.
- Scope kept to the single new test file; no existing tests, source, deps, or configs changed.

## Lessons for workers
- For React state-clearing submit guards, a double `fireEvent.click` may observe one call because RTL/act flushes the re-render between clicks; confirm by running the case before asserting "one request" and record the observed behavior.

## Why this is not finished
Not applicable / cannot be asserted on current `BookingForm.tsx` behavior (no source change made; cases left out per task):
- "Response arrives after the page was closed (no warning, no state update)": BookingForm has no async/fetch/response lifecycle or unmount warning/state-update path; there is no observable response to deliver after close.
- "401, 403, 409 and 500 responses show the matching state with words and not only colour": BookingForm renders no API response/error states (no fetch, no status handling, no error UI). Existing conflict hint is local validation only.
- "Focus returns to the control that opened a dialog": BookingForm has no dialog and no focus-management/opening control.

All requested cases that map to existing behavior were asserted and passing.
