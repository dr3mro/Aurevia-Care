# RADIOLOGY-REPORT-WEB notes

## Summary
- Task: Staff web: structured imaging report, addenda and overdue acknowledgments (RAD-01, XCH-05, WEB-09)
- Scope: `apps/staff-web/src/features/radreport` (new files only)
- Skill loading evidence:
  - `aurevia-delivery`: matched task/story delivery loop instruction.
  - `aurevia-senior-react`: matched staff-web React/Vite screen work in `apps/staff-web`.
  - `aurevia-senior-typescript`: matched strict TS types/API descriptors.
  - `aurevia-context-optimizer`: matched need to locate existing patterns/contracts before coding.
  - `aurevia-test-engineer`: matched test-first/coverage mapping requirement.
  - `aurevia-plan-reviewer`: matched mandatory pre-code plan review.
  - `aurevia-code-reviewer`: matched mandatory post-code review.
  - `aurevia-coverage-auditor`: matched 100% coverage/branch mapping requirement.
  - `aurevia-devsecops`: matched security/PHI/logging review requirement.
  - No additional skill matched beyond delivery + named brief skills.

## Plan (for plan-reviewer)
- Scope: create only new files under `apps/staff-web/src/features/radreport` (no nav/routes registry/shared message edits).
- Files: `domain.ts/.test.ts`, `api.ts/.test.ts`, `labels.ts/.test.ts`, `RadReportScreen.tsx`, `RadReportPage.tsx`, `RadReportPage.test.tsx`, `routes.ts`.
- Chain: self-register route `/radiology/reports/:orderId` via `routes.ts` (lazy page) -> `RadReportPage` uses `useRoute()` param `orderId`, `useApi` to load report (`GET /api/v1/radiology/reports/{orderId}`), revisions (`GET /{orderId}/revisions`), open addenda (`GET /addenda/open`), overdue addenda (`GET /addenda/overdue`); commands POST publish (`/api/v1/radiology/reports`, Idempotency-Key), POST addendum (`/{orderId}/addenda`, Idempotency-Key, body includes `expectedVersion`), POST acknowledge (`/{orderId}/addenda/{version}/acknowledge`, Idempotency-Key). Tenant via `X-Active-Organization` through `buildRequestDescriptor`; actor/roles server-derived (not sent).
- Domain: pure helpers for draft, `canPublish` (has required fields + attestation + signedAt + patientId + studyInstanceUid + not already signed display mode? publish only when no current report loaded), `canAddAddendum` (report exists, signed/current, reason present, expectedVersion known), wrong-patient/study check (draft patient/study match selected order context/orderId context; refuse when mismatch - local guard shows error, server 422 also handled), open vs acknowledged, overdue marking from overdue endpoint ids.
- UI (WEB-09): Loading/Empty/Error/Forbidden/SessionExpired/Conflict states via StateViews; typed draft preserved on conflict/error (compare/copy/retry/reload handlers keep draft). Signed report rendered read-only. Revision history shows original + addenda (keeps original). Open/overdue addenda shown distinctly with acknowledge action. Critical finding action button navigates to `/results/critical` using `navigate`.
- No migration/OpenAPI regen (endpoints exist). No new deps.
- Tests first (RTL/Vitest): domain unit (canPublish/canAddendum/wrong-patient/enum mapping/open-overdue filtering/blank guards), api unit (descriptors, paths, headers Idempotency-Key/If-Match where used, projection), labels parity en/ar, page/component tests: loading/empty/error/forbidden/session-expired/conflict(compare/copy preserves draft), signed report read-only, publish posts body+reload, addendum posts expectedVersion+reason and keeps original revision visible, wrong-patient study refused (local guard blocks send; server 422 shows error preserves draft), acknowledge posts, overdue/open addenda displayed distinctly, critical-finding action navigates to `/results/critical`, Arabic RTL render.
- Commands to prove: `npx vitest run <targeted>` then `bash apps/staff-web/check.sh` (includes typecheck/lint/build/bundle/coverage). Will record final lines.

## Test evidence
(pending)

## Coverage
(pending)

## Review verdicts
(pending)

## Findings
- Existing radworklist pattern used as reference (manual descriptors via buildRequestDescriptor/send, useApi, StateViews, route self-registration).
- Backend contract confirmed: ReportController uses `/api/v1/radiology/reports` base; publish body needs orderId/referrer/patientId/studyInstanceUid/technique/comparison/findings/impression/followUp/attestation/signedAt/templateVersion; addendum needs expectedVersion + same fields + reason; acknowledge is POST no body; responses are ReportDelivery (has revisions/addenda) and AddendumReceipt (no isOverdue field) so overdue is determined by /addenda/overdue endpoint membership.

## Lessons for workers
(pending)

## Why this is not finished
(in progress)
