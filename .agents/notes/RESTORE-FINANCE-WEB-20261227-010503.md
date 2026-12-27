## Summary
Restored the missing finance staff-web screens inside `apps/staff-web/src/features/finance` (scope only). Added create-invoice form and daily reconciliation page, and completed stale-version recovery on invoice detail (compare/reload/copy draft summary) while keeping typed work mounted. Existing invoice list/detail/issue/payment/refund/credit/void screens were reused/extended, not rebuilt.

## Affected requirements
- FIN-01: invoice list/detail/create/issue/payment/refund/credit/void plus finance-only daily reconciliation; money in integer minor units with one currency per invoice; adjustments require reason and independent approver.
- PRD-04: staff finance workflow restored as reachable routed UI.
- WEB-09: loading/empty/error/timeout/offline/forbidden/session-expired states covered; stale version keeps typed work and offers compare/reload/copy.

## Risk class
Cross-boundary (staff web UI over existing finance API contract; no backend/schema change).

## Review owner
Orchestrator / integrator (swarm worker prepared change).

## Data changes
None. No migrations, no backfills, no schema changes.

## Authorization boundaries and audit events
No authorization or audit changes. UI uses existing active-organization/tenant headers via shared API client; forbidden/session-expired states are rendered from transport errors. No role/permission widening in scope.

## Migration and rollout considerations
None. Frontend-only change under `apps/staff-web/src/features/finance`.

## Test evidence
Tested revision: 58b5d175d9dfbad51878f37066b0cf98e7bb05fe
Tested on working tree based on the revision above plus the follow-up test/note fixes in this segment (no production code changes).
- `cd apps/staff-web && npx vitest run src/features/finance --reporter=dot` (focused, after coverage-auditor fixes) -> 9 files, 128 tests passed.
- `cd apps/staff-web && npx vitest run src/features/finance --reporter=dot` (QA re-run, this repair) -> 9 files, 128 tests passed.
- `cd apps/staff-web && npx tsc --noEmit -p tsconfig.json` -> EXIT:0 (no type errors).
- `bash apps/staff-web/check.sh` -> PASS (gen:api:check OK, typecheck OK, eslint --max-warnings 0 OK, prettier --check OK, tests+coverage OK). Final lines:
  - `Test Files  352 passed (352)`
  - `Tests  4015 passed (4015)`
  - `No files with missing coverage.`
  - `335 files fully covered.`
  - `Statements   : 100% ( 8257/8257 )`
  - `Branches     : 100% ( 4566/4566 )`
  - `Functions    : 100% ( 2657/2657 )`
  - `Lines        : 100% ( 7848/7848 )`

## Coverage
Command/result: `bash apps/staff-web/check.sh` -> 100% statements/branches/functions/lines, no files with missing coverage.
- `InvoicesPage.tsx` handleCreate success branch -> `InvoicesPage create invoice > creates an invoice from /finance and reloads the list`.
- `InvoicesPage.tsx` handleCreate catch TransportError branch -> `shows a transport error and keeps the form when create fails, then clears on tenant switch`.
- `InvoicesPage.tsx` handleCreate catch non-TransportError branch -> `normalizes an unexpected create failure to a server error`.
- `InvoicesPage.tsx` tenant-switch reset of create/showCreate/createError/accumulated -> same tenant-switch test.
- `InvoicesPage.tsx` create toggle/clear error -> create tests (toggle open/close, clear on tenant switch).
- `InvoicesPage.tsx` load-more disabled while loading and load-more failure surfaces error -> load-more test.
- `CreateInvoiceForm.tsx` requiredPatientId/currency/invalidCurrency/atLeastOneLine/requiredDescription/invalidQuantity/tooManyDecimals/invalidAmount validation branches -> `CreateInvoiceForm > validates required fields and line rules before submit`.
- `CreateInvoiceForm.tsx` removeLine keeps other lines -> remove-line test.
- `CreateInvoiceForm.tsx` quantity non-digit and non-safe-integer -> quantity validation test.
- `CreateInvoiceForm.tsx` submit success reset + integer minor units + null serviceReference/trim -> `submits integer minor units, resets on success, and keeps typed work on failure` and Arabic/multi-line test (asserts `serviceReference: null` when empty).
- `CreateInvoiceForm.tsx` submit failure keeps typed work -> same test.
- `CreateInvoiceForm.tsx` add/remove line branches -> validation/add-line tests.
- `CreateInvoiceForm.tsx` validateLine ok branch -> submit tests.
- `ReconciliationPage.tsx` loading -> `shows loading then renders the finance-only daily totals`.
- `ReconciliationPage.tsx` empty -> `shows the empty state for an empty report`.
- `ReconciliationPage.tsx` server/timeout/offline/invalid/rate-limited error -> parameterized test.
- `ReconciliationPage.tsx` forbidden/session-expired -> test.
- `ReconciliationPage.tsx` tenant switch clear -> test.
- `ReconciliationPage.tsx` Arabic/RTL -> test.
- `InvoiceDetailPage.tsx` toTransportError TransportError/non-TransportError -> existing unexpected rejection test.
- `InvoiceDetailPage.tsx` conflict/precondition-required copy+compare+reload actions and draft summary -> stale-version recovery tests.
- `InvoiceDetailPage.tsx` copyText success / rejection / unavailable fallback -> stale-version recovery tests.
- `InvoiceDetailPage.tsx` compare toggle closes -> compare toggle test.
- `InvoiceDetailPage.tsx` id-change reset clears command state -> id-change test.
- `InvoiceDetailPage.tsx` tenant/id reset clears command state -> tenant-switch test.
- `InvoiceDetailPage.tsx` reload keeps lastReady mounted so typed form values remain -> payment conflict test.
- `InvoiceDetailPage.tsx` load error surfaced when reload fails after conflict (retry wired) -> load-error test.
- `InvoiceDetailPage.tsx` command success clears errors and reloads -> existing command tests.
- `routes.ts` reconciliation route registered before /finance/:id -> updated route registration test.
- `InvoicesPage.tsx` read conflict state -> `shows the conflict state when the list read is stale`.
- `ReconciliationPage.tsx` read conflict state -> `shows the conflict state when the reconciliation read is stale`.
- `InvoiceDetailPage.tsx` initial-load server/timeout/offline/invalid/rate-limited error states -> parameterized initial-load test.
- `InvoiceDetailPage.tsx` initial-load session-expired state -> `shows the session-expired state on initial load`.
- `InvoiceDetailPage.tsx` initial-load conflict state -> `shows the conflict state on initial load`.

## Clinical and architecture review
Not required. No clinical data model, prescribing, critical-result, cross-org sharing or signed-data change. Finance screen is finance-only and shows no clinical narrative.

## Review verdicts
- plan-reviewer: NO-GO (before code; Required gaps fixed: tenant-switch clearing for local detail/create state, conflict copy/compare fallback and draft summary, invalid-currency validation, create idempotency noted, route/WEB-09/conflict-action tests)
- code-reviewer: GO (re-review; previous NO-GO fixes confirmed: onRetry for non-conflict command errors and reload/load error surfaced while typed work remains mounted. Optional follow-ups noted in Findings.)
- coverage-auditor: GO (after fixes: added missing named state tests for list/reconciliation read-conflict and invoice-detail initial load error/timeout/offline/invalid/rate-limited/session-expired/conflict; asserted create form submits serviceReference null when empty. Full check 100%.)
- devsecops: GO (no PHI/clinical narrative in finance UI, tenant headers preserved via existing active-org/useApi, no secrets/unsafe HTML/new deps; clipboard copies draft summary only with visible fallback; route access not widened)
- aurevia-qa-reviewer: GO (independent QA review: routes auto-registered via features glob and pages call real /api/v1/finance endpoints through shared client/useApi; no DB/migration in scope. Verified reachable behavior: invoice list/detail/create/issue/payment/refund/credit/void and daily reconciliation. States covered per tests/evidence: loading, empty, server/timeout/offline/invalid/rate-limited, forbidden, session-expired, conflict. Stale-version recovery keeps typed work and offers compare/reload/copy. Tenant switch clears list/create/detail state. English/Arabic rendered. Money uses integer minor units and validated currency; no clinical narrative/PHI. Focused finance tests re-run on this worktree: 9 files, 128 tests passed.)

## Findings
- `createInvoice` API keeps existing contract (fresh idempotency key per call). The create form is a single submit action (not a retry-same-draft loop like payment/reversal forms); duplicate-create-on-timeout risk remains an API-contract limitation, noted for follow-up.
- Reconciliation uses existing `getReconciliation` contract; no clinical fields rendered.
- Route access/role gating is outside scope (`apps/staff-web/src/features/finance` only); forbidden state is covered via transport error on each finance screen.
- No OpenAPI/DB/generated client changes needed.
- No files outside `apps/staff-web/src/features/finance` and this notes file were changed.
- Optional (code-reviewer): initial list/reconciliation load errors render without an explicit onRetry action; create-command transport error has no retry affordance (typed work preserved). Optional: client-side >0 amount validation before submit (server enforces).

## Lessons for workers
- When adding conflict recovery on a page that uses `useApi`, avoid full-page loading on reload if typed form values must survive: keep last ready data rendered while refetching.
- `navigator.clipboard` typing may be treated as always-present by lint; catching `writeText()` errors covers both unavailable and rejected clipboard paths without type-unsafe conditionals.
- For finance create forms, validate currency with `Intl.NumberFormat(...).resolvedOptions()` before parsing amounts so invalid codes become user errors, not RangeError.

## Why this is not finished
n/a - story complete. All required finance screens are restored (list/detail/create/issue/payment/refund/credit/void/reconciliation), stale-version compare/reload/copy keeps typed work, required states/tests covered, and `bash apps/staff-web/check.sh` passes with 100% coverage.
