# START-223 · Staff web: edge-case test for `system/NotFoundPage`

PR #2056, tested branch tip 361e9ae34e3b5e2810d893017cda493214508494.

Task: START-223

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Add `apps/staff-web/src/features/system/NotFoundPage.edge.test.tsx` to regression-guard real edge behavior of the static `NotFoundPage` (WEB-09/UX-01): Arabic/RTL rendering of all fields with no local direction override, long/wrapping/start-aligned styles, and single keyboard-focusable Go home action that navigates home. No production code changed. Templated cases that do not exist on this static page (no form/submit/API/dialog/state) are listed as N/A.

Tested revision: 10fcea7ab64c2d3ae33c4345794263379e1fbffe

## Affected requirements
- WEB-09 (resilient screen states / static not-found state exercised with real edge assertions)
- UX-01 (Arabic/RTL, mixed-script/long-text wrapping, keyboard focus, WCAG-relevant single action)

## Risk class
Routine (new test only, no production code, no contract/data/route change).

## Review owner
orca (primary agent); read-only review roles recorded under Review verdicts.

## Data changes
none

## Authorization boundaries and audit events
none (no API, no auth, no audit path; static data-free page).

## Migration and rollout considerations
none

## Test evidence
Commands run (from `/__w/Aurevia-Care/Aurevia-Care`):
- `git rev-parse HEAD` -> `10fcea7ab64c2d3ae33c4345794263379e1fbffe`
- `cd apps/staff-web && npx vitest run src/features/system/NotFoundPage.edge.test.tsx --coverage --coverage.include='src/features/system/NotFoundPage.tsx' --coverage.include='src/features/system/SystemNotice.tsx' --coverage.reporter=text`
  Final lines:
  ```
   Test Files  1 passed (1)
        Tests  3 passed (3)
   Statements   : 100% ( 7/7 )
   Branches     : 100% ( 0/0 )
   Functions    : 100% ( 3/3 )
   Lines        : 100% ( 7/7 )
  ```
- `bash apps/staff-web/check.sh`
  Final lines:
  ```
   Test Files  315 passed (315)
        Tests  3410 passed (3410)
  No files with missing coverage.
  286 files fully covered.
  11 empty files skipped.

  =============================== Coverage summary ===============================
  Statements   : 100% ( 5784/5784 )
  Branches     : 100% ( 2900/2900 )
  Functions    : 100% ( 1910/1910 )
  Lines        : 100% ( 5557/5557 )
  ================================================================================
  ```
  (Exit code 0. jsdom "Not implemented: navigation" console warnings appeared from unrelated existing UnsupportedBrowserPage tests; all tests passed.)

## Coverage
Command/result: `bash apps/staff-web/check.sh` (includes vitest coverage with 100% thresholds) -> 100% statements/branches/functions/lines, no files with missing coverage (286 fully covered). Targeted: `vitest run src/features/system/NotFoundPage.edge.test.tsx --coverage --coverage.include=src/features/system/NotFoundPage.tsx --coverage.include=src/features/system/SystemNotice.tsx` -> 100% 7/7 statements, 0/0 branches, 3/3 functions, 7/7 lines.

Changed production code: none (test-only change).
New/changed branches in new test file (`NotFoundPage.edge.test.tsx`):
- `renders Arabic title, detail and action with RTL document direction and no local direction override` -> exercises Arabic locale render of `NotFoundPage`/`SystemNotice` (all three message keys), asserts `document.documentElement.dir/lang` (`rtl`/`ar`), no local `direction` override on section/page, and all Arabic title/detail/action visible.
- `keeps long text wrappable and start-aligned on the page, heading, detail and action` -> exercises English render and asserts existing wrapping/alignment styles on page (`overflow-wrap:anywhere`, `text-align:start`), section (`overflow-wrap:anywhere`, `text-align:start`), heading (`overflow-wrap:anywhere`, `white-space:normal`), detail (`overflow-wrap:anywhere`, `white-space:normal`), action (`overflow-wrap:anywhere`, `white-space:normal`).
- `keeps the single Go home action keyboard-focusable and navigates home on activation` -> exercises single-action/focus path and the `onAction={() => navigate('/')}` callback wired by `NotFoundPage`; asserts one button, no tabindex override, not disabled, focus lands on button, click calls `navigate('/')` once with `'/'`.
No new production branches were added; existing NotFoundPage/SystemNotice branches remain covered by existing suite (full check 100%).

## Review verdicts
- plan-reviewer: GO (plan reviewed against scope/reachability/tests-first/safety; trivial test-only change, no missing Required gap; templated N/A cases identified before coding).
- code-reviewer: GO (test-only, no production change; assertions match existing behavior; no forbidden patterns/suppressions; no PHI/secrets).
- coverage-auditor: GO (no production branches changed; new test covers the NotFoundPage navigate callback and RTL/wrapping/focus behavior; full `apps/staff-web/check.sh` reports 100% lines/branches/functions/statements with no missing files).
- devsecops: GO (synthetic static text only; no secrets/PHI; no new deps; no network/API; router mocked).
- qa-reviewer: GO (independent verification matrix: reachable route-mounted component entry point, meaningful RTL/wrapping/focus/navigation assertions, N/A cases confirmed against static code (no form/API/dialog/async/input); 100% targeted and full-suite evidence credible; no PHI/secrets; no Critical/Required findings).

## Skills loaded (task evidence)
- aurevia-delivery: matched every story/delivery-loop task.
- aurevia-senior-react: matched staff-web React/Vite view/test work under apps/staff-web.
- aurevia-senior-typescript: matched strict TypeScript test in apps/staff-web.
- aurevia-context-optimizer: matched bounded context discovery before editing.
- aurevia-test-engineer: matched edge-case test design/coverage mapping.
- aurevia-plan-reviewer: matched required pre-code plan review.
- aurevia-code-reviewer: matched required post-code review before finish.
- aurevia-coverage-auditor: matched required 100% coverage/branch audit.
- aurevia-devsecops: matched required security review (no secrets/PHI/suppressions).
- aurevia-qa-reviewer: matched required QA independent verification/review before acceptance (gate-required verdict).

## Findings
- Routing label mismatch (from brief): wave/task routed as `DOC-MOB/DOC-API` in the prompt context, but the actual work is staff-web `features/system/NotFoundPage` edge-case test (WEB-09/UX-01). Scope was not widened; only the scoped test file was added.
- Templated N/A cases (no matching behavior in this static page; no test fabricated):
  - "double click on submit sends one request" — N/A: page has no form, no submit, no request/API call. The only action is a button calling `navigate('/')`; double-click would invoke the handler per click (no dedupe exists) and there is no request to count.
  - "response arrives after the page was closed (no warning, no state update)" — N/A: no async request/response or state update exists.
  - "401, 403, 409 and 500 responses show the matching state with words and not only colour" — N/A: page makes no API calls and has no error-state rendering.
  - "focus returns to the control that opened a dialog" — N/A: page has no dialog and no control that opens one.
  - "very long text in every field" (user-entered) — N/A as input: there are no input fields; text is fixed message keys. The real protection (wrapping/start-alignment styles on title/detail/action/containers) is asserted.
- The existing responsive test already covers some RTL/wrapping/focusability cases; this edge test adds explicit Arabic field-by-field assertion, style assertions on heading/detail/section elements, and the real `navigate('/')` activation assertion.

## Clinical and architecture review
none (no clinical workflow, no signed data, no cross-org sharing, no prescribing/critical results; static notice only).

## Lessons for workers
- For static system-notice pages (`NotFoundPage`/similar), templated "form submit / 401-500 / dialog focus return / async response after unmount" cases are usually N/A. Inventory the re
