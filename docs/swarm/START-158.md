# START-158 · API: edge-case tests for `PatientService`

PR #1985, tested branch tip 9ce0040dc78c3da2353ce701b14e022186e9197d.

Task: START-158

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-158 API: edge-case tests for `PatientService`

## Summary
- Added `PatientServiceEdgeCasesTest` (test-only) characterizing missing `PatientService` edge cases for PAT-01/ARC-02: max-length accepted inputs, empty/null/blank-safe invalid inputs, Arabic/RTL/emoji name and identifier handling, wrong-role denial on search/get (clinician lacks PATIENT_READ), absent-id generic not-found concealment (mock-only), and civil-date-only DOB behavior (offset datetimes rejected).
- No production code, existing tests, contracts, or migrations changed.
- Not applicable (no such input in PatientService): stale version precondition, idempotency key, time zone/DST/facility time fields. Nearest real protection for idempotency/natural key is MRN conflict (already covered by existing tests).

## Affected requirements
- PAT-01 (patient identity/registration/read/search behavior)
- ARC-02 (tenant isolation context: absence is concealed as generic not-found by service; PostgreSQL FORCE RLS evidence is owned by real DB tests, not this mock-based unit test)

## Risk class
- Routine (test-only characterization; no production behavior change)

## Review owner
- orca (worker) with read-only reviewer verdicts recorded below

## Data changes
- none

## Authorization boundaries and audit events
- none changed; tests assert existing DENIED audit behavior for clinician role on PATIENT_READ (search/get) and existing NOT_FOUND/SUCCESS audit outcomes.

## Migration and rollout considerations
- none

## Test evidence
Tested revision: 0968468d4f1f433284212c5388edfd118bf77f07

Commands run (targeted only; no full `mvn verify`, no `scripts/check.sh`):
1. `git merge --no-edit origin/main`
   - Final line: `Already up to date.`
2. `mvn -f apps/api/pom.xml -pl . -Dtest='PatientServiceTest,PatientNegativePathsTest,PatientServiceEdgeCasesTest' test`
   - Final lines:
     - `[INFO] Tests run: 16, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.113 s -- in com.aurevia.patient.PatientServiceTest`
     - `[INFO] Tests run: 14, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.056 s -- in com.aurevia.patient.PatientServiceEdgeCasesTest`
     - `[INFO] Tests run: 47, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`
3. `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
   - Final lines:
     - `[INFO] BugInstance size is 0`
     - `[INFO] Error size is 0`
     - `[INFO] No errors/warnings found`
     - `[INFO] BUILD SUCCESS`
4. Re-run after minor test cleanup (eq(ORG) + aligned DOB stub): `mvn -f apps/api/pom.xml -pl . -Dtest='PatientServiceTest,PatientNegativePathsTest,PatientServiceEdgeCasesTest' test`
   - Final lines:
     - `[INFO] Tests run: 47, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

## Coverage
Command (touched test class / patient service package behavior): `mvn -f apps/api/pom.xml -pl . -Dtest='PatientServiceTest,PatientNegativePathsTest,PatientServiceEdgeCasesTest' test` (47 tests, 0 failures). SpotBugs clean (0). No production Java changed; full JaCoCo gate is for integrator/Delivery.

New/changed behavior cases and tests (each asserts outcome):
- Max-length accepted (boundary pass): `registerAcceptsMaximumLengthNameMrnAndIssuer` (name 120/MRN 64/issuer 32; asserts returned MRN/issuer and insert/audit SUCCESS called with expected args); `getAcceptsMaximumLengthIdentifier` (id 64; asserts returned id and audit SUCCESS); `searchAcceptsMaximumLengthName` (name 120; asserts 1 result, search called with normalized name, audit SUCCESS).
- Empty/null input rejected (422): `registerRejectsEmptyStrings` (empty name/mrn/issuer/dob -> INVALID_NAME/MRN/ISSUER/DOB); `registerRejectsNullRequiredFields` (null name/mrn/issuer/dob+null reason -> same codes); `getAndSearchRejectEmptyAndNullInput` (empty/null/blank-space id -> INVALID_ID; empty/null search name -> INVALID_NAME).
- Blank-but-safe rejected (spaces not allowed by MRN/issuer/id patterns; dob isBlank): `registerRejectsBlankMrnIssuerAndDob` ("   " mrn/issuer -> INVALID_MRN/INVALID_ISSUER; "   " dob with null reason -> INVALID_DOB).
- Arabic/RTL/emoji: `registerAcceptsArabicNameAndPreservesOriginalSpelling` (Arabic name accepted; original display name preserved; normalize strips combining hamza mark as existing NFD behavior and insert receives normalized value; audit SUCCESS). `rejectsRtlMarkAndEmojiInName` (RTL mark/emoji in name and RTL in search -> INVALID_NAME). `rejectsArabicAndEmojiInMrnAndIssuer` (Arabic/emoji in MRN/issuer -> INVALID_MRN/INVALID_ISSUER).
- Wrong role (active membership, clinician lacks PATIENT_READ): `searchDeniesClinicianRoleAndAudits` (403 FORBIDDEN, audit PATIENT_READ/SEARCH/DENIED, search never called); `getDeniesClinicianRoleAndAudits` (403 FORBIDDEN, audit PATIENT_READ/id/DENIED, findById never called).
- Cross-tenant/absent identifier concealment (mock-only, not RLS proof): `getAbsentIdentifierIsGenericNotFound` (empty lookup -> 404 NOT_FOUND generic "patient not found", audit NOT_FOUND). Comment states mock cannot prove PostgreSQL FORCE RLS; ARC-02 DB tests own isolation evidence.
- Civil DOB only / no timezone field: `registerRejectsDateTimeWithOffsetAndAcceptsCivilDate` (offset datetime `...Z` and `...+02:00` -> INVALID_DOB; civil `1990-01-01` accepted, insert called with civil date and audit SUCCESS).

## Clinical and architecture review
- none (test-only; no clinical workflow or architecture change). Space-only name validation bug reported in Findings/Why not finished.

## Review verdicts
- plan-reviewer: GO (after required-gap fixes: explicit commands/results, DOB combinations explicit, observable assertions, concrete clinician DENIED audits, mock-only RLS note)
- code-reviewer: GO (after false-positive clarification: no search("   ") asserted; get("   ") correctly rejects via MRN pattern; optional eq(ORG)/DOB stub/audit fix applied)
- coverage-auditor: GO (all new tests assert outcomes; space-only-name real bug documented as not-finished per rule, not cemented; optional audit assertion already present)
- devsecops: GO (no secrets/PHI, synthetic data only, no deps/suppressions; mock-only RLS caveat correctly documented)
- aurevia-qa-reviewer: GO (independent QA review: edge cases map to actual PatientService inputs; N/A cases justified with named missing inputs/nearest protections; evidence/commands specific; whitespace-only-name bug reported not cemented; mock-only RLS caveat honest)

## Findings
- Space-only name is accepted by current validation: `PatientService.validateName` uses `[\\p{L}\\p{M} '.-]{2,120}` which allows space characters, so a name like `"   "` (three spaces) passes validation and normalizes to an empty search string. Not asserted (would cement questionable behavior); not changed (out of scope / no production changes). Reported for follow-up.
- Arabic normalization is destructive for some Arabic letters: NFD + combining-mark stripping converts ALEF WITH HAMZA ABOVE (U+0623) to ALEF (U+0627). Test asserts this existing behavior (original spelling preserved in displayName; normalized form is stored for search).
- Cross-tenant isolation (ARC-02) cannot be proven by mocked repository unit tests; the new absent-id test proves only service concealment (generic 404). Real PostgreSQL FORCE RLS evidence remains with DB integration tests.
- Stale-version and idempotency-key cases are not applicable: PatientService has no version precondition or idempotency-key input. Nearest real protection is MRN natural-key conflict (existing tests).

## Lessons for workers
- For PatientService edge cases, check regex behavior before asserting: spaces are allowed by the name pattern, so whitespace-only multi-space names currently pass validation (likely bug) while MRN/issuer/id reject spaces. Also Arabic NFD normalization strips hamza/combining marks.
- Run targeted patient tests with `mvn -f apps/api/pom.xml -pl . -Dtes
