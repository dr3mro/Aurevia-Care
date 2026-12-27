# RESTORE-FINANCE-WEB

## What was done
- Restored missing finance UI inside `apps/staff-web/src/features/finance` (scope only).
- Added `CreateInvoiceForm.tsx` (inline from `/finance`) wired to existing `createInvoice(...)`: validates patient/currency/lines, rejects invalid ISO currency, parses money with `parseMoney` (integer minor units only), submits `CreateInvoiceBody` with integer minor units and one currency per invoice, resets on success, keeps typed work on failure.
- Added `ReconciliationPage.tsx` wired to existing `getReconciliation(...)` showing finance-only daily totals (day/currency/issued/payment/refund/credit/net/entryCount) with no clinical narrative.
- Added `/finance/reconciliation` route in `routes.ts` (before `/finance/:id` so it is reachable) and exposed reconciliation/create from `/finance`.
- Fixed stale-version recovery on `InvoiceDetailPage.tsx`: command errors pass `StateView.forTransportError` actions (`onReload` clears command error/compare/copy notice and reloads, `onCopy` copies draft summary with clipboard fallback to visible selectable notice, `onCompare` toggles current-record vs typed-draft panel). Typed form values remain mounted during conflict recovery (reload keeps last ready data rendered). Captures draft summary per command (issue/payment/refund/credit/void). Tenant/invoice context switch clears local command/compare/copy state; list/create clears local state on tenant switch.
- Updated `messages.ts`/`messages.test.ts` parity (en/ar), `fixtures.ts` reconciliation fixture, route registration test, and added focused tests.
- No OpenAPI/DB/generated-client changes; reused existing `api.ts` commands and `StateView` conflict contract.

## Plan review
- `plan-reviewer` (subagent): VERDICT NO-GO (gaps: tenant-switch clearing for local detail/create state; conflict copy/compare fallback and draft summary; invalid-currency validation; create idempotency semantics; WEB-09/reachability test coverage). Addressed all Required gaps: render-time context reset + form unmount on loading, clipboard rejection/undefined fallback with visible selectable draft block, Intl currency validation, kept existing createInvoice per-call idempotency (noted), added route/WEB-09/conflict-action tests.

## Test evidence
Tested revision: 7189253b1347965ae6bbe31a7d872d4e5218ca20
- `cd apps/staff-web && npx vitest run src/features/finance --reporter=dot` (initial/after fixes) -> 9 files, 113 tests passed.
- `bash apps/staff-web/check.sh` -> PASS (gen:api:check OK, typecheck OK, eslint --max-warnings 0 OK, prettier --check OK, tests+coverage OK). Final lines:
  - `Test Files  352 passed (352)`
  - `Tests  4009 passed (4009)`
  - `No files with missing coverage.`
  - `335 files fully covered.`
  - `Statements   : 100% ( 8260/8260 )`
  - `Branches     : 100% ( 4562/4562 )`
  - `Functions    : 100% ( 2656/2656 )`
  - `Lines        : 100% ( 7851/7851 )`

## Coverage
- `InvoicesPage.tsx` handleCreate success branch -> `InvoicesPage create invoice > creates an invoice from /finance and reloads the list`.
- `InvoicesPage.tsx` handleCreate catch TransportError branch -> `shows a transport error and keeps the form when create fails, then clears on tenant switch`.
- `InvoicesPage.tsx` handleCreate catch non-TransportError branch -> `normalizes an unexpected create failure to a server error`.
- `InvoicesPage.tsx` tenant-switch reset of create/showCreate/createError/accumulated -> same tenant-switch test.
- `InvoicesPage.tsx` create toggle/clear error -> create tests (toggle open/close, clear on tenant switch).
- `InvoicesPage.tsx` load-more disabled while loading and load-more failure surfaces error -> load-more test.
- `CreateInvoiceForm.tsx` removeLine keeps other lines -> remove-line test.
- `CreateInvoiceForm.tsx` quantity non-digit and non-safe-integer -> quantity validation test.
- `InvoiceDetailPage.tsx` compare toggle closes -> compare toggle test.
- `InvoiceDetailPage.tsx` id-change reset clears command state -> id-change test.
- `InvoiceDetailPage.tsx` load error surfaced when reload fails after conflict (retry wired) -> load-error test.
- `InvoicesPage.tsx` list loading/empty/error/forbidden/session-expired/rows/paging/filter/Arabic -> existing InvoicesPage tests.
- `CreateInvoiceForm.tsx` requiredPatientId/currency/invalidCurrency/atLeastOneLine/requiredDescription/invalidQuantity/tooManyDecimals/invalidAmount validation branches -> `CreateInvoiceForm > validates required fields and line rules before submit`.
- `CreateInvoiceForm.tsx` submit success reset + integer minor units + null serviceReference/trim -> `submits integer minor units, resets on success, and keeps typed work on failure` and Arabic/multi-line test.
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
- `InvoiceDetailPage.tsx` tenant/id reset clears command state -> tenant-switch test.
- `InvoiceDetailPage.tsx` reload keeps lastReady mounted so typed form values remain -> payment conflict test.
- `InvoiceDetailPage.tsx` command success clears errors and reloads -> existing command tests.
- `routes.ts` reconciliation route registered -> updated route registration test.

## Review verdicts
- plan-reviewer: NO-GO (before code; Required gaps fixed, see Plan review)
- code-reviewer: NO-GO then fixed (added onRetry for non-conflict command errors; surfaced reload/load errors when lastReady exists so failed reload after conflict is visible while typed work remains mounted). Re-review requested.
- coverage-auditor: NO-GO then fixed (added tests for remove-line keeps other line, quantity non-digit/non-safe-integer, id-change reset, compare toggle close, load-more disabled/loading and load-more failure error, create-form toggle close). Re-review requested.
- devsecops: GO (no PHI/clinical narrative in finance UI, tenant headers preserved via existing active-org/useApi, no secrets/unsafe HTML/new deps; clipboard copies draft summary only; route access not widened)

## Findings
- `createInvoice` API keeps existing contract (fresh idempotency key per call). The create form is a single submit action (not a retry-same-draft loop like payment/reversal forms); duplicate-create-on-timeout risk remains an API-contract limitation, noted for follow-up.
- Reconciliation uses existing `getReconciliation` contract; no clinical fields rendered.
- Route access/role gating is outside scope (`apps/staff-web/src/features/finance` only); forbidden state is covered via transport error on each finance screen.
- No OpenAPI/DB/generated client changes needed.

## Lessons for workers
- When adding conflict recovery on a page that uses `useApi`, avoid full-page loading on reload if typed form values must survive: keep last ready data rendered while refetching.
- `navigator.clipboard` typing may be treated as always-present by lint; catching `writeText()` errors covers both unavailable and rejected clipboard paths without type-unsafe conditionals.
