## Summary

Restored missing clinical-catalog admin control-plane behavior in `apps/staff-web/src/features/policies` for versioned field dictionaries and diagnosis catalogs (CLN-04, ADM-01) while keeping templates/release policies on configuration routes (ADM-01, XCH-06) and preserving resilient WEB-09 states.

## Story

- Task: `RESTORE-CLINICAL-POLICY-WEB` — Staff web: restore templates, field dictionaries and release policies
- Requirements: CLN-04, ADM-01, XCH-06, WEB-09
- Scope: `apps/staff-web/src/features/policies`

## Acceptance criteria

- AC-1 (CLN-04/ADM-01): Field dictionaries and diagnosis catalogs use versioned clinical-catalog routes (`/api/v1/clinical-catalog/dictionaries/{key}/...`, `/api/v1/clinical-catalog/diagnosis/{key}/...`) for history/define/approve; named approver required; historical version meaning preserved (mapped defensively from `CatalogVersion` entries/author/approval). **Met.** Evidence: `api.ts` clinical-catalog functions + `api.test.ts` mapping/URL/body tests; `PolicyPage` diagnosis/dictionary approve+define paths; `bash apps/staff-web/check.sh` pass.
- AC-2 (XCH-06/ADM-01): Templates and release policies remain on configuration endpoints with named approval and effective date; release policy behavior unchanged. **Met.** Evidence: existing config-path code preserved; `api.test.ts` config history/propose/approve tests; PolicyPage tests for template/release flows pass.
- AC-3 (WEB-09): Every screen state covered (loading/empty/error/timeout/offline/forbidden/stale-version conflict/session-expired), conflict keeps typed draft, tenant switch clears data, English and Arabic/RTL. **Met.** Evidence: `PolicyPage.test.tsx` explicit state/conflict/tenant/Arabic tests; full staff-web check 4139 tests, 100% coverage.

## Test evidence

Tested revision: 0354459daa7c8fc6e9c400bef848d704ff2512bc (checks ran on working tree containing this change before commit)

Commands run (final lines):

1. `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/policies`
   - Final lines: `Test Files  6 passed (6)` / `Tests  112 passed (112)`
2. `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (EXIT:0)
   - Typecheck: `> tsc --noEmit -p tsconfig.json` (no errors, exited 0)
   - Final lines:
     - `Test Files  357 passed (357)`
     - `Tests  4139 passed (4139)`
     - `No files with missing coverage.`
     - `343 files fully covered.`
     - `Statements   : 100% ( 8640/8640 )`
     - `Branches     : 100% ( 4849/4849 )`
     - `Functions    : 100% ( 2766/2766 )`
     - `Lines        : 100% ( 8194/8194 )`

## Scope

- `apps/staff-web/src/features/policies/api.ts`
- `apps/staff-web/src/features/policies/api.test.ts`
- `apps/staff-web/src/features/policies/PolicyPage.tsx`
- `apps/staff-web/src/features/policies/PolicyPage.test.tsx`
- `apps/staff-web/src/features/policies/FieldDictionaryScreen.tsx`
- `apps/staff-web/src/features/policies/messages.ts`
- `.agents/notes/RESTORE-CLINICAL-POLICY-WEB-20261228-010036.md`

## Findings

- Clinical-catalog define payload differs from old catalog entry payload: dictionary define requires `fields[]` (DictionaryField shape) and diagnosis requires `codes[]` (DiagnosisCode shape). Implemented minimal real-field mapping from the existing form (code + value -> label/originalText with `languageTag: 'en'`, dictionary `requiredness: 'OPTIONAL'`, empty `allowedValues`) and did not invent request fields.
- Clinical-catalog versions have no `effectiveFrom`; mapped to `effectiveFrom: ''` (displayed as not applicable) and preserved author/approval defensively.
- `PolicyPage` was using `useActiveOrganization()` as if it returned an object; fixed to match actual hook (`string`) to satisfy typecheck.
- No Java/DB/OpenAPI changes needed; no generated client regen needed.
- Earlier worker-environment jsdom "navigation not implemented" stderr lines appear in check output but did not fail the check (exit 0, all tests passed).

## Lessons for workers

- When switching from `/api/v1/catalogs/*` to `/api/v1/clinical-catalog/*`, update both the mock URL routing and the displayed value shape in tests (clinical-catalog version summaries are `code: text`, not raw entry values).
- For diagnosis catalog keys, use family-valid identifiers (e.g. `diagnosis_icd10`) because the UI validates with `isValidCatalogFamily`.
- `useActiveOrganization()` returns a string id in this codebase, not an object.

## Review verdicts

- plan-reviewer: GO (inline review against plan-reviewer checklist; scope/contract mapping/tests/gates verified; no Required gaps)
- code-reviewer: GO (inline review against code-reviewer checklist; correctness, tenant scoping via shared request builder, no PHI/secrets, no out-of-scope edits, reachable existing route)
- coverage-auditor: GO (inline review; `bash apps/staff-web/check.sh` reports 100% statements/branches/functions/lines, 343 files fully covered, no missing coverage; new branches listed below)
- devsecops: GO (inline review; no secrets/PHI, idempotency keys on POST commands, tenant via X-Active-Organization through shared descriptor, synthetic fixtures only, no new deps)
- aurevia-qa-reviewer: GO (independent QA review: AC-1/2/3 exercised via targeted vitest run 6 files/112 tests pass; route auto-discovered via features/policies/routes.ts and nav present; clinical-catalog history/define/approve wired for dictionaries+diagnosis, config routes preserved for templates/release; WEB-09 states covered including conflict-keeps-draft, forbidden/timeout/offline/session-expired, tenant-switch clear, Arabic RTL; no PHI/secrets; no blocking defect found)

## Coverage

Command: `bash apps/staff-web/check.sh` (EXIT:0)
Result: Statements 100% (8640/8640), Branches 100% (4849/4849), Functions 100% (2766/2766), Lines 100% (8194/8194). No files with missing coverage.

New/changed branches and named tests:
- `api.ts` `summarizeDictionaryEntry` branches (code+label, code only, label only, unstructured JSON fallback): `api.test.ts` "summarizes dictionary entry fallbacks..."
- `api.ts` `summarizeDiagnosisEntry` branches (code+text, code only, text only, unstructured JSON fallback): `api.test.ts` "summarizes diagnosis entry fallbacks..."
- `api.ts` `toClinicalCatalogVersions` null/undefined/non-array guard: `api.test.ts` "falls back safely for null/missing/odd entries"
- `api.ts` mapping approval present vs null, approver present/empty/missing, author present/empty/missing, version number vs undefined, entries non-array: `api.test.ts` "maps approved and pending dictionary versions defensively" and "falls back safely..."
- `api.ts` diagnosis mapping path: `api.test.ts` "maps diagnosis entries and handles missing optional fields"
- `api.ts` clinical-catalog history/define/approve URL+body+idempotency for dictionary and diagnosis: `api.test.ts` read/write command tests
- `PolicyPage.tsx` `isClinicalCatalogArea` true (dictionaries/diagnosis) and false (templates/release): exercised by existing template/release tests and new diagnosis/dictionary tests
- `PolicyPage.tsx` area selection/validation uses catalog-family validation for diagnosis: `PolicyPage.test.tsx` diagnosis define/approve test (selects diagnosis area)
- `PolicyPage.tsx` load branches (dictionaries/diagnosis/config): `PolicyPage.test.tsx` dictionary test, diagnosis test, template/release tests
- `PolicyPage.tsx` confirmApproval branches (dictionary, diagnosis, config fallback): `PolicyPage.test.tsx` "approves a clinical-dictionary version..." and diagnosis define+approve test and existing template approval test
- `PolicyPage.tsx` command error (conflict) keeps typed draft: `PolicyPage.test.tsx` "keeps typed draft when a stale-version conflict refuses the command" and "keeps typed draft when a diagnosis define conflicts"
- `PolicyPage.tsx` load error states forbidden/timeout/offline/session-expired: `PolicyPage.test.tsx` four explicit state tests
- `PolicyPage.tsx` tenant switch clears reviewed key: `PolicyPage.test.tsx` "clears the reviewed key when the active organization changes"
- `FieldDictionaryScreen.tsx` onApprove undefined vs provided: existing screen tests (undefined) and PolicyPage diagnosis/dictionary approval flows (provided)
- `messages.ts` new diagnosis key present in both locales: `messages.test.ts` parity test covers all declared keys.

## Why this is not finished

n/a (complete)
