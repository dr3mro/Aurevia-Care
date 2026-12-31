# CHART-DOCUMENTS-WEB - Staff web: upload, preview, link and void chart documents

## Task
- Story: Staff web: upload, preview, link and void chart documents
- Requirements: CLN-07, ARC-06, WEB-09
- Scope: `apps/staff-web/src/features/documents` (new files only)

## Plan
- Added `apps/staff-web/src/features/documents/` (new files only): `types.ts`, `domain.ts`, `api.ts`, `DocumentsPanel.tsx`, `index.ts`, plus tests.
- Associations (CLN-07): link/upload via `POST /api/v1/documents/associations` (base64 LinkRequest), load view via `GET /api/v1/documents/associations/{id}`, preview bytes via `GET /api/v1/documents/associations/{id}/content` (manual credentialed binary fetch, no JSON parse), void via `POST /api/v1/documents/associations/{id}/void` with reason + If-Match + Idempotency-Key. After void success the panel refetches the association view so append-only history remains visible.
- Artifacts (ARC-06): load artifact view via `GET /api/v1/documents/artifacts/{id}` and show scan verdict/state. Preview/download is blocked unless `state==completed && verdict==clean`; unscanned/failed/quarantined/removed artifacts are never previewed. No artifact byte-preview endpoint exists; panel shows mediated status only.
- Validation: client-side file type (PDF/JPEG/PNG) and size (<= 1 MiB, matches backend bound) before submit; server 422 mapped to invalid state. Void reason required/bounded client-side and server-side.
- WEB-09 states: loading, empty, error (correlation shown by ErrorState), timeout/offline, forbidden, not-found/concealed, conflict (keeps typed reason), session-expired, invalid/precondition-required/rate-limited/CSRF-missing.
- Reachability: panel is exported from feature index for chart Documents tab wiring; mounting into existing chart screen is outside this new-files-only scope.

## Test evidence
- `cd apps/staff-web && npx vitest run src/features/documents/domain.test.ts src/features/documents/api.test.ts src/features/documents/DocumentsPanel.test.tsx` (targeted) -> PASS (3 files, 58 tests)
- `bash apps/staff-web/check.sh` -> pending final result (running)

## Coverage
(pending - will fill from check.sh)

## Review verdicts
- plan-reviewer: NO-GO (initial) then gaps addressed (binary fetch error mapping, contract shapes, void refetch for history, no list endpoint documented, artifact preview gated to clean+completed only, concrete tests). Code-review/coverage/devsecops pending after green check.

## Findings
- Plan reviewer required gaps were addressed: `fetchAssociationContent` uses credentialed fetch with correlation/timeout/abort and maps statuses to TransportError without exposing body; void refetches view for history; artifact preview is status-gated only (no byte download path); association list is local state + initial items (no list endpoint in contract).
- Mounting the exported `DocumentsPanel` into the existing chart tab is outside scope (scope allows only new files in `apps/staff-web/src/features/documents`); export is provided.

## Lessons for workers
- Document routes have synthetic OpenAPI schemas (`unknown`-keyed); normalize defensively and keep binary content fetch separate from JSON `send()`.
- Staff-web lint is strict (complexity/max-lines/strict-boolean-expressions); keep components small and use explicit string/undefined checks.

## Why this is not finished
- Waiting for `bash apps/staff-web/check.sh` to complete and for required reviewer verdicts.
