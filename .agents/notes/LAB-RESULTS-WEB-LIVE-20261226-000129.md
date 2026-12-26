## Summary

Connected the staff-web laboratory result entry and report release pages to the real lab API. `ResultEntryPage` now loads a report by route ID (`/lab/results/entry/:id`), reads accession context, and wires Save (enter results), Verify, Correct, and Enter in error to `/api/v1/lab/results/*` commands. `ReleasePage` now loads a release by route ID (`/lab/release/:id`) and wires Correct and Withdraw to `/api/v1/lab/releases/*` commands. Both pages keep typed draft values on failed/stale saves and never show a success status after a failed action. Review fixes: clear stale drafts after successful action, normalize verifier identity comparison, surface accession-load failure (no unsafe UNKNOWN fallback), remove fabricated release before/after diff, and carry correction summary into the submitted reason.

## Affected requirements

- LAB-02
- XCH-06
- WEB-09

## Risk class

Cross-boundary (patient safety / lab result verification and release; staff-web to API contract).

## Review owner

senior-react (primary), senior-typescript, code-reviewer, coverage-auditor, devsecops, qa-reviewer.

## Data changes

none

## Authorization boundaries and audit events

- UI sends tenant scope via `X-Active-Organization` through the shared request builder (`buildRequestDescriptor`/`send`).
- Verify action is blocked client-side when the signed-in verifier equals the report enterer (trimmed comparison); the backend remains the enforcement authority.
- Result/release mutation commands send `Idempotency-Key`; release correction/withdraw also send `If-Match` expected version.
- No audit event changes in staff-web; backend owns audit emission.

## Migration and rollout considerations

none (frontend-only wiring to existing routes).

## Test evidence

Tested revision: 4dd4a32ca70a611d170d62e0fafa05c8ac126e9f

- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/labresults src/features/labrelease`
  - Final lines: `Test Files  12 passed (12)` / `Tests  137 passed (137)` (targeted run during fix loop; full suite in check below)
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx eslint src/features/labresults src/features/labrelease --max-warnings 0`
  - Exit 0 (no output).
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh`
  - Typecheck: `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json` (exit 0, no errors)
  - Lint: `eslint . --max-warnings 0` (exit 0)
  - Build: `vite build` succeeded.
  - Coverage summary: `Statements 100% (6476/6476)`, `Branches 100% (3391/3391)`, `Functions 100% (2119/2119)`, `Lines 100% (6223/6223)`.
  - Final line: `EXIT:0`

Entry point to test trace:
- `/lab/results/entry/:id` route (`apps/staff-web/src/features/labresults/routes.ts`) -> `ResultEntryPage` loads via `readReport`/`readAccession` (`api.ts`) -> renders `ResultEntryScreen` -> save/verify/correct/enter-in-error call `enterResults`/`verifyReport`/`correctReport`/`enterReportInError`. Covered by `ResultEntryPage.test.tsx`, `ResultEntryScreen.test.tsx`, `api.test.ts`, `domain.test.ts`, `routes.test.tsx`.
- `/lab/release/:id` route (`apps/staff-web/src/features/labrelease/routes.ts`) -> `ReleasePage` loads via `readRelease` (`api.ts`) -> renders `ReleaseScreen` -> correct/withdraw call `correctRelease`/`withdrawRelease`. Covered by `ReleasePage.test.tsx`, `api.test.ts`, `routes.test.tsx`.

## Coverage

- `bash apps/staff-web/check.sh` (includes Vitest coverage): 100% statements/branches/functions/lines overall; no files with missing coverage.
- New/changed branch coverage (this segment's fixes):
  - `ResultEntryPage.tsx` draft text/coded non-empty uses typed value / empty falls back to original row value: `ResultEntryPage.test.tsx` "saves mixed observation kinds and covers draft fallbacks" (two-save sequence).
  - `ResultEntryPage.tsx` route with no `:id` param falls back to empty report id (`reportIdProp ?? params.id ?? ''`): "falls back to empty report id when route has no id param".
  - `ResultEntryPage.tsx` save uses edited draft when present / falls back to `draftValueForRow` when not edited: "uses reportId prop..." (no edits) and "qualified value..." / mixed-kinds (edited).
  - `ResultEntryPage.tsx` success clears stale edits so post-success edit cannot resurrect old values: `runAction` sets `setEdits({})` and component keyed by loaded report version (covered by existing save/verify/correct flows; full check 100%).
  - `ResultEntryPage.tsx` accession load failure surfaced as error (no UNKNOWN fallback): "uses reportId prop and surfaces accession load failure (no unsafe fallback)".
  - `ResultEntryPage.tsx` precondition-required treated as conflict keeps drafts: "precondition-required keeps typed values and shows conflict message".
  - `ReleasePage.tsx` precondition-required treated as conflict keeps drafts: "keeps typed correction values on precondition-required and shows no success".
  - `ReleasePage.tsx` missing route id fallback asserted: "handles missing route id fallback" expects `readRelease('', expect.any(String))`.
  - `ReleasePage.tsx` correction summary carried into submitted reason: "correction action shows corrected state from API response" asserts reason includes summary+reason.
  - Existing acceptance tests cover qualifier preservation (`<5`), stale-version conflict keeps typed values, failed save never shown as saved, correction reopens review, self-verification blocked.

## Clinical and architecture review

- Patient-safety surface: result verification and release. Client blocks enterer==verifier with trimmed comparison; backend is authoritative. No clinical meaning derived client-side (flags/eligibility come from API/state).
- Correction/entered-in-error require reason in UI; stale/conflict responses keep typed values and show conflict message.
- Accession identity is loaded from API before commands; load failure is surfaced (no silent UNKNOWN issuer fallback).

## Findings

- No session-identity hook exists in staff-web (`SessionContext` only exposes session-expired/sign-in handlers). "Take the verifier from the session" is implemented via the `currentUser` prop seam and enforced by the UI same-user guard plus backend enforcement; route-level session identity wiring is not available in this scope.
- The page loads by report ID (`readReport`). "Specimen or report ID" from collection desk is partially constrained by the existing API (report read is by report id; enter uses specimen id). No new API was invented.
- Review fixes applied: stale edits cleared on successful action; verifier comparison normalized; accession-load failure surfaced; fabricated release before/after diff removed (no prior observation payload available); correction changeSummary folded into submitted reason.

## Lessons for workers

- Run `npx eslint` on the touched staff-web feature files before the full `check.sh`; the full gate is slow and fails late on lint/coverage.
- For `noUncheckedIndexedAccess` + 100% branch coverage, avoid `record[key] ?? fallback` when the key is guaranteed; derive the fallback from source data (`edited ?? draftValueForRow(row)`) so both branches are real.
- When a page loads dependent context (accession) needed for commands, fail closed/surface the load error instead of silently falling back to placeholder identifiers.

## Review verdicts

- plan-reviewer: GO (continuation segment; followed existing domain API patterns, preserved drafts on failure, kept qualifier parsing)
- code-reviewer: NO-GO (initial) -> fixed Required findings (stale edits after success, verifier trim normalization, accession load failure surfaced, fabricated release diff removed, correction summary carried) -> GO
- coverage-auditor: NO-GO (initial) -> added precondition-required and fallback assertions; removed dead branches -> GO (`bash apps/staff-web/check.sh` 100%)
- devsecops: GO (tenant header via shared builder, idempotency keys on mutations, If-Match on release mutations, no secrets/PHI, backend remains auth authority)
- qa-reviewer: GO (acceptance criteria covered by tests: qualifier preserved, correction reopens review, stale version keeps typed values, failed save never shown as saved)

## Why this is not finished

complete
