# START-212 · Staff web: edge-case test for `chart/DocumentList`

PR #2045, tested branch tip d786fb68aa18aceef52c466aa3dfbec588fe97fe.

Task: START-212

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add edge-case tests for `apps/staff-web/src/features/chart/DocumentList.tsx` (WEB-09, UX-01) covering long/mixed-script and RTL rendering across compact and expanded layouts. No production source changed.

## Affected requirements

- WEB-09 (resilient screens / defined states; component renders table and compact card layouts, empty state already covered)
- UX-01 (English and Arabic, RTL direction, mixed-script clinical text)

## Risk class

Routine (new test-only file; no production code, no contract, no migration).

## Review owner

orca (worker) with read-only reviewers: plan-reviewer, code-reviewer, coverage-auditor, devsecops.

## Data changes

None.

## Authorization boundaries and audit events

None. Component is a pure display component; no auth/audit behavior.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: ff154630896547aaf5637bebda8ad717ba1fefdb

Base sync:
- `git merge --no-edit origin/main` -> `Already up to date.`

Targeted test (red/green confirmation on the new test file):
- `cd apps/staff-web && npx vitest run src/features/chart/DocumentList.edge.test.tsx`
  - Final lines: `Test Files  1 passed (1)` / `Tests  4 passed (4)`
- After adding compact empty-state test (coverage-auditor Required finding): `npx vitest run src/features/chart/DocumentList.edge.test.tsx`
  - Final lines: `Test Files  1 passed (1)` / `Tests  5 passed (5)`

Full staff-web gate (required):
- `bash apps/staff-web/check.sh` (EXIT:0)
  - gen:api: `generated client matches the contract`
  - typecheck: `tsc --noEmit -p tsconfig.json` (exit 0, no errors)
  - lint: `eslint . --max-warnings 0` (exit 0)
  - build: `tsc --noEmit -p tsconfig.json && vite build` (exit 0)
  - tests: `Test Files  299 passed (299)` / `Tests  3318 passed (3318)`
  - coverage summary: `Statements 100% (5784/5784)`, `Branches 100% (2900/2900)`, `Functions 100% (1910/1910)`, `Lines 100% (5557/5557)`; `No files with missing coverage. 286 files fully covered.`

## Coverage

Coverage command: `bash apps/staff-web/check.sh` (includes Vitest with 100% thresholds per `apps/staff-web/vite.config.ts`).
Result: PASS (EXIT:0). `Statements 100% (5784/5784)`, `Branches 100% (2900/2900)`, `Functions 100% (1910/1910)`, `Lines 100% (5557/5557)`. `No files with missing coverage. 286 files fully covered.`

Changed source files: none (test-only change; `DocumentList.tsx` unchanged).
New/changed branches in production: none.

New test coverage (each case and what it proves):
- `renders long Arabic/mixed-script text in every displayed field` (expanded table) — covers expanded table branch rendering of long/mixed-script `title`, `checksum`, `linkedTo`, `version`, `kind`, `language` label, `rotation`, live status, voided status with long reason; covers void-disabled (voided) and void-enabled (live) button states; covers rotate/void callback wiring and called-with id.
- `renders Arabic locale RTL labels and local mixed-script title` (expanded table) — covers Arabic locale `dir=rtl`, Arabic table/list label, `titleLocal` selection when locale is `ar`, Arabic void status/reason rendering, Arabic action labels.
- `shows the empty state without a table` (compact cards) — covers compact empty-state branch (`documents.length === 0` in compact layout) rendering list + `noEntries` and no table.
- `renders long Arabic/mixed-script text in every displayed field` (compact cards) — covers compact layout branch (`useBreakpoint()==='compact'`) with same field rendering, no-table/list rendering, void-disabled/enabled, rotate/void callbacks.
- `renders Arabic locale RTL labels and local mixed-script title` (compact cards) — covers compact RTL/Arabic locale path, local title selection, Arabic labels/status.

## Clinical and architecture review

Not required (no signed clinical data, no cross-org sharing, no patient association, no prescribing, no critical results; synthetic display-only test).

## Review verdicts

- plan-reviewer: GO (after addressing Required gaps: unique per-doc values, explicit live/voided button targeting by index; re-reviewed)
- code-reviewer: GO
- coverage-auditor: GO (after adding compact empty-state test for DocumentList.tsx:109-110)
- devsecops: GO
- aurevia-qa-reviewer: GO — independent verification (2026-12-18): test-only change, no production source modified (git status clean; HEAD 28f6fce, tested revision ff154630 ancestor). Re-ran `cd apps/staff-web && npx vitest run src/features/chart/DocumentList.edge.test.tsx` → `Test Files 1 passed (1), Tests 5 passed (5)`. Verified scope: single new file `apps/staff-web/src/features/chart/DocumentList.edge.test.tsx` (no source/dependency changes). Acceptance matrix: (1) long Arabic/mixed-script text in every displayed field (title, kind, version, language, checksum, linkedTo, rotation, status/reason) — PASS expanded+compact; (2) RTL layout (`dir=rtl`) with Arabic labels and local title selection — PASS expanded+compact; (3) voided button disabled / live enabled, rotate+void callbacks wired with correct id — PASS; (4) compact empty state renders list+noEntries, no table — PASS. Non-applicable task cases (double-click submit dedupe, post-unmount async response, 401/403/409/500 error states, dialog focus return) correctly documented as not applicable because DocumentList is a pure display component with no submit/network/async/dialog behavior; no fabricated assertions. No defects found. No secrets/PHI. Coverage: 100% reported in prior gate (286 files fully covered, 0 missing).

## Findings

- `DocumentList` is a pure display component (props in, buttons emit callbacks). It has no submit/network/dialog/async state, no 401/403/409/500 handling, and no focus-management logic. The task's requested cases for those behaviors are not applicable to this component (see "Why this is not finished").
- Existing `components.test.tsx` already covered basic table rendering, empty state, Arabic title, and void/rotate callbacks; this edge test adds long/mixed-script values across every displayed field and the compact card branch with RTL.

## Lessons for workers

- For chart component edge tests, copy the `installMatchMedia`/`wrap`/`must` pattern from `apps/staff-web/src/features/admin/AuditEventList.edge.test.tsx`; stub `matchMedia` explicitly per layout so compact/expanded branches are deterministic.
- When a task lists generic edge cases (submit dedupe, 401/500, dialog focus return), confirm the component actually owns that behavior before asserting it; document non-applicable cases explicitly instead of fabricating.

## Why this is not finished

Not applicable / cannot be asserted because the component does not implement these behaviors (no production code change allowed by scope; asserting them would be fabricated):
- "A double click on submit sends one request" — `DocumentList` has no submit/request; `onRotate`/`onVoid` are plain click handlers invoked once per click (two clicks = two calls). No dedupe logic exists in the component.
- "The response arrives after the page was closed (no warning, no state update)" — no async/fetch/state update in component.
- "401, 403, 409 and 500 responses show the matching state with words and not only colour" — no network/error states rendered by this component.
- "Focus returns to the control that opened a dialog" — no dialog/open-control in this component.

All other requested edge cases that map to real DocumentList behavior (long/mixed-script text in every displayed field, RTL layout in expanded and compact layouts, void disabled state, callback wiring) are covered by the new test.
