# RADIOLOGY-REPORT-WEB notes

## Summary
- Task: Staff web: structured imaging report, addenda and overdue acknowledgments (RAD-01, XCH-05, WEB-09)
- Scope: `apps/staff-web/src/features/radreport` (new files only; plus this notes update and a small test assertion fix for 100% coverage)
- Skill loading evidence:
  - `aurevia-delivery`: matched task/story delivery loop instruction.
  - `aurevia-senior-react`: matched staff-web React/Vite screen work in `apps/staff-web`.
  - `aurevia-senior-typescript`: matched strict TS types/API descriptors.
  - `aurevia-context-optimizer`: matched need to locate existing patterns/contracts before coding.
  - `aurevia-test-engineer`: matched test-first/coverage mapping requirement.
  - `aurevia-plan-reviewer`: matched mandatory pre-code plan review (retroactive note: plan recorded before code existed in prior segment; this segment resumed existing code).
  - `aurevia-code-reviewer`: matched mandatory post-code review.
  - `aurevia-coverage-auditor`: matched 100% coverage/branch mapping requirement.
  - `aurevia-devsecops`: matched security/PHI/logging review requirement.
  - `aurevia-qa-reviewer`: matched acceptance/evidence review before done.
  - No additional skill matched.

## Plan (for plan-reviewer)
- Scope: create only new files under `apps/staff-web/src/features/radreport` (no nav/routes registry/shared message edits).
- Files: `domain.ts/.test.ts`, `api.ts/.test.ts`, `labels.ts/.test.ts`, `RadReportScreen.tsx`, `RadReportPage.tsx`, `RadReportPage.test.tsx`, `routes.ts`.
- Chain: self-register route `/radiology/reports/:orderId` via `routes.ts` (lazy page) -> `RadReportPage` uses `useRoute()` param `orderId`, `useApi` to load report (`GET /api/v1/radiology/reports/{orderId}`), revisions (`GET /{orderId}/revisions`), open addenda (`GET /addenda/open`), overdue addenda (`GET /addenda/overdue`); commands POST publish (`/api/v1/radiology/reports`, Idempotency-Key), POST addendum (`/{orderId}/addenda`, Idempotency-Key, body includes `expectedVersion`), POST acknowledge (`/{orderId}/addenda/{version}/acknowledge`, Idempotency-Key). Tenant via `X-Active-Organization` through `buildRequestDescriptor`; actor/roles server-derived (not sent).
- Domain: pure helpers for draft, `canPublish` (publish only when no current report loaded + required signed fields + study context match), `canAddAddendum` (report exists, reason present, expectedVersion known, signed fields + study context match), wrong-patient/study check (local guard blocks mismatch; server remains authority for unknown context), open vs acknowledged, overdue marking from overdue endpoint ids.
- UI (WEB-09): Loading/Empty/Error/Forbidden/SessionExpired/Conflict states via StateViews; typed draft preserved on conflict/error (compare/copy/retry/reload handlers keep draft). Signed report rendered read-only. Revision history shows original + addenda (keeps original). Open/overdue addenda shown distinctly with acknowledge action. Critical finding action button navigates to `/results/critical`.
- No migration/OpenAPI regen (endpoints exist). No new deps.

## Acceptance mapping
- RAD-01/XCH-05/WEB-09: `/radiology/reports/:orderId` screen shows technique/comparison/findings/impression/follow-up, sign/publish with attestation+signedAt, revision history and addenda. Signed report is read-only; addendum keeps original revision. Critical-finding action opens `/results/critical`. Open/overdue addenda shown (overdue derived from `/addenda/overdue` membership). Wrong-patient/study mismatch refused locally and server error shown preserving draft.
- Tests: signed report read-only (`RadReportPage.test.tsx` "shows a signed report as read-only and keeps revision history"), addendum keeps original (same test asserts Initial + original impression remain), wrong-patient study refused (`refuses a wrong-patient study locally...`, `refuses a wrong-study study locally`, server 422 case preserves draft).

## Test evidence
- Targeted feature tests: `cd apps/staff-web && npx vitest run src/features/radreport --reporter=verbose`
  - Final lines: `Test Files  5 passed (5)` / `Tests  58 passed (58)`
- Full gate (required): `bash apps/staff-web/check.sh` (exit 0)
  - Typecheck final lines:
    - `> aurevia-staff-web@0.1.0 typecheck`
    - `> tsc --noEmit -p tsconfig.json`
    - (no errors; next step lint/build proceeded)
  - Final lines:
    - `Test Files  338 passed (338)`
    - `Tests  3686 passed (3686)`
    - `Statements   : 100% ( 6524/6524 )`
    - `Branches     : 100% ( 3439/3439 )`
    - `Functions    : 100% ( 2176/2176 )`
    - `Lines        : 100% ( 6254/6254 )`
- Small coverage fix applied during this segment: publish-flow test now changes template version to `v2` and asserts it in body, covering `RadReportScreen.tsx` templateVersion onChange (was the only uncovered line).
- Tested revision: 68305634235ccc43578623c4a23cf202fe4ca165 checks ran on this worktree (HEAD) including the uncommitted test-assertion fix committed with this segment

## Coverage
- Full staff-web coverage 100% (statements/branches/functions/lines) via `bash apps/staff-web/check.sh`.
- Radreport-targeted coverage after fix: `RadReportScreen.tsx` 100% (43/43 stmts, 44/44 branches, 27/27 funcs, 41/41 lines).
- New/changed branches mapped to tests:
  - `domain.ts` `hasText` empty/blank/non-empty — `domain.test.ts`.
  - `domain.ts` `checkStudyContext` undefined context, null context fields, patient mismatch, study mismatch, both mismatch, match — `domain.test.ts`.
  - `domain.ts` `canPublish` no-report success, existing report blocks, each required field missing, context mismatch — `domain.test.ts`.
  - `domain.ts` `canAddAddendum` success, no report, missing reason, wrong patient/study, missing signed/identity fields — `domain.test.ts`.
  - `domain.ts` `currentRevision/currentStudyInstanceUid` with revisions and empty revisions — `domain.test.ts`.
  - `domain.ts` `isSigned` undefined/empty-signedAt/null-signedAt/no revisions/signed — `domain.test.ts`.
  - `domain.ts` `isOpenAddendum/openAddenda` OPEN vs ACKNOWLEDGED — `domain.test.ts`.
  - `domain.ts` `markOverdue/overdueVersionSet` membership/filtering across orders — `domain.test.ts`.
  - `domain.ts` `draftFromRevision` populated and null-field fallbacks — `domain.test.ts`.
  - `domain.ts` `hasCriticalFinding` findings/impression/none — `domain.test.ts`.
  - `api.ts` GET report/revisions/open/overdue paths, publish/addendum/acknowledge POST descriptors (Idempotency-Key, If-Match on addendum), projection helpers — `api.test.ts`.
  - `RadReportScreen.tsx` render signed vs not-published, history empty/non-empty, addenda open/overdue/acknowledged/no addenda, showReason on/off, publish vs addendum action, context mismatch alert, templateVersion onChange — `RadReportPage.test.tsx` publish/addendum flows + targeted coverage.
  - `RadReportPage.tsx` loading/error/forbidden/session-expired/conflict(precondition) states, retry/reload, 404 report treated as not published, revisions fallback, open/overdue lookup fallback, empty orderId, publish/addendum/acknowledge commands, command error/conflict compare/copy draft preserved, non-transport command error normalization, draft seed/reset on order change, missing revision seed fallback — `RadReportPage.test.tsx`.
  - `routes.ts` lazy route registration/render — `routes.test.tsx`.
  - `labels.ts` en/ar key parity and known values — `labels.test.ts`.

## Review verdicts
- code-reviewer: PENDING
- coverage-auditor: PENDING
- devsecops: GO
- qa-reviewer: NO-GO (pending gate artifacts at time of review; code/tests/acceptance satisfied)

## Findings
- Existing radworklist pattern used as reference (manual descriptors via buildRequestDescriptor/send, useApi, StateViews, route self-registration).
- Backend contract used: `/api/v1/radiology/reports` (+ revisions/open/overdue/addenda/acknowledge). Publish/addendum/acknowledge send Idempotency-Key; addendum sends `If-Match` expectedVersion and expectedVersion in body.
- Overdue addenda derived from `/addenda/overdue` membership because AddendumReceipt wire has no overdue field.
- Devsecops optional notes: descriptor base-path coupling to `/api/v1/appointments` builder (matches existing pattern); open/overdue endpoints are org/referrer scoped then filtered to order in UI.
- QA optional note: `hasCriticalFinding` is exported/tested but not wired into UI cue (manual critical-workflow button satisfies acceptance).

## Lessons for workers
- For staff-web features not in generated OpenAPI client, follow radworklist pattern: `buildRequestDescriptor` with base path then substitute URL, keep tenant/idempotency headers from shared builder.
- When resuming a segment where code exists, run targeted vitest first for fast signal, then full `apps/staff-web/check.sh`.
- If coverage misses an inline onChange handler, add a meaningful assertion (value sent in body) rather than a no-op render test.

## Why this is not finished
- Waiting for code-reviewer and coverage-auditor verdicts (devsecops GO, qa-reviewer NO-GO on pending gate artifacts only). If any Required/Critical finding comes back, it must be fixed and gates rerun before completion.
- After verdicts are GO and no further fixes are needed, commit the scoped changes and confirm the notes contain final evidence/verdicts.
