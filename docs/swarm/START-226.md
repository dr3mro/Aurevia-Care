# START-226 · Staff web: edge-case test for `system/UnsupportedBrowserPage`

PR #2060, tested branch tip 0be0e7f54611fb034c280dca01b6b148d1831b3e.

Task: START-226

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-226 — Staff web: edge-case test for `system/UnsupportedBrowserPage`

## Summary

- Added one new edge-case test file `apps/staff-web/src/features/system/UnsupportedBrowserPage.edge.test.tsx` for the unsupported-browser system page (WEB-07, WEB-09, UX-01).
- No source files, existing tests, dependencies, workflows, scripts, or task trackers were changed.
- The page is static (fixed `systemMessages`, one document-load button, no fetch/dialog/async state). Assertions cover only behavior that exists today; requested cases with no backing behavior are listed under "Why this is not finished".

## Requirement mapping

- WEB-07 / WEB-09: unsupported-client page renders a plain supported-browser/size message with one action and no clinical data; edge test confirms the single action and no form/request controls remain across breakpoints and that the document-load seam is invoked on each click (actual behavior).
- UX-01: Arabic text in every visible field renders under `ar` with `documentElement.dir==='rtl'`/`lang==='ar'`, no subtree `dir` or direction override, and logical wrapping guards (`overflow-wrap:anywhere`, `text-align:start`, `white-space:normal`, `min-inline-size:0`, no physical left/right padding/margin) so long/mixed-script text stays inside the inline space.

## Test evidence

Tested revision: 9d748517843bdfba0d2334c1d0811486615cf32d

Command:
- `bash apps/staff-web/check.sh`

Final lines:
- `gen:api: generated client matches the contract`
- `Test Files  315 passed (315)`
- `Tests  3410 passed (3410)`
- `No files with missing coverage.`
- `286 files fully covered.`
- `Statements   : 100% ( 5784/5784 )`
- `Branches     : 100% ( 2900/2900 )`
- `Functions    : 100% ( 1910/1910 )`
- `Lines        : 100% ( 5557/5557 )`

Post-review tightening (optional code-reviewer finding): added explicit no-form/textbox/link assertions in the edge test; targeted rerun:
- `npx vitest run src/features/system/UnsupportedBrowserPage.edge.test.tsx` (apps/staff-web) — `Test Files  1 passed (1)`, `Tests  3 passed (3)`

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with staff-web 100% thresholds).

Result: PASS — 100% statements/branches/functions/lines (286 files fully covered, no files with missing coverage).

New/changed production branches: none (no production source file changed; only a new test file was added under task scope).
Touched source files: none changed. `UnsupportedBrowserPage.tsx` and `SystemNotice.tsx` remain at 100% under the full staff-web coverage gate (covered by existing tests and this edge test).

## Review verdicts

- plan-reviewer: NO-GO (initial) — Required gaps addressed: restorable `window.location` stub, honest long-text note, explicit N/A requested cases, full notes/evidence sections. No source change made.
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- `UnsupportedBrowserPage` is a static notice page with no form submission, no fetch/XHR, no async state, no dialog, and no dedupe/disable guard on its single action. `assignHomeLocation(window.location)` calls `location.assign('/')` on every invocation.
- `rg` found existing system-page tests under `apps/staff-web/tests/features/system/` and `tests/responsive/...`/`tests/a11y/...`, but this is the first edge-case test colocated with the feature source for `UnsupportedBrowserPage`.
- The requested "double click on submit sends one request" case does not match current behavior: there is no request and no dedupe guard. The edge test asserts actual behavior (two `assign('/')` calls) and the mismatch is recorded as not finished.
- "Very long text in every field" cannot be injected because the page renders fixed `systemMessages` strings and scope forbids source/fixture changes. The test asserts the real Arabic/English visible fields and the wrapping/overflow guards that protect long/mixed-script content.
- QA note (non-blocking): WEB-09 is cited in the test/notes as a resilience context, but the page is primarily the WEB-07 unsupported-client plain-message path; evidence/intent is clear and no test change was made.
- QA note (non-blocking): "very long text" is guarded by asserted CSS wrapping rules, not by injected oversized runtime strings (fixed messages/scope).

## Lessons for workers

- For static system pages, inventory real behavior before asserting task-template cases (request/async/dialog/HTTP states often do not exist). Assert the real guards (wrapping, RTL, single action, no data leak) and record N/A cases explicitly.
- In jsdom tests, do not spread `window.location` (ESLint `@typescript-eslint/no-misused-spread`); replace it with a minimal restorable object containing only the seam you need.

## Why this is not finished

The following requested cases have no backing behavior in `UnsupportedBrowserPage` today; per task instructions I did not edit source and did not assert fabricated behavior:

- **Double click on submit sends one request:** actual behavior is two document-load calls (`assignHomeLocation` has no dedupe/request guard). The test asserts the real behavior (2 calls). Making it "one request" would require a source change outside this task's fix-only/test-only scope decision.
- **Response arrives after the page was closed (no warning, no state update):** no async state or request exists, so there is no post-unmount response path to exercise.
- **401, 403, 409 and 500 responses show the matching state with words and not only colour:** no fetch/response handling exists; the page renders a fixed static notice.
- **Focus returns to the control that opened a dialog:** no dialog exists on this page.
- **Very long text injected into every field:** messages are fixed constants and scope forbids source changes; the test proves Arabic/mixed-script visible fields and the real overflow/wrapping guards instead.
