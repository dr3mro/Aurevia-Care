# START-216 · Staff web: edge-case test for `patients/PatientOverviewPage`

PR #2048, tested branch tip f0fe114b86a8e79fd4f526005193706bfabb3176.

Task: START-216

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-216 Staff web: edge-case test for `patients/PatientOverviewPage`

Tested revision: 0dd3fd97661346ea48525f32b50d5564a8bf339e

## Summary
- Added `apps/staff-web/src/features/patients/PatientOverviewPage.edge.test.tsx` (only scoped file) to cover WEB-09/UX-01 edge behavior for the read-only patient overview page.
- No production source, existing test, dependency, route, OpenAPI, or schema changes.
- Confirmed page has no submit action and no dialog (read-only overview + chart link only), so submit-double-click and dialog-focus cases are not applicable and are recorded below.

## Plan / specialist proposals (before coding)
- Loaded skills: `aurevia-delivery` (every story), `aurevia-senior-react` (staff-web React/RTL/unmount test patterns), `aurevia-senior-typescript` (strict TS test typing), `aurevia-context-optimizer` (bounded read set), `aurevia-test-engineer` (edge-case selection), `aurevia-plan-reviewer` (pre-code plan review), `aurevia-code-reviewer` (post-code review), `aurevia-coverage-auditor` (branch/coverage audit), `aurevia-devsecops` (security/PHI review). No additional non-named skill loaded.
- `plan-reviewer` VERDICT: NO-GO (before coding) with 3 Required gaps addressed: (1) unmount test made concrete for React 18 (act flush, container-empty-before/after-resolve, no act/unmounted/state-update console errors; note explains React 18 removed unmounted-setState warning and `useApi` abort guard is the real protection), (2) explicit mapping that dob is formatted by `formatDob()` and version is numeric (asserted as rendered values) while all other rendered text fields carry long mixed English/Arabic values, (3) N/A submit/dialog cases recorded in Why this is not finished with evidence.
- `senior-react` proposal: use deferred+unmount+resolve+flush pattern; assert no act/unmounted warnings; RTL assertion via `document.documentElement.dir==='rtl'` plus semantic text/role assertions is jsdom-appropriate; worded state assertions (role/text) prove "words not only colour".
- `senior-typescript` proposal: keep strict typed helpers (`satisfies PatientViewResponse`, full TransportError details object, `vi.spyOn(console,'error').mockImplementation(() => undefined)`, type-only imports, no jest globals/any).
- `test-engineer` proposal: cover missing 409 conflict words/buttons; include 401/403/500 as explicit worded-state assertions; make unmount deterministic with manual deferred; report submit/dialog N/A with evidence.

## Test evidence
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/patients/PatientOverviewPage.edge.test.tsx` (targeted)
  - `Test Files  1 passed (1)`
  - `Tests  7 passed (7)`
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (required full staff-web gate: gen:api:check, typecheck, lint, build, bundle budget, test:coverage)
  - `Test Files  299 passed (299)`
  - `Tests  3321 passed (3321)`
  - `No files with missing coverage.`
  - `286 files fully covered.`
  - `Statements   : 100% ( 5784/5784 )`
  - `Branches     : 100% ( 2900/2900 )`
  - `Functions    : 100% ( 1910/1910 )`
  - `Lines        : 100% ( 5557/5557 )`
  - Exit 0 (set -euo pipefail script completed all steps including typecheck/lint/build/bundle gate before coverage).

## Coverage
- No production source changed (`git diff --stat` empty; only new test file added). 100% coverage confirmed by `bash apps/staff-web/check.sh`.
- New/covered edge behaviors (test-only):
  - long mixed English/Arabic text rendered in all rendered text fields (displayName, id, mrn, mrnIssuer, language, duplicate name/mrn) + formatted dob and numeric version rendered: `shows very long and Arabic text in every rendered field`.
  - RTL layout/direction for Arabic locale: `renders the overview under right-to-left layout`.
  - late response after unmount ignored with no DOM mutation/warning: `ignores a response that resolves after the page unmounts`.
  - 401/session-expired worded state: `shows session-expired words for 401`.
  - 403/forbidden worded state: `shows forbidden words for 403`.
  - 409/conflict worded state (including Compare/Reload/Copy actions): `shows conflict words for 409`.
  - 500/server worded state with correlation id: `shows error words for 500 server response`.

## Review verdicts
- aurevia-plan-reviewer: GO (after addressing 3 Required gaps: concrete unmount assertion, explicit dob/version field mapping, N/A cases recorded)
- aurevia-code-reviewer: GO (1 optional: could tighten getAllByText(longId) to getByText; not changed)
- aurevia-coverage-auditor: GO (optional noted: React 18 cannot observe internal no-late-setState guard; observable regressions asserted)
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- `PatientOverviewPage.tsx` / `PatientOverviewScreen.tsx` are read-only: they render identity/duplicates/chart link and have no submit control and no dialog. The task's submit-double-click and dialog-focus cases cannot be asserted without fabricating UI behavior.
- Transport maps 401 to `session-expired` (`apps/staff-web/src/api/transport.ts`), 403 to `forbidden`, 409/412 to `conflict`, default to `server`; `StateViews.tsx` renders worded states (not color-only) with alert roles/headings/details/actions.
- Unmount safety: `useApi.ts` aborts on cleanup and ignores resolved/rejected results when `controller.signal.aborted` is true; React 18 does not emit the old unmounted-setState warning, so the test uses request-in-flight + DOM-empty + no-act/unmounted-console-warning + no-exception assertions as observable regression guards. The fetch signal is not passed through `getPatient()` in this page, so signal.aborted on the request descriptor is not observable here; the real guard is in useApi.ts.
- senior-react: jsdom RTL proof is `dir=rtl` + semantic Arabic labels/roles; no CSS/layout mirroring assertion.
- senior-typescript: typed fixture via `satisfies PatientViewResponse`; TransportError details must include all fields; spy restored in finally.
- test-engineer: 409 conflict was the real uncovered state mapping; 401/403/500 included explicitly per task.

## Lessons for workers
- For read-only pages, check for actual submit/dialog controls before writing interaction tests; report N/A cases with inspected paths instead of fabricating passing tests.
- React 18 removed the unmounted-state-update warning; unmount-after-resolve tests need a concrete non-vacuous assertion (no act warning + container stays empty) and an explanation of the real guard.

## Why this is not finished
- Not applicable (cannot be asserted without changing source/fabricating UI): "double click on submit sends one request" — `apps/staff-web/src/features/patients/PatientOverviewPage.tsx` and `apps/staff-web/src/features/patients/PatientOverviewScreen.tsx` contain no submit button/form action; only a chart link is rendered. "Focus returns to the control that opened a dialog" — no dialog or dialog-opening control exists in these files.
- Note path constraint: prompt specified `.agents/notes/START-216-20261218-151052.md`; task text also mentioned `docs/pr/notes/<task-id>.md` but task scope allows only the new test file, so no docs/pr/notes file was created (would be out of scope).
