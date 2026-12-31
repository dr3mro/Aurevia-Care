# RESTORE-PRESCRIPTIONS-WEB — Staff web: restore prescribing

## Summary
- Restored/verified staff-web prescribing feature in `apps/staff-web/src/features/prescriptions` for RX-01, RX-02, WEB-09.
- Current implementation already uses contract-correct endpoints (`/api/v1/prescription-drafts`, `/api/v1/drug-catalog/search`, `/api/v1/prescriptions/{id}/attest|transmit|verify-partner-status|retry|printable`) with shared `buildRequestDescriptor`/`send`/`TransportError`, generated OpenAPI types, Idempotency-Key on POSTs, and If-Match on versioned commands. No raw fetch, no old endpoints.
- Small test gap closed (per plan review): added explicit offline WEB-09 coverage for PrescriptionPage and timeout/offline command-error coverage for PrescribingPanel. No production code changed.

## Requirement mapping (acceptance)
- RX-01: draft create (`createDraft`), drug catalog search (`searchDrugCatalog`), allergy check (`checkAllergies`) with conflict/warning/unresolved/unknown/cross-reactivity/incomplete findings and override reason required; medication selection (`selectMedication`) with If-Match version; prescription creation from draft.
- RX-02: prescriber attestation (`attestPrescription`), transmit (`transmitPrescription`) with channel, printable (`getPrintablePrescription`), ambiguous transmission shows verify-before-retry notice and disables blind resend; verify partner status (`verifyPartnerStatus`) and retry (`retryPrescription`) only when partner absent + verified same submission + `retryAllowed` (`retryPolicy.ts`).
- WEB-09: PrescriptionPage uses `ApiPage` states (loading, empty, error with correlation id+retry, timeout/offline, forbidden, session-expired). Conflict keeps typed work with compare/reload/copy. Tenant switch remounts by org+id key. EN/AR labels. Panel shows command errors (including timeout/offline/forbidden/session-expired) and keeps typed work on stale conflict.

## Tested revision
Tested revision: ec18e075a4857c0c911930594b79b2706eea099b

## Test evidence
Exact commands run (and final lines):

1. `cd apps/staff-web && npx vitest run --reporter=verbose src/features/prescriptions` (targeted)
   - Final lines: `Test Files  5 passed (5)` / `Tests  39 passed (39)` / `EXIT:0`

2. `cd apps/staff-web && npx vitest run --coverage --coverage.include='src/features/prescriptions/**' --reporter=verbose src/features/prescriptions` (targeted coverage, after adding offline tests)
   - Final lines: `Test Files  5 passed (5)` / `Tests  40 passed (40)` / `Statements   : 100% ( 322/322 )` / `Branches     : 100% ( 274/274 )` / `Functions    : 100% ( 145/145 )` / `Lines        : 100% ( 172/172 )` / `EXIT:0`

3. `bash apps/staff-web/check.sh` (repo root; includes generated API types check, typecheck, lint, build, bundle budget, vitest coverage)
   - Typecheck lines: `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json` (exited 0)
   - Final lines: `Test Files  376 passed (376)` / `Tests  4347 passed (4347)` / `Statements   : 100% ( 9778/9778 )` / `Branches     : 100% ( 5568/5568 )` / `Functions    : 100% ( 3151/3151 )` / `Lines        : 100% ( 9050/9050 )` / `EXIT:0`

## Coverage
Command/result: see Test evidence #2 (prescriptions-scope 100%) and #3 (full staff-web check 100%).
New/changed branches (this pass, tests only) and tests:
- `PrescriptionPage.test.tsx` — offline transport error branch in ApiPage error rendering: `PrescriptionPage states > shows offline error state` (asserts error state + correlation id `corr-off`).
- `PrescribingPanel.test.tsx` — timeout command-error branch: `PrescribingPanel > shows timeout and offline command errors` (asserts command-error shows `timeout`).
- `PrescribingPanel.test.tsx` — offline command-error branch: `PrescribingPanel > shows timeout and offline command errors` (asserts command-error shows `offline`).

Existing scope branch coverage (already 100%, unchanged production code) is proven by the prescriptions coverage run above; key mapped behaviors: loading/empty/error/timeout/offline/forbidden/session-expired (PrescriptionPage states tests), stale conflict compare/reload/copy keeps typed work (page+panel conflict tests), tenant switch clears data (page+panel tenant tests), EN/AR labels (page+panel Arabic tests), ambiguous no blind resend + verify absent + retry guarded (page/panel ambiguous tests + retryPolicy.test.ts), allergy conflict/warning/unresolved/unknown/cross-reactivity/incomplete + override required (panel tests), nullish/empty/non-TransportError/missing-submission guards (panel/page/api/retryPolicy tests).

## Review verdicts
- plan-reviewer: GO (after fixes: added explicit offline tests, recorded be171ca48^ comparison, confirmed mount/reachability, completed notes evidence/commands)
- code-reviewer: GO
- coverage-auditor: GO (after fixing 3 Required assertion gaps: api search query/formulation params asserted; PrescriptionPage/PrescribingPanel noEvents asserted)
- devsecops: GO
- qa-reviewer: GO (independent read-only review: route/API wiring reachable, shared transport with idempotency+If-Match+tenant, RX-01/RX-02/WEB-09 behaviors and negative/conflict/tenant/ambiguous-no-blind-resend cases evidenced by code+tests; no blocking defects)

## Findings
- be171ca48^ comparison (required): old `be171ca48^:apps/staff-web/src/features/prescriptions` contained a different structure (`PrescriptionsScreen/PrescriptionsPage/AllergyWarning/DraftForm/DrugCatalogSearch/StatusTimeline/domain/fixtures/components tests`) and used old endpoints per task (`/prescriptions/{id}/submit`, `/reconcile`, `/catalogs/drugs`). Current scope files are the rebuilt contract-aligned version (different file set) using `/prescription-drafts*`, `/drug-catalog/search`, `/prescriptions/*/attest|transmit|verify-partner-status|retry|printable`. No old endpoint strings remain in scope; no restore delta needed beyond keeping the contract-aligned implementation.
- Reachability: `apps/staff-web/src/features/prescriptions/routes.ts` exports `/pharmacy/prescriptions/:id`; `apps/staff-web/src/app/routes.tsx` auto-discovers `../features/*/routes.ts` via `import.meta.glob` and merges routes (confirmed by reading). `PrescribingPanel` is exported from `features/prescriptions/index.ts` for chart mounting; no chart file imports it yet (chart mount is outside scope). Task request/finding: wire `PrescribingPanel` into the patient chart surface when that chart slice is available.
- Plan-reviewer NO-GO gaps addressed: be171ca48^ comparison recorded; offline WEB-09 state explicitly tested; reachability checked; notes use prompt-specified path and include tested revision/commands/coverage/verdicts/findings.
- Security: no PHI/credentials logged; errors normalized via TransportError (no body). Correlation ID shown as safe metadata. Idempotency-Key on all mutating POSTs; If-Match on versioned commands. Tenant header via shared client; tenant switch remount clears state.

## Lessons for workers
- For WEB-09, do not treat timeout and offline as the same named case in tests: `TransportError.kind` distinguishes them even when ApiPage renders the same error view; add an explicit offline test to satisfy the state list.
- When a task says "recover from old commit but do not restore unchanged", diff the old file set against the current contract first; the rebuilt file names may differ, so record file-level evidence instead of copying blindly.

## Task requests
```task-requests
[
  {
    "title": "Mount PrescribingPanel in patient chart",
    "details": "PrescribingPanel is exported from apps/staff-web/src/features/prescriptions/index.ts but no chart surface imports it. Mount it in the patient chart prescribing surface with patientId/encounterReference/destination context and confirm RBAC/tenant behavior.",
    "scope": "apps/staff-web/src/features/chart,apps/staff-web/src/features/prescriptions/index.ts",
    "depends": ["RESTORE-PRESCRIPTIONS-WEB"]
  }
]
```


## Fix pass (coverage-auditor NO-GO addressed)
- Fixed Required: `api.test.ts` now asserts `query=amox` and `formulation=tab` for `searchDrugCatalog`.
- Fixed Required: `PrescriptionPage.test.tsx` "shows loading then ready" asserts `noEvents`.
- Fixed Required: `PrescribingPanel.test.tsx` attest flow asserts `noEvents` when refresh returns empty events.
- Re-ran targeted prescriptions tests + coverage and full `bash apps/staff-web/check.sh`.
  - Targeted: `cd apps/staff-web && npx vitest run --coverage --coverage.include='src/features/prescriptions/**' --reporter=verbose src/features/prescriptions` => EXIT 0, 5 files / 40 tests passed, Statements 100% (322/322), Branches 100% (274/274), Functions 100% (145/145), Lines 100% (172/172).
  - Full: `bash apps/staff-web/check.sh` => EXIT 0, 376 test files / 4347 tests passed, Statements 100% (9778/9778), Branches 100% (5568/5568), Functions 100% (3151/3151), Lines 100% (9050/9050), typecheck `tsc --noEmit -p tsconfig.json` passed.
