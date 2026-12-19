# START-208 · Staff web: edge-case test for `admin/FacilitiesPage`

PR #2043, tested branch tip f6792a714856e2b78ed1c551e0a9700c829f6ff5.

Task: START-208

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added one edge-case test file for `apps/staff-web/src/features/admin/FacilitiesPage` covering WEB-09 resilient states and UX-01 RTL/long mixed-script text behavior that exists today. No production source files changed.

Scope (only): `apps/staff-web/src/features/admin/FacilitiesPage.edge.test.tsx` (new).

## Affected requirements

- WEB-09 (loading/empty/error/conflict/session-expired/forbidden states; command error states shown with worded text)
- UX-01 (Arabic/RTL layout, long mixed-script values rendered without truncation assertions beyond presence)

## Risk class

Routine (test-only, no production code, no contract/schema change).

## Review owner

Orchestrator/integrator review; read-only specialist verdicts recorded below.

## Data changes

None.

## Authorization boundaries and audit events

None. No production code changed. Tests use synthetic fixtures only and mock the transport layer.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: 4e10da9a89b41e8b108d6be8518c305d44e9ca47

Commands run (targeted first, then canonical gate):

1. `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/admin/FacilitiesPage.edge.test.tsx`
Final lines:
```text
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  08:14:23
   Duration  1.14s (environment 41%, tests 33%, setup 12%, transform 11%, import 3%, worker 1%)
```

2. `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (canonical gate: gen:api:check, typecheck, lint, build, bundle budget, test:coverage)
Final lines (gate completed; tail captured from check output; typecheck also re-run standalone below):
```text
 Test Files  297 passed (297)
      Tests  3304 passed (3304)
   Start at  08:15:56
   Duration  183.56s (environment 39%, tests 38%, setup 16%, worker 3%, transform 2%, import 2%)

=============================== Coverage summary ===============================
Statements   : 100% ( 5784/5784 )
Branches     : 100% ( 2900/2900 )
Functions    : 100% ( 1910/1910 )
Lines        : 100% ( 5557/5557 )
================================================================================
No files with missing coverage.
286 files fully covered.
```

3. `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npm run typecheck` (standalone confirmation for notes)
Final lines:
```text
> aurevia-staff-web@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json
```

Entry point to test trace:
- `FacilitiesPage` (`apps/staff-web/src/features/admin/FacilitiesPage.tsx`) renders list via `ApiPage`/`FacilitiesList` and command errors via `StateView.forTransportError` in `FacilitiesContent`.
- New edge tests in `apps/staff-web/src/features/admin/FacilitiesPage.edge.test.tsx` exercise the real page with mocked `send` transport (same harness as existing test): long Arabic/Latin list values, long mixed-script create submission/status, RTL Arabic labels/`data-breakpoint`, and 401(session-expired)/403(forbidden)/500(server) command-error worded states with form-value retention.

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with 100% per-file thresholds over `src/**/*.{ts,tsx}`; test files excluded).

Result: PASS (100% statements/branches/functions/lines; no files with missing coverage; 297 test files, 3304 tests passed).

Production code changed: none (test-only change).
New/changed production branches: none.
New test file: `apps/staff-web/src/features/admin/FacilitiesPage.edge.test.tsx` (5 tests) — covers existing behavior paths without adding production branches. No coverage threshold/exclusion/skip/ignore added.

Requested case mapping:
- Long/Arabic/Latin text in every displayed field: `renders long Arabic and Latin values in every field and keeps them visible` (list code/name/timeZone rendered; long mixed-script name submitted via POST body and visible in created status).
- RTL layout: `renders the page in RTL with Arabic labels and a breakpoint marker` (`document.documentElement.dir==='rtl'`, Arabic form/table labels, table `data-breakpoint` present).
- 401 command response worded state: `shows the session-expired worded state for a 401 command response and keeps form values` (session-expired heading/detail text, no correlation id, form values/table retained).
- 403 command response worded state: `shows the forbidden worded state for a 403 command response and keeps form values` (forbidden heading/detail text, no correlation id, form values/table retained).
- 500 command response worded state: `shows the server error worded state for a 500 command response and keeps form values` (error heading/detail text, correlation id shown as text, form values/table retained).
- 409 command response: already covered by existing `FacilitiesPage.test.tsx` (`shows the conflict state for a 409 create without losing the form`); not duplicated in new file.

## Clinical and architecture review

Not required (test-only UI edge-case coverage, no clinical workflow/data/architecture change).

## Review verdicts

- plan-reviewer: NO-GO (initial) — required gaps fixed before implementation (removed redundant 409 duplicate; explicit 401/403/500 command-state assertions for heading/detail words, correlation presence/absence, form values and table retained; long-text case asserts rendered list values + POST body + created-status text, no false post-reset form claim). No second formal plan-reviewer pass run after fixes.
- code-reviewer: GO (after fixing note verdict/stale-text issues flagged in first review; no production code issues)
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Skills loaded (evidence)

- `aurevia-delivery` — matched every story (START-208 worker delivery loop).
- `aurevia-senior-react` — matched `apps/staff-web` React/Vitest scope and RTL/state rendering.
- `aurevia-senior-typescript` — matched strict TS test code in `apps/staff-web`.
- `aurevia-context-optimizer` — matched task need to identify smallest relevant files/evidence.
- `aurevia-test-engineer` — matched edge-case test design/coverage mapping.
- `aurevia-plan-reviewer` — matched required pre-code plan review.
- `aurevia-code-reviewer` — matched required post-code review.
- `aurevia-coverage-auditor` — matched required coverage/branch audit.
- `aurevia-devsecops` — matched required security review.
No additional skill matched beyond those named by the brief.

## Findings

- plan-reviewer (initial): Required gaps addressed. (1) Long/Arabic case asserts concrete existing behavior: list renders long Arabic/Latin mixed code/name/timeZone, create POST carries long mixed-script name, status shows created name; no claim that form keeps values after successful reset. (2) 401/403/500 command cases assert StateView worded heading/detail, correlation absence for 401/403 and correlation presence for 500, form values retained, table still visible. (3) No redundant 409 command test added; existing `shows the conflict state for a 409 create without losing the form` already covers 409. (4) RTL case adds distinct page/form assertions beyond existing table-only RTL test (Arabic form labels/heading/table breakpoint) while confirming `dir==='rtl'`.
- senior-react: Confirmed N/A cases — no submit in-flight guard (double-click would send two POSTs), no mounted guard for async submit state updates (unmount-during-response not safely assertable as current contract), no dialog/focus-return behavior. RTL/layout assertions limited to DOM/dir/labels/data-breakpoint (no pixel/media-query assertions). Command errors scoped by `data-testid="facilities-command-error"`/worded headings.
- senior-typescript: Test uses existing typed harness (`vi.mocked(send)`, `RequestDescriptor`, `TransportError` kind union, `must`, typed helpers). No `any`, no `@ts-ignore`, no jest globals. `mockResolvedValue` default used for list loads and `mockResolvedValueOnce` for command/c
