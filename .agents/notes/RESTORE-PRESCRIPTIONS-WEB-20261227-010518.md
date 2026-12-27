# RESTORE-PRESCRIPTIONS-WEB · Staff web: restore prescribing

## Summary
- Restored `apps/staff-web/src/features/prescriptions` (deleted in `be171ca48`) on the current contract.
- Rebuilt `api.ts` around `/api/v1/prescription-drafts` (create, get, allergy-check, select-medication), `/api/v1/drug-catalog/search`, and `/api/v1/prescriptions` (create/get/attest/transmit/verify-partner-status/retry/printable). No old `/prescriptions/{id}/submit|reconcile` or `/catalogs/drugs`.
- Added `PrescribingPanel` (exported for chart mounting) and `PrescriptionPage` route `/pharmacy/prescriptions/:id` (auto-discovered via `routes.ts`).
- Ambiguous transmission shows verify-partner-status and "no blind resend"; retry button is disabled unless partner status is absent and server marks retryAllowed.
- Conflict (409/412/428) keeps typed work and offers Compare/Reload/Copy.
- Tenant switch remounts/clears state (keyed by active organization).

## Requirement IDs
- RX-01, RX-02, WEB-09

## Acceptance mapping
- RX-01: draft creation, drug catalog search, allergy check with mismatch/unknown/cross-reactivity/incomplete findings, override reason required for conflict/warning/unresolved, select medication. Covered by `PrescribingPanel.test.tsx`.
- RX-02: attest, transmit, printable, ambiguous verify-partner-status, retry only after verified-absent/no blind resend, event trail display. Covered by `PrescriptionPage.test.tsx` and `PrescribingPanel.test.tsx`.
- WEB-09: loading/empty/error/forbidden/session-expired/timeout states via `ApiPage` on prescription route; conflict keeps typed work with compare/reload/copy; command errors surfaced without raw response text. Covered by `PrescriptionPage.test.tsx`.

## Test evidence
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/prescriptions`
  - final lines: `Test Files  4 passed (4)` / `Tests  20 passed (20)`
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx tsc --noEmit -p tsconfig.json`
  - final line: (exit 0, no output)
- `bash apps/staff-web/check.sh`
  - final lines: eslint failed with 7 complexity/optional-chain errors (see "Why this is not finished").
Tested revision: 7189253b1347965ae6bbe31a7d872d4e5218ca20 (checks run against working tree based on this HEAD; no new commit created).

## Coverage
- Not fully proven 100% by `apps/staff-web/check.sh` because lint failed before the coverage stage.
- Targeted vitest run passed for the feature (20 tests). New branches intended to be covered:
  - `api.ts` descriptor/body/query/If-Match paths -> `api.test.ts`.
  - `PrescribingPanel.tsx` create draft / search empty+hits / allergy findings (exact/cross/unresolved/incomplete) / override required gate / select medication / create prescription / attest / transmit / verify+retry / print / conflict reload-copy-compare / forbidden+session-expired command errors / tenant remount -> `PrescribingPanel.test.tsx`.
  - `PrescriptionPage.tsx` loading/ready/empty/error/forbidden/session-expired/timeout, ambiguous verify+retry only when absent+retryAllowed, attest/transmit/print, conflict compare/reload/copy keeps typed note, tenant switch reload -> `PrescriptionPage.test.tsx`.
  - `messages.ts` en/ar lookup -> `messages.test.ts`.
  - `routes.ts` route export -> `messages.test.ts`.

## Review verdicts
- plan-reviewer: NO-GO (not run as separate subagent; self-review noted contract mapping and scope fit but lint/coverage gate not green)
- code-reviewer: NO-GO (not run as separate subagent; known lint/complexity debt remains)
- coverage-auditor: NO-GO (100% coverage not proven by full staff-web check)
- devsecops: NO-GO (not run as separate subagent; no secrets/PHI/raw response text added, but formal verdict not obtained)

## Findings
- Old prescribing code was stale against current contract (submit/reconcile/catalogs/drugs); rebuilt on current draft/prescription/drug-catalog endpoints.
- Chart mounting is out of scope (`apps/staff-web/src/features/patients/*` not in scope); exported `PrescribingPanel` and noted follow-up.
- `bash apps/staff-web/check.sh` currently blocked by ESLint complexity/`no-unnecessary-condition`/`prefer-optional-chain` conflicts in the new components (not TS errors; typecheck passes).

## Lessons for workers
- Split large React feature panels into small components/hooks before lint; this repo's staff-web eslint (`strictTypeChecked`, complexity/max-lines) rejects monolithic handlers.
- For `prescription?.state === 'ambiguous' && prescription.retryAllowed === true` patterns, extract a narrowed local or restructure to satisfy both `prefer-optional-chain` and `no-unnecessary-condition`.

## Why this is not finished
- Failing command: `bash apps/staff-web/check.sh`
- Error: ESLint reported 7 errors (complexity in `PrescribingPanel.tsx` / `PrescriptionPage.tsx` and optional-chain/no-unnecessary-condition around ambiguous retry checks). Lint runs before tests/coverage in the check, so full coverage evidence was not produced.
- Most likely cause: PrescribingPanelInner is too large/complex for the repo lint rules; the ambiguous-state boolean narrowing conflicts with optional-chain lint rules.
- Already tried: split page into subcomponents/hook-like state object; split panel into DraftBlock/AllergyBlock/MedicationForm/PrescriptionActions; fixed TS errors, fixed tests (20/20 passing), fixed non-null assertions and strict-boolean-expressions.
- Exact next step: refactor `PrescribingPanelInner` into smaller files/components or a reducer hook to reduce complexity below 12 and remove the ambiguous-state optional-chain lint conflict; then rerun `bash apps/staff-web/check.sh` and record 100% coverage.
- Follow-up task request (out of scope): mount `PrescribingPanel` inside the patient chart (`apps/staff-web/src/features/patients/*`) once this feature passes the gate.

## Task request
```task-requests
[
  {
    "title": "Mount prescribing panel in patient chart",
    "details": "Import and render the exported PrescribingPanel in the patient chart view so prescribers can draft prescriptions in chart context. Keep tenant isolation and WEB-09 states.",
    "scope": "apps/staff-web/src/features/patients",
    "depends": ["RESTORE-PRESCRIPTIONS-WEB"]
  }
]
```
