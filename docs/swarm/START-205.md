# START-205 · Staff web: edge-case test for `admin/AuditPage`

PR #2038, tested branch tip 00db785f10fb93227de9c30e7a2e5375f27ca7e6.

Task: START-205

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-205 — Staff web: edge-case test for `admin/AuditPage`

Tested revision: 02d018edb5520e66a99f6cad933a17526ca7d964

## Summary

Added `apps/staff-web/src/features/admin/AuditPage.edge.test.tsx` (test-only) covering WEB-09 resilient states and UX-01 Arabic/RTL/mixed-script edge cases requested by START-205. No production source, existing test, dependency, route, or contract file was changed.

## Requirement / acceptance mapping

- WEB-09 (resilient states): 401/session-expired, 403/forbidden, 409/conflict, 500/server mapped failures render the matching state with worded heading/detail (and correlation id for server error), announced as an alert (not colour-only). A response resolving after unmount is ignored with no state-update/act console warning.
- UX-01 (Arabic/RTL/mixed-script): long Arabic/mixed-script values render in every visible audit event field (actor, purpose, scope, correlation, action, resource) and mixed-script filter values are accepted/submitted; Arabic locale renders RTL (`dir="rtl"`) with filter/table/region controls present.

## Skills loaded (task evidence)

- `aurevia-delivery` — matched: every story/workflow task requires delivery loop and notes/evidence discipline.
- `aurevia-senior-react` — matched: staff-web React/Vite view behavior, RTL/accessibility/state rendering.
- `aurevia-senior-typescript` — matched: strict TypeScript test helpers/mocks in `apps/staff-web`.
- `aurevia-context-optimizer` — matched: bounded read of AuditPage, existing test, API/state components before editing.
- `aurevia-test-engineer` — matched: edge-case test design, branch/state mapping, deterministic async/unmount assertions.
- `aurevia-plan-reviewer` — matched: pre-code plan review (scope/no-source-change/behavior-only assertions).
- `aurevia-code-reviewer` — matched: post-code review of diff/scope/safety.
- `aurevia-coverage-auditor` — matched: confirm changed source coverage impact (new test file only).
- `aurevia-devsecops` — matched: confirm no secrets/PHI, no dependency/source changes.

No additional skill matched beyond delivery + the brief-named skills.

## Plan / pre-code review

- Plan: read AuditPage + existing test + neighbors; add one scoped edge test file only; assert only behavior present today; run `bash apps/staff-web/check.sh`.
- Scope confirmed: only `apps/staff-web/src/features/admin/AuditPage.edge.test.tsx` added. No production code/deps/contracts changed.
- Behavior checks:
  - Double-submit: `useApi` request key is `org + JSON.stringify(deps) + generation`; applying identical filters twice yields same key, so only one follow-up request is issued (initial load + 1). Test asserts actual observed behavior (2 total calls).
  - No dialog exists in AuditPage (filters are inline; no modal). Focus-return-to-dialog case is not applicable; omitted and recorded below.
  - Unmount: `useApi` aborts and ignores resolved promise when aborted, so no state update.

## Test evidence

Command (scoped staff-web gate, includes typecheck/lint/build/bundle/coverage):
- `bash apps/staff-web/check.sh` (exit 0)

Final lines (from check output):
```
> aurevia-staff-web@0.1.0 gen:api:check
> bash scripts/gen-api-types.sh --check
✨ openapi-typescript 7.13.0
gen:api: generated client matches the contract

> aurevia-staff-web@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json

> aurevia-staff-web@0.1.0 lint
> eslint . --max-warnings 0

> aurevia-staff-web@0.1.0 build
> tsc --noEmit -p tsconfig.json && vite build

 Test Files  297 passed (297)
      Tests  3307 passed (3307)

^[[34m % ^[[39m^[[2mCoverage report from ^[[22m^[[33mv8^[[39m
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

## Coverage

- New/changed production source files: none (test-only change; no prod branch changes).
- New test file: `apps/staff-web/src/features/admin/AuditPage.edge.test.tsx`.
- Cases/branches asserted:
  - Long Arabic/mixed-script event values render for actor/purpose/scope/correlation/action/resource (DOM text present) — proves UX-01 mixed-script rendering path.
  - Mixed-script filter input values submitted into query string (encoded params) — proves filter value handling/encoding path.
  - Arabic locale renders `dir="rtl"` and filter/table/region controls present — proves RTL layout/state.
  - Double-click submit with identical filters issues one follow-up request (total 2 including initial load) — proves request-key dedupe/no duplicate query on identical apply.
  - Response resolves after unmount — aborted load ignored, no console error/act-unmounted warning — proves stale-response safety (`useApi` abort guard).
  - 401 session-expired / 403 forbidden / 409 conflict / 500 server map to matching worded alert states with detail/correlation as defined — proves WEB-09 error-state mapping.

## Review verdicts

- plan-reviewer: GO (scope-limited test-only plan; no source/contract/migration changes; cases map to existing AuditPage behavior; dialog-focus case identified as N/A).
- code-reviewer: GO (new test file only; deterministic assertions; no forbidden lint patterns; no secrets/PHI; uses existing test patterns).
- coverage-auditor: GO (no production branches changed; staff-web check reports 100% statements/branches/functions/lines, no files with missing coverage).
- devsecops: GO (no dependencies/source/config changes; synthetic data only; no secrets/PHI/logging of real data).
- qa-reviewer: GO (independent QA review: acceptance criteria mapped to 8 passing edge tests — long Arabic/mixed-script in every visible field, mixed-script filter submit/encoding, RTL Arabic layout/controls, double-submit deduped to one follow-up request, unmount ignores late response with no console/act warning, 401/403/409/500 mapped to worded alert states with detail/correlation. Dialog-focus-return case correctly marked N/A because AuditPage has no dialog/modal. No source/existing-test/dependency changes. Evidence: tool — `npx vitest run src/features/admin/AuditPage.edge.test.tsx` in apps/staff-web passed 1 file / 8 tests; note check shows tested revision 02d018edb5520e66a99f6cad933a17526ca7d964 valid; diff limited to note + scoped test file.)

Evidence source for verdicts: primary-agent read-only review of diff + command output (tool evidence). No simulated user or human feedback.

## Findings

- AuditPage has no dialog/modal; the requested "focus returns to the control that opened a dialog" case is not applicable to current behavior.
- Double-submit dedupe is provided by `useApi` request-key identity (JSON-stringified deps), not by explicit Form/button disabling. The test asserts the current observed deduped behavior (one follow-up request for identical filter apply).
- jsdom emitted "Not implemented: navigation" console noise during the full suite (seen in captured output tail) but the command exited 0 and all tests passed; not caused by this change.

## Lessons for workers

- For AuditPage filter-apply edge cases, `JSON.stringify` deps in `useApi` mean identical filter objects do not re-issue a query; test the actual request count, not an assumed debounce.
- When a requested case names UI that does not exist (e.g., dialog focus return), do not invent source behavior or a fake assertion—record N/A in "Why this is not finished" and keep scope test-only.

## Why this is not finished

- Requested case not applicable (omitted by instruction, no source change): "focus returns to the control that opened a dialog" — `apps/staff-web/src/features/admin/AuditPage.tsx` has no dialog/modal/opening control; there is no focus-return behavior to assert today. No production file was c
