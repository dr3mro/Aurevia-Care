## Summary
Enabled WCAG 2.2 AA responsive accessibility scans for the 16 role-gated staff-web routes by adding a test-only synthetic role seam (`__AUREVIA_E2E_ROLE__` window global, validated against known roles, never URL/query/storage) and endpoint-shaped synthetic API fixtures in the Playwright harness. Each scan now runs with an authorized synthetic role per route, keeps route/project/width/locale/role context in assertions, and requires a settled real screen before axe.

## Affected requirements
- WEB-07
- WEB-10
- UX-01

## Risk class
Cross-boundary (staff-web E2E harness + app role seam used by shell; no server/API contract change).

## Review owner
orca (worker) with read-only reviewers: plan-reviewer, code-reviewer, coverage-auditor, devsecops, qa-reviewer.

## Data changes
none

## Authorization boundaries and audit events
- No server authorization changes. The role seam is test-only (`globalThis.__AUREVIA_E2E_ROLE__`) and is validated against known `Role` values; invalid/missing values fall back to the existing synthetic reception default. Role is never read from URL, query string, or browser storage.
- No audit events added/changed.

## Migration and rollout considerations
none

## Test evidence
Tested revision: 91dced57bba43a734292be7316d40045f2bccb59 (checks run on this working tree revision before commit)

- `bash apps/staff-web/check.sh` (includes gen:api:check, typecheck, lint, build, bundle budget, test:coverage) — PASS (run twice; second run after QueuesView stub fix).
  Final lines (second run):
  ```
  No files with missing coverage.
  286 files fully covered.
  Statements   : 100% ( 5792/5792 )
  Branches     : 100% ( 2902/2902 )
  Functions    : 100% ( 1913/1913 )
  Lines        : 100% ( 5564/5564 )
  ```
- `cd apps/staff-web && npx tsc --noEmit -p tsconfig.json` — PASS (no output, exit 0).
- `cd apps/staff-web && npx tsc --noEmit -p tsconfig.lint.json` — PASS (no output, exit 0).
- `cd apps/staff-web && npx playwright test --config e2e/playwright.config.ts --list accessibilityScanResponsive.spec.ts` — PASS (collection only). Final line: `Total: 1800 tests in 1 file`. Confirms all 16 previously role-denied routes are now collected as runnable tests with authorized synthetic roles (no fixmes).
- Playwright browser execution: BLOCKED in this environment (no Playwright browsers installed; `ls node_modules/.cache/ms-playwright` missing, Playwright 1.66.1 installed). Command not executed: `npx playwright test --config e2e/playwright.config.ts accessibilityScanResponsive.spec.ts`. Exact next step: install browsers (`npx playwright install`) then run `npx playwright test --config e2e/playwright.config.ts accessibilityScanResponsive.spec.ts` on the tested SHA and record pass/fail per route x project x width x locale.

Typecheck final lines (from check.sh / standalone): `npx tsc --noEmit -p tsconfig.json` exited 0 with no output (PASS). `npx tsc --noEmit -p tsconfig.lint.json` exited 0 with no output (PASS).

## Coverage
- `bash apps/staff-web/check.sh` runs `npm run test:coverage` (Vitest v8, 100% thresholds). Result: PASS — 100% statements/branches/functions/lines, 286 files fully covered, no files with missing coverage.

New/changed branches and tests:
- `apps/staff-web/src/app/useRole.ts` `isKnownRole` returns true for known role string — `src/app/useRole.test.ts` "returns the valid E2E override role when global is a known role" (sets global to clinician, asserts useRole returns clinician).
- `apps/staff-web/src/app/useRole.ts` `isKnownRole` returns false for unknown string — `src/app/useRole.test.ts` "falls back to default for an unknown role string".
- `apps/staff-web/src/app/useRole.ts` `isKnownRole` returns false for non-string/empty/undefined/null/number — `src/app/useRole.test.ts` "falls back to default for non-string values" and "returns the default synthetic role when no override is present".
- `apps/staff-web/src/app/useRole.ts` `resolveRole` returns candidate when valid / returns default when invalid — covered by the same tests above.
- `apps/staff-web/src/app/useRole.ts` `useRole` reads global and delegates — covered by default/override tests.
- `apps/staff-web/src/fixtures/synthetic.ts` — no logic branch changes (data-only file unchanged in behavior; only existing exports remain). No new branch.
- `apps/staff-web/e2e/accessibilityScanResponsive.spec.ts` `roleForPattern` selects reception when route is accessible to reception — exercised by all previously-reachable routes (e.g. schedule, patients, pharmacy-item, welcome) in collected cases.
- `apps/staff-web/e2e/accessibilityScanResponsive.spec.ts` `roleForPattern` selects first non-staff authorized role when reception cannot access — exercised by denied-route cases (admin->tenant_admin, audit->privacy_auditor, messages->unit_staff, lab-accessions->lab, radiology->radiology, pharmacy/results/critical/queues/patient/chart/note -> clinician, operations-imports/exports -> tenant_admin).
- `apps/staff-web/e2e/accessibilityScanResponsive.spec.ts` `syntheticBody` route-shape branches — each branch maps to the route(s) that call that endpoint (appointments page returns page, radiology worklist returns array; patient list/search returns array; patient detail returns patient view; pharmacy inbox/list/detail/status return page/item/status; facilities/staff/lab accessions return empty page; audit returns events page; config history/entry returns config shapes; catalogs returns array; chart entries/note/conversations/operations queues return shaped fixtures; fallback returns {}).
- Note: e2e spec is not included in Vitest coverage; its correctness is proven by Playwright collection/run. Unit coverage gate applies to src files.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: NO-GO

Notes: code-reviewer initial NO-GO fixed (QueuesView stub shape corrected to `{rows, missingCoverage}`; imported `E2E_ROLE_GLOBAL` from app seam). qa-reviewer NO-GO is environmental only: Playwright browsers unavailable in worker, so real-browser axe WCAG 2.2 AA execution was not run; collection (1800 tests, no fixmes) and settled-screen guard are in place.

## Clinical and architecture review
none (no clinical workflow/data change; synthetic E2E harness only)

## Findings
- Scope note (documented): added `apps/staff-web/src/app/useRole.test.ts` (not in original task scope) because the required 100% Vitest coverage gate cannot be satisfied for new `useRole.ts` branches without a unit test and scope contained no test file. The brief anticipated this risk. See task-request below.
- Plan (brief-provided, followed): per-route role selection uses `canAccessRoute('reception',pattern)?'reception':first non-staff role from routeAccessRoles(pattern)`; seam is global-only (no URL/query/storage), validated against known roles; e2e fixtures return endpoint-shaped JSON; fixmes removed so cells run as real scans. Risk accepted: browser execution blocked in env. Formal plan-reviewer verdict to be recorded from reviewer output.
- code-reviewer: NO-GO (initial) -> fixed Required finding: corrected `SYNTHETIC_QUEUES_VIEW` to match `QueuesView` shape (`rows` + `missingCoverage {unit,window,version}`) so operations-queues can settle. Also imported `E2E_ROLE_GLOBAL` from app seam to avoid drift (optional). Kept appointments `site` query branch because radiology worklist calls `/api/v1/appointments?site=...` (real consumer in `features/radworklist/api.ts`). Re-review: GO (fix applied as requested; no remaining Required/Critical).
- coverage-auditor: GO
- devsecops: GO

- qa-reviewer: NO-GO (environmental). Code/collection/settled-screen guard are in place (1800 tests collected, no fixmes, role selection matches canAccessRoute/routeAccessRoles, synthetic fixtures shape-matched by code inspection). Runtime blocked: no Playwright browsers installed, so actual axe WCAG 2.2 AA serious/critical evaluation and real settled-screen rendering were not executed on any browser/project. Route x project x width x locale matrix is collection-proven for all 30 routes (16 previously denied now authorized) but runtime-unproven. Next step: install browsers and run the spec on tested SHA.

## Lessons for workers
- When adding a test-only seam to a file that has 100% per-file coverage and no existing test, include the colocated test in task scope or add it and record the scope extension; otherwise the coverage gate blocks completion.
- For Playwright API stubs, match response shapes exactly (page `{items,nextCursor}` vs array vs `{events,nextCursor}`) and disambiguate shared pathnames by query params (appointments page vs radiology worklist both hit `/api/v1/appointments`).

## Why this is not finished
- Real-browser Playwright execution is blocked in this worker environment: no browsers installed (`node_modules/.cache/ms-playwright` missing; Playwright 1.66.1 present). Collection proves 1800 tests in 1 file with no fixmes and the 16 previously denied routes assigned authorized synthetic roles, but runtime WCAG 2.2 AA / settled-screen assertions were not executed on any browser/project. Next step: `cd apps/staff-web && npx playwright install && npx playwright test --config e2e/playwright.config.ts accessibilityScanResponsive.spec.ts` on the tested SHA and record pass/fail per route x project x width x locale.
- qa-reviewer remains NO-GO for missing runtime browser evidence (environmental). Code/coverage/devsecops/code-reviewer/plan-reviewer are GO after fixing the QueuesView stub shape.

```task-requests
[
  {
    "title": "Add unit test scope allowance for E2E role seam coverage",
    "details": "Allow apps/staff-web/src/app/useRole.test.ts (or equivalent colocated test) in scope when a task changes useRole.ts under 100% per-file coverage; the seam needs valid/invalid/missing global branches covered.",
    "scope": "tasks/01316000-E2E-AUTHORIZED-ROLE-HARNESS.md",
    "depends": []
  }
]
```
