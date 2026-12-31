# CHART-DOCUMENTS-WEB - Staff web: upload, preview, link and void chart documents

## Summary
Continued from committed segment (4fb92ab88). Fixed lint (`max-lines-per-function` split in test) and added missing 100% branch coverage for the documents feature. Addressed read-only review findings: retry now clears preview error; link/void keep successful mutation result when history refetch fails (prevents stale/lost state). No production behavior change beyond these resilience fixes; implementation satisfies story acceptance within scope.

Entry point -> test trace:
- `DocumentsPanel` (exported via `features/documents/index.ts`) renders upload/link/list/preview/rotate/void/artifact-scan UI -> `DocumentsPanel.test.tsx`.
- `api.ts` document/association/artifact calls + content fetch error mapping -> `api.test.ts`.
- `domain.ts` validators/normalizers/preview gating -> `domain.test.ts`.

## Affected requirements
- CLN-07
- ARC-06
- WEB-09

## Risk class
Cross-boundary (staff web UI calling real document/association/artifact routes; no backend/schema change).

## Review owner
orca (swarm worker) / integrator review

## Data changes
none

## Authorization boundaries and audit events
- No backend/auth changes. UI sends `X-Active-Organization` and idempotency/version headers through existing client helpers.
- Concealed/missing content mapped to not-found/forbidden states without leaking response body text.
- Artifact preview/download blocked unless state is `completed` and verdict is `clean`; quarantined/failed/pending/removed never previewed.
- Mutations use idempotency keys and void uses If-Match version precondition.

## Migration and rollout considerations
none (frontend-only, new files under `apps/staff-web/src/features/documents`).

## Test evidence
Tested revision: a0ec89bdf7fdb213c9cadb719afe60670065228b

Commands run (all passed):
- `cd apps/staff-web && npx vitest run src/features/documents/domain.test.ts src/features/documents/api.test.ts src/features/documents/DocumentsPanel.test.tsx` -> PASS (3 files, 79 tests)
- `cd apps/staff-web && npx vitest run --coverage --coverage.reporter=json --coverage.reporter=text --coverage.include='src/features/documents/**' src/features/documents/domain.test.ts src/features/documents/api.test.ts src/features/documents/DocumentsPanel.test.tsx` -> EXIT=0, 3 files / 79 tests, documents coverage 100/100/100/100.
- `bash apps/staff-web/check.sh` -> EXIT=0

Typecheck final lines (from `apps/staff-web/check.sh`):
```text
> aurevia-staff-web@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json

> aurevia-staff-web@0.1.0 lint
> eslint . --max-warnings 0
```

Final check result:
```text
 Test Files  379 passed (379)
      Tests  4424 passed (4424)

=============================== Coverage summary ===============================
Statements   : 100% ( 10119/10119 )
Branches     : 100% ( 5844/5844 )
Functions    : 100% ( 3247/3247 )
Lines        : 100% ( 9371/9371 )
================================================================================
EXIT=0
```

## Coverage
Coverage command/result (touched area): targeted vitest coverage for `src/features/documents/**` -> 100% statements/branches/functions/lines.
Full gate: `bash apps/staff-web/check.sh` -> 100% statements/branches/functions/lines (369 files fully covered).

New/covered branches added/fixed in this segment (all covered):
- `domain.ts` `toArtifactView(null)` fallback (`asRecord` undefined -> `{}`) -> `domain.test.ts` "normalizes artifacts and views defensively".
- `DocumentsPanel.tsx` empty history render (`history.length === 0`) -> "shows no-history message when history is empty".
- `DocumentsPanel.tsx` preview error shown inside `PreviewSection` while preview exists + retry clears it -> "shows preview error while keeping loaded preview".
- `DocumentsPanel.tsx` invalid state with undefined code (`error.code` undefined branch) -> "shows invalid state without code".
- `DocumentsPanel.tsx` `replaceAssociation` map keeps non-matching items when multiple associations exist -> "replaces only matching association when multiple exist".
- `DocumentsPanel.tsx` `upsertArtifact` map keeps non-matching items when multiple artifacts exist -> "updates only matching artifact when multiple exist".
- `DocumentsPanel.tsx` link refetch failure after successful link keeps linked result -> "keeps linked document when history refetch fails".
- `DocumentsPanel.tsx` void refetch failure after successful void keeps voided result/history -> "keeps voided status when history refetch fails".
- `DocumentsPanel.tsx` retry clears preview error (no-preview case) -> "retry clears preview error".
- `DocumentsPanel.tsx` loading/busy states asserted -> "shows linking busy state while request is pending", "shows loading artifact busy state while request is pending".
- Retry conflict path post-condition asserted -> "shows conflict and retry on artifact load".

Story-required tests present:
- void keeps history -> `DocumentsPanel.test.tsx` "voids a document and keeps history visible".
- unsupported/oversized file -> "rejects unsupported file client-side without calling API", "rejects oversized file client-side".
- concealed document -> "shows concealed/not-found document without content leak", "shows forbidden for concealed document preview".

## Clinical and architecture review
Safety-critical clinical document handling reviewed at UI boundary: void requires reason and version precondition; void refetches view so append-only history remains visible; on refetch failure after successful mutation the successful mutation result is preserved (no silent loss/duplicate retry window from stale UI). Preview is display-only rotation (no mutation). Quarantined/unscanned/failed/removed artifacts never previewed. Concealed/not-found content not leaked.

## Review verdicts
- plan-reviewer: GO (prior segment plan addressed; scope/contract/gating/history/refetch covered; no remaining Required gap found in this continuation)
- code-reviewer: GO (re-review: in-scope Required findings fixed — retry clears previewError, mutation refetch failure keeps successful result; remaining note was out-of-scope chart-tab mounting, which is outside allowed scope and documented below)
- coverage-auditor: GO (re-review: prior Required findings fixed — linking/loading busy states and loading status asserted, retry post-condition asserted; targeted+full coverage 100%)
- devsecops: GO (read-only; 2 Optional: content-fetch error mapping duplication drift risk; invalid-state shows machine error code)
- qa-reviewer: GO (independent matrix: upload/link/list/preview-rotation/void-with-reason-and-history, scan/quarantine gating blocks unclean preview, unsupported/oversized rejected client-side, concealed 403/404 not leaked; named tests exist and evidence plausible; out-of-scope chart-tab mounting noted)

## Findings
- `/api/v1/documents/associations` routes are published but this story only provides the staff-web caller/panel (scope-limited to `apps/staff-web/src/features/documents`); mounting into an existing chart tab requires a separate scoped wiring change outside this task's allowed paths. `DocumentsPanel` is exported from `features/documents/index.ts` for that tab (story: "Export them for the chart Documents tab"). This is out-of-scope for this task.
- No artifact byte-download endpoint is exposed; UI shows mediated scan/quarantine state and blocks preview unless completed+clean, which matches ARC-06.
- No production Java/Flyway change; wiring check not applicable.

## Lessons for workers
- For Vitest/v8 coverage, the text table truncates uncovered line numbers; use `--coverage.reporter=json` and inspect `coverage/coverage-final.json` to get exact uncovered branch lines.
- Staff-web lint enforces `max-lines-per-function` on test files too; split large `describe` blocks with the same setup instead of disabling the rule.
- When a mutation POST succeeds but a follow-up GET fails, keep the mutation result in UI to avoid a stale/duplicate-retry window.

## Completion
Story complete for in-scope deliverable. `DocumentsPanel` is implemented and exported for chart Documents tab wiring; all required tests pass; `bash apps/staff-web/check.sh` EXIT=0 with 100% coverage. Chart-tab mounting is outside the task scope (`apps/staff-web/src/features/documents` only) and is noted for follow-up.
