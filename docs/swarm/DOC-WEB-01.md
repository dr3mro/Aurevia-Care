# DOC-WEB-01 · Staff web: add source documentation to the app shell (api, app, components, i18n)

PR #2075, tested branch tip 078de5a219293af8f53b41978286588451a3e1e0.

Task: DOC-WEB-01

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Documentation-only pass for the staff-web app shell source in scope (`apps/staff-web/src/api`, `apps/staff-web/src/app`, `apps/staff-web/src/components`, `apps/staff-web/src/i18n`). Added/completed TSDoc and short why comments so non-test source files explain purpose, invariants, side effects, and error/empty/loading behavior to a new maintainer. No behavior, signatures, names, runtime imports, formatting rules, tests, or files outside scope were changed. `apps/staff-web/src/api/generated/openapi.d.ts` was not touched.

Inventory: 34 non-test `.ts/.tsx` files under scope; 33 in-scope source files (excluding generated `openapi.d.ts`). 27 files updated where docs were missing/inaccurate; 6 already adequate and left unchanged (no churn).

## Affected requirements

- OPS-06

## Risk class

Routine (documentation-only; no API, schema, migration, contract, or runtime behavior change).

## Review owner

senior-react / senior-typescript (doc review), with code-reviewer, coverage-auditor, devsecops verdicts recorded below.

## Data changes

None. No migrations, no backfills, no schema/lock/volume impact.

## Authorization boundaries and audit events

None. No authorization boundary or audit event changed. Comments describe existing tenant/role/session behavior only.

## Migration and rollout considerations

None. Source comments only.

## Test evidence

Tested revision: 33ffef4e854ee0bfa1f1bf7247da584cb28e8ec1

Commands run (from repo root):

```sh
git rev-parse HEAD
bash apps/staff-web/check.sh
```

`bash apps/staff-web/check.sh` final/result lines (exit 0):

```text
> aurevia-staff-web@0.1.0 typecheck
> eslint . --max-warnings 0
> aurevia-staff-web@0.1.0 build
> tsc --noEmit -p tsconfig.json && vite build
vite v8.4.1 building client environment for production...
 Test Files  319 passed (319)
      Tests  3422 passed (3422)
No files with missing coverage.
286 files fully covered.
=============================== Coverage summary ===============================
Statements   : 100% ( 5784/5784 )
Branches     : 100% ( 2900/2900 )
Functions    : 100% ( 1910/1910 )
Lines        : 100% ( 5557/5557 )
```

Entry point to test trace (existing, unchanged): app shell/routes/navigation -> `apps/staff-web/src/app/screenLoading.test.tsx`, `apps/staff-web/src/app/navigation.test.tsx`; API page/session/error states -> `apps/staff-web/src/components/ApiPage.test.tsx`, `apps/staff-web/src/components/invariant.test.ts`; i18n/formatting -> `apps/staff-web/src/i18n/format.localization.test.ts`; transport behavior -> `apps/staff-web/src/api/transport.test.ts`. No new tests added (doc-only; no behavior/branch change).

## Coverage

Coverage command: `bash apps/staff-web/check.sh` (includes Vitest coverage; exit 0).

Result: 100% statements/branches/functions/lines (5784/5784, 2900/2900, 1910/1910, 5557/5557). No files with missing coverage. 286 files fully covered. Test count unchanged by this change (319 files, 3422 tests passing).

Changed production files (comments/TSDoc only, no new branches): `apps/staff-web/src/api/activeOrganization.ts`, `apps/staff-web/src/api/client.ts`, `apps/staff-web/src/api/transport.ts`, `apps/staff-web/src/api/useApi.ts`, `apps/staff-web/src/app/AppShell.tsx`, `apps/staff-web/src/app/DesignPreview.tsx`, `apps/staff-web/src/app/ErrorBoundary.tsx`, `apps/staff-web/src/app/NotFoundPage.tsx`, `apps/staff-web/src/app/OrgSwitcher.tsx`, `apps/staff-web/src/app/ProtectedRoute.tsx`, `apps/staff-web/src/app/WelcomePage.tsx`, `apps/staff-web/src/app/navigation.ts`, `apps/staff-web/src/app/router.tsx`, `apps/staff-web/src/app/routes.tsx`, `apps/staff-web/src/app/shellText.ts`, `apps/staff-web/src/app/useRole.ts`, `apps/staff-web/src/components/ApiPage.tsx`, `apps/staff-web/src/components/Button.tsx`, `apps/staff-web/src/components/DataTable.tsx`, `apps/staff-web/src/components/Dialog.tsx`, `apps/staff-web/src/components/Form.tsx`, `apps/staff-web/src/components/FormField.tsx`, `apps/staff-web/src/components/MixedScriptText.tsx`, `apps/staff-web/src/components/StateViews.tsx`, `apps/staff-web/src/i18n/I18nProvider.tsx`, `apps/staff-web/src/i18n/format.ts`, `apps/staff-web/src/i18n/messages.ts`. No new branch added; existing tests cover all unchanged executable paths.

## Clinical and architecture review

Not required. No signed clinical data, cross-organization sharing, patient association, prescribing, or critical-results behavior changed; documentation-only.

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings

- Removed one pre-existing task-ID reference in a source comment (`apps/staff-web/src/app/useRole.ts`, "READY-11") and replaced a scope-adjacent "READY-20" note with an explicit why comment (`apps/staff-web/src/api/activeOrganization.ts`) to satisfy the no-task/gate-ID-in-comments rule. No behavior change.
- Code reviewer noted a pre-existing "READY-07" comment in `apps/staff-web/src/app/ErrorBoundary.test.tsx` (test file, outside this task scope; unchanged). Not modified.
- No defects or runtime behavior changes found.

## Lessons for workers

- For doc-only scope tasks, scan for pre-existing task/gate IDs in in-scope comments; removing them is safer than leaving them and does not affect behavior.
- When adding TSDoc to props/interfaces, keep comments "why/meaning/invariant" focused and avoid restating obvious type names so prettier/eslint stay clean.
