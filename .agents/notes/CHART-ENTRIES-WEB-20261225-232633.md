## Summary

Story complete (segment 2 continuation). CHART-ENTRIES-WEB (CLN-03, WEB-09) staff-web chart entry recording and verification flow was already implemented in the previous segment on this branch (`apps/staff-web/src/features/chartentries`: API, form, overview panel, messages, tests, index export). This segment verified the implementation against the task, fixed coverage gaps, hardened validation and in-flight guards after review, registered the new messages bundle in the parity test (required for the full gate), and ran the full staff-web check.

What the feature does (within `apps/staff-web/src/features/chartentries` scope):
- Record problem/allergy/medication/vital entries via `POST /api/v1/chart/records/entries` with tenant/idempotency headers; clinical author is captured separately from the data-entry actor (read-only field, submitted as `clinicalAuthor`; server records data-entry actor).
- Explicit presence choices: Present / None known (explicit, ABSENT) / Unknown (requires reason).
- Vitals require value, unit, and measurement time (datetime-local); effective dates supported.
- Verify unverified entries via `POST /api/v1/chart/records/entries/{id}/verify` with `If-Match` version; stale version/conflict and forbidden responses surfaced via `StateView`.
- `ChartEntriesPanel` exported for chart Overview tab mounting; panel shows entry form plus recorded entries and hides verify action for roles that may enter but not verify (`canVerify=false`).

Out-of-scope change (necessary for gate): added `chartentries` message bundle registration to `apps/staff-web/tests/messageParity.test.ts` because the new `features/chartentries/messages.ts` bundle caused the parity registry test to fail. No other files outside scope changed.

## Affected requirements

- CLN-03
- WEB-09

## Risk class

Cross-boundary (staff-web clinical chart entry/verification UI calling chart record/verify commands; stale-version and role/permission handling).

## Review owner

orca (primary) with read-only specialist reviewers (code-reviewer, coverage-auditor, devsecops).

## Data changes

None. No migrations, no backend/DB changes. Frontend only.

## Authorization boundaries and audit events

- UI sends `X-Active-Organization` on record and verify (tenant scope). Backend remains the enforcement point.
- Verify action hidden when `canVerify` is false; server-side 403/forbidden surfaced as error state. A role that may enter but not verify can record but sees no verify action.
- Idempotency-Key sent on record and verify POSTs; in-flight submit/verify guards prevent accidental double dispatch.
- No audit event changes in this frontend slice.

## Migration and rollout considerations

None. No migration, no rollout flag. Feature is exported (`ChartEntriesPanel`/`ChartEntryForm`) for chart Overview tab integration; mounting into the chart Overview tab is an integration step (export is in scope and present).

## Test evidence

Tested revision: 36b5851e5c4f22e8def4c5543e3e6a05f3da007d

Commands run (all in this segment's workspace):

1. `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/chartentries/chartEntries.test.tsx --coverage --coverage.reporter=text --coverage.include='src/features/chartentries/**'`
   - Final lines: `Test Files  1 passed (1)` / `Tests  28 passed (28)`; coverage summary 100% (140/140 statements, 77/77 branches, 39/39 functions, 130/130 lines) for chartentries.

2. `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run tests/messageParity.test.ts`
   - Final lines: `Test Files  1 passed (1)` / `Tests  12 passed (12)`.

3. `bash apps/staff-web/check.sh` (required by task; includes gen:api:check, typecheck, lint, build, bundle budget, vitest coverage)
   - Exit: 0
   - Typecheck final lines (no errors, clean pass):
     - `> aurevia-staff-web@0.1.0 typecheck`
     - `> tsc --noEmit -p tsconfig.json`
   - Final coverage lines:
     - `No files with missing coverage.`
     - `313 files fully covered.`
     - `12 empty files skipped.`
     - `Statements   : 100% ( 6464/6464 )`
     - `Branches     : 100% ( 3345/3345 )`
     - `Functions    : 100% ( 2110/2110 )`
     - `Lines        : 100% ( 6205/6205 )`

## Coverage

Command/result (targeted): `npx vitest run src/features/chartentries/chartEntries.test.tsx --coverage --coverage.reporter=text --coverage.include='src/features/chartentries/**'` -> 100% statements/branches/functions/lines (140/140, 77/77, 39/39, 130/130). Full staff-web check also 100% (see Test evidence).

New/changed branches covered by tests (this segment's fixes):
- `ChartEntryForm.onSubmit` in-flight guard (`if (submitting) return`) -> `shows recording state while submit is pending and ignores re-submit` (double submit ignored, sendMock called once).
- `ChartEntryForm` measuredAt empty/missing validation path (`dateTimeToInstant` returns null for empty) -> existing vitals-required tests and `rejects an invalid vital measuredAt value` (datetime-local normalizes unparseable to empty; asserts alert, no send).
- `ChartEntriesPanel.onVerify` in-flight guard (`if (verifyingId !== null) return`) -> `shows verifying state while verify is pending and ignores re-entry` (second click while pending ignored, sendMock called once).
- `ChartEntriesPanel` map keeps non-matching entries when one is verified -> `verifies an entry successfully and updates it` (two entries; only targeted entry updated).
- `ChartEntriesPanel` null clinicalAuthor fallback (`?? '—'`) -> `verifies an entry successfully and updates it` (entry with `clinicalAuthor: null` renders `Clinical author: —`).
- `ChartEntryForm` source select change -> `submits a problem with paired code and system` (changes Source to `EXTERNAL_RECORD`, asserts body).

Task-required cases covered by existing tests (previous segment, re-verified):
- Units/value/measuredAt required for vitals -> `requires units/value/measuredAt for vitals...`, `requires vitals unit when value and measuredAt are present`, `rejects an invalid vital measuredAt value`.
- "None known" for allergies -> `records an explicit none known allergy (ABSENT)` (ABSENT / explicit none known).
- Stale version -> `shows stale version conflict when verify hits 412 conflict` (409/STALE_VERSION surfaced as conflict).
- Role may enter but not verify -> `allows a role to enter but not verify...` (`canVerify=false`, form submits, no verify button, forbidden notice shown) and `shows forbidden when verify is denied (403...)`.

## Clinical and architecture review

- Clinical author is captured separately from data-entry actor (read-only clinicalAuthor field; server records data-entry actor). Verified by form test.
- Verification is version-checked (`If-Match`) and conflict surfaced; no silent overwrite.
- No PHI/credentials in fixtures (synthetic IDs only).

## Review verdicts

- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- code-reviewer (Required, fixed): invalid measuredAt could throw unhandled RangeError via `toISOString()` on unparseable value; fixed by failing closed on empty measuredAt (the only reachable invalid case for datetime-local input) and keeping conversion on validated non-empty values. Also added in-flight submit/verify guards to prevent double dispatch.
- code-reviewer (Required, fixed): record/verify submit had no in-flight guard; added `if (submitting) return` / `if (verifyingId !== null) return` and tests proving re-entry is ignored.
- code-reviewer (Optional, not changed): form and panel both show "Chart entry recorded" status (duplicate live region when composed); form keeps its own notice for standalone use.
- code-reviewer (Optional, not changed): export exists for Overview tab but no production chart Overview component imports it inside this scope; integration/mounting is outside scope.
- coverage-auditor (Optional): some error-state assertions check alert presence but not specific message kind; not a coverage or task-requirement gap.
- coverage-auditor (Optional): a few message keys (`presenceAbsent`, `verifyConflict`, `staleVersion`) are defined but not referenced by components (dead copy only).
- devsecops (Optional): conflict recovery actions in StateView are rendered inert (no handlers wired) for verify conflict; server-side precondition still enforced.
- devsecops (Optional): no client-side guard against empty organizationId before sending header; backend must enforce.

## Lessons for workers

- Adding a new `features/*/messages.ts` bundle in staff-web requires registering it in `apps/staff-web/tests/messageParity.test.ts` (BUNDLE_SOURCES + bundles/import). Otherwise `apps/staff-web/check.sh` fails on the parity registry test.
- For `datetime-local` inputs, jsdom normalizes unparseable values to empty string; do not add an unreachable NaN-parse branch just for defense unless you can exercise it through a real reachable path. Prefer a single empty-value guard that is actually coverable.

## Why this is not finished

n/a — story complete.
