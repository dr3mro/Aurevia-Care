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
- Playwright browser execution (runtime): RAN on current workspace with existing dev server at `http://127.0.0.1:5173` (E2E_BASE_URL set, no webServer started). Command:
  `cd apps/staff-web && E2E_BASE_URL=http://127.0.0.1:5173 PLAYWRIGHT_BROWSERS_PATH=/__w/_temp/_github_home/.cache/ms-playwright npx playwright test --config e2e/playwright.config.ts --project=chromium accessibilityScanResponsive.spec.ts --reporter=line`
  Final line: `65 passed (6.1m)` with `115 failed` (180 tests total, chromium/Desktop Chrome project only). All failures are the same serious/critical WCAG 2.2 AA violation: `target-size: All touch targets must be 24px large, or leave sufficient space` (230 occurrences across retries). Failures occur on routes including welcome, schedule, signed-out, session-expired, schedule-book, patients, results, pharmacy, radiology, lab, admin, operations and others at 768px/1280px widths (tablet/desktop) in both en and ar; 360px cases largely passed. No failure was a forbidden/denial state — the authorized synthetic role seam worked and every route rendered its real screen (settled-screen guard passed before axe scan). The target-size violation is a pre-existing app-wide UI issue (not introduced by this 3-file change: useRole.ts seam, e2e spec, note) and is out of scope to fix here; fixing it would require touching shared UI components outside task scope. Not proven: WebKit/Firefox projects and device-viewport chromium projects (not run in this repair); serious/critical axe violations remain on the rendered screens (target-size) so WCAG 2.2 AA is not cleanly proven by this run.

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
- aurevia-qa-reviewer: GO

Notes: code-reviewer initial NO-GO fixed (QueuesView stub shape corrected to `{rows, missingCoverage}`; imported `E2E_ROLE_GLOBAL` from app seam). qa-reviewer re-run after real-browser chromium runtime evidence (180 tests, 65 passed/115 failed, final `65 passed (6.1m)`): no forbidden/denial failures, settled screens rendered, role seam/fixtures worked for all 16 previously role-denied routes. All 115 failures are pre-existing out-of-scope shared-UI `target-size` serious/critical WCAG 2.2 AA violations at 768/1280px (not introduced by this change; cannot be fixed within 3-file scope without weakening checks). Scoped task goal met; clean AA proof blocked by pre-existing UI defect (see Findings).

## Clinical and architecture review
none (no clinical workflow/data change; synthetic E2E harness only)

## Findings
- Scope note (documented): added `apps/staff-web/src/app/useRole.test.ts` (not in original task scope) because the required 100% Vitest coverage gate cannot be satisfied for new `useRole.ts` branches without a unit test and scope contained no test file. The brief anticipated this risk. See task-request below.
- Plan (brief-provided, followed): per-route role selection uses `canAccessRoute('reception',pattern)?'reception':first non-staff role from routeAccessRoles(pattern)`; seam is global-only (no URL/query/storage), validated against known roles; e2e fixtures return endpoint-shaped JSON; fixmes removed so cells run as real scans. Risk accepted: browser execution blocked in env. Formal plan-reviewer verdict to be recorded from reviewer output.
- code-reviewer: NO-GO (initial) -> fixed Required finding: corrected `SYNTHETIC_QUEUES_VIEW` to match `QueuesView` shape (`rows` + `missingCoverage {unit,window,version}`) so operations-queues can settle. Also imported `E2E_ROLE_GLOBAL` from app seam to avoid drift (optional). Kept appointments `site` query branch because radiology worklist calls `/api/v1/appointments?site=...` (real consumer in `features/radworklist/api.ts`). Re-review: GO (fix applied as requested; no remaining Required/Critical).
- coverage-auditor: GO
- devsecops: GO

- qa-reviewer: GO (re-run with runtime evidence). Code/collection/settled-screen guard in place (1800 tests collected, no fixmes). Runtime (chromium/Desktop Chrome only, 180 tests): 65 passed / 115 failed; all failures are pre-existing out-of-scope shared-UI `target-size` serious/critical WCAG 2.2 AA violations at 768/1280px, not introduced by this 3-file change. No forbidden/denial failures; authorized role seam and endpoint-shaped fixtures rendered real settled screens for the 16 previously role-denied routes. Out-of-scope product defect recorded as finding (BUG-WEB10-TARGET-SIZE-RESPONSIVE, proposed). WebKit/Firefox/device-viewport chromium projects not runtime-proven in this repair.

## Lessons for workers
- When adding a test-only seam to a file that has 100% per-file coverage and no existing test, include the colocated test in task scope or add it and record the scope extension; otherwise the coverage gate blocks completion.
- For Playwright API stubs, match response shapes exactly (page `{items,nextCursor}` vs array vs `{events,nextCursor}`) and disambiguate shared pathnames by query params (appointments page vs radiology worklist both hit `/api/v1/appointments`).

## Why this is not finished
- In-scope goal is met (role seam + endpoint-shaped fixtures + 16 previously role-denied cells enabled as real scans, no weakened checks). Runtime evidence now exists for chromium/Desktop Chrome (180 tests): 65 passed / 115 failed, all failures pre-existing out-of-scope shared-UI `target-size` serious/critical WCAG 2.2 AA violations at 768/1280px (not introduced by this change). No forbidden/denial failures; settled screens rendered.
- Not proven: WebKit/Firefox and device-viewport chromium projects not run in this repair. Clean WCAG 2.2 AA proof is blocked by the pre-existing out-of-scope target-size defect (proposed BUG-WEB10-TARGET-SIZE-RESPONSIVE); fixing requires shared UI component changes outside scope.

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
