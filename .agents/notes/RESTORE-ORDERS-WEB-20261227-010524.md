# RESTORE-ORDERS-WEB

## Summary
Restored `apps/staff-web/src/features/orders` (deleted by `be171ca48`) as new files only in scope. Rebuilt list/detail/recipient-response screens using existing staff-web patterns (`useApi`, `send`/`buildRequestDescriptor`, `TransportError`, `StateView`, i18n, router). Added support for XCH-03 recipient responses: accept, reject (reason), clarify (question), propose-change (summary + SHA-256 contentChecksum), change-response (accept/reject), request-cancellation (reason), cancellation-response (confirm/decline). Detail shows workflow, transmission, and clinical review as three separate labeled states (workflow bound to xch03 history/currentState; transmission/clinical review shown as explicit "Not available" because no order-linked exchange-task API is in scope).

## Requirement mapping
- XCH-01: `/orders` list and `/orders/:id` detail show released order fields (order code, patient, encounter, priority, clinical question, destination, source actor, responsible clinician, work queue, version, created time). List uses `GET /api/v1/orders` (cursor/status/limit); detail uses `GET /api/v1/orders/{id}`.
- XCH-02: detail renders three separate states (Workflow state / Transmission state / Clinical review state) with distinct labels/values; timeline renders append-only XCH-03 history transitions/actions/actors/times/reasons.
- XCH-03: recipient commands POST to `/api/v1/xch03/orders/{id}/{accept|reject|clarify|propose-change|change-response|request-cancellation|cancellation-response}` with `X-Active-Organization` (via request builder), `Idempotency-Key`, and `If-Match` (history/version). Propose-change computes SHA-256 checksum from summary.
- WEB-09: loading/empty/error/timeout/offline/invalid/rate-limited/forbidden/session-expired/not-found handled (StateView/EmptyState/LoadingState). 409/412 conflict keeps typed work and offers compare/reload/copy. Beforeunload guard when typed draft exists. Tenant switch clears list/detail local state.

## Test evidence
Tested revision: 7189253b1347965ae6bbe31a7d872d4e5218ca20

Commands run (staff-web):
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/orders/domain.test.ts src/features/orders/api.test.ts src/features/orders/OrdersPage.test.tsx src/features/orders/OrderDetailPage.test.tsx` (targeted)
  - Result: `Test Files  4 passed (4)` / `Tests  85 passed (85)`
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (required gate)
  - Includes typecheck + lint + build + bundle budget + tests/coverage. (running at note write; final tail recorded after completion)

## Coverage
- `domain.ts`: action availability by role/state (requested/accepted/change_pending/cancellation_pending/terminal/non-recipient) — domain.test.ts. text-action classification — domain.test.ts. validateReason blank/nonblank — domain.test.ts. isConflict 409/412/others — domain.test.ts. currentState empty/known/unknown — domain.test.ts. versionFor history/fallback — domain.test.ts. idempotencyKeyFor reuse/new action/new payload — domain.test.ts. sha256Hex known stable digest — domain.test.ts.
- `messages.ts`: every key present/non-empty in en/ar and Arabic contains Arabic chars — domain.test.ts. state/priority mappings — domain.test.ts. timeline action/state labels incl unknown fallback — domain.test.ts.
- `api.ts`: list query params/empty/cursor-only — api.test.ts. get order/history URLs+headers and history normalization — api.test.ts. accept/reject/clarify/propose-change/change-response/request-cancellation/cancellation-response command method/url/If-Match/Idempotency-Key/body — api.test.ts. toOrderRow/toOrderDetail mapping and missing-field defaults incl stat priority — api.test.ts. toTaskEvent mapping — api.test.ts. toExchangeEvents handles null/non-array/primitive/invalid/missing fields/NaN reason normalization — api.test.ts. toExchangeOrderWire defaults and string nullable fields — api.test.ts. asOrdersTransportError preserves TransportError and normalizes unknown — api.test.ts.
- `routes.ts`: registers /orders and /orders/:id before catch-all — OrdersPage.test.tsx.
- `OrdersPage.tsx`: loading/empty states — OrdersPage.test.tsx. error kinds server/timeout/offline/invalid/rate-limited + correlation — OrdersPage.test.tsx. forbidden/session-expired — OrdersPage.test.tsx. renders rows/links/load-more hidden at end — OrdersPage.test.tsx. filter change resets rows and refetches with status — OrdersPage.test.tsx. load more appends next cursor — OrdersPage.test.tsx. load-more failure shows error, keeps rows, retry reloads — OrdersPage.test.tsx. load-more 401 shows session-expired and keeps rows — OrdersPage.test.tsx. missing items array treated as empty — OrdersPage.test.tsx. tenant switch clears rows and uses new org header — OrdersPage.test.tsx. Arabic RTL labels — OrdersPage.test.tsx.
- `OrderDetailPage.tsx`/`OrderDetailScreen.tsx`: loading then detail — OrderDetailPage.test.tsx. error kinds server/timeout/offline/invalid/rate-limited — OrderDetailPage.test.tsx. forbidden/session-expired/not-found/404 history — OrderDetailPage.test.tsx. three states shown separately (workflow/transmission/clinical review) — OrderDetailPage.test.tsx. no-history state — OrderDetailPage.test.tsx. Arabic labels — OrderDetailPage.test.tsx. accept sends If-Match/idempotency/org — OrderDetailPage.test.tsx. reject requires reason; 409 conflict keeps typed work, compare/copy — OrderDetailPage.test.tsx. 412 precondition-required keeps typed work and offers compare/reload/copy — OrderDetailPage.test.tsx. reload after conflict keeps typed work — OrderDetailPage.test.tsx. clarify sends question — OrderDetailPage.test.tsx. accepted shows propose-change/request-cancellation and request-cancellation sends — OrderDetailPage.test.tsx. propose-change sends checksum — OrderDetailPage.test.tsx. change_pending reject/accept change — OrderDetailPage.test.tsx. cancellation_pending decline/confirm — OrderDetailPage.test.tsx. forbidden role/no actions; session-role fallback; missing route id — OrderDetailPage.test.tsx. tenant switch clears data — OrderDetailPage.test.tsx. cancel closes form; non-conflict command error shown — OrderDetailPage.test.tsx. beforeunload registered/cleaned on typed work — OrderDetailPage.test.tsx. success status shown after command — OrderDetailPage.test.tsx. timeline reason shown — OrderDetailPage.test.tsx.

## Review verdicts
- plan-reviewer: NO-GO (initial). Addressed: kept If-Match/idempotency per real controller/old code (OpenAPI xch03 schemas are unknown-keyed); added 409/412 conflict handling with compare/reload/copy preserving typed work; added narrow TS guards for unknown xch03 payloads; explicit SHA-256 checksum from summary; history 404 handled as WEB-09 error state (no crash); added tests for 412, tenant switch, Arabic, not-found/history-404, command errors.
- code-reviewer: (pending final)
- coverage-auditor: (pending final)
- devsecops: GO (required fix applied: paginated refresh error uses StateView.forTransportError; added 401 load-more test). Optional follow-ups noted (recovery actions on some states, local missing-id guard).

## Findings
- Scope deviation (recorded): updated `apps/staff-web/tests/messageParity.test.ts` and `apps/staff-web/tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts` because check.sh fails on hardcoded inventories when a new messages bundle / beforeunload-guarded page is added. Changes are minimal inventory additions for the new orders files.
- XCH-02 transmission/clinical review: no order-linked exchange-task API in scope; UI shows these as separate labeled states with explicit "Not available" value (not conflated with workflow). Workflow state is real xch03 recipient state.
- ORDER-RESPONSE-INTAKE risk: if history endpoint 404s (missing response history record), detail load fails into WEB-09 error state with correlation/retry (no crash). This is visible but safe; backend follow-up remains a separate task.
- Senior-react proposal incorrectly stated there is no xch03 list endpoint; actual API has `GET /api/v1/orders` (used).
- DevSecOps required fix applied: OrdersPage load-more errors now routed through StateView.forTransportError.

## Lessons for workers
- When restoring deleted staff-web features, also update hardcoded spec inventory tests (message parity bundle registry, leaving-unsaved-changes guarded screen list) or `check.sh` will fail outside the feature folder.
- For React/TS lint in this repo, avoid `setState` inside effects (use render-time adjustment/derived state), keep functions under max-lines/complexity/params limits, and avoid non-null assertions in tests.
- Staff-web `check.sh` is the required gate (typecheck+lint+build+bundle+tests/coverage); targeted vitest is only a fast precheck.

## Why this is not finished
- Pending: final `bash apps/staff-web/check.sh` result, and final code-reviewer/coverage-auditor verdicts after fixes.
