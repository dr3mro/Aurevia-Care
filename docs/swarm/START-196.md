# START-196 · API: edge-case tests for `DrugCatalogController`

PR #2030, tested branch tip 9ddfcb19efa40a82ffdb8dfe52322a7360ad6962.

Task: START-196

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-196 — DrugCatalogController edge-case tests

## Summary
- Added controller-level edge-case tests for read-only drug-catalog search endpoints (`GET /api/v1/drug-catalog/search`, `GET /api/v1/drug-catalog/search-with-version`) covering RX-01/ARC-02 validation, role/membership denial, and safe empty-result behavior.
- No production code, existing test, contract, or migration changed. Scope limited to the new test file.

## Requirements
- RX-01: drug-catalog search is read-only, versioned/effective catalog lookup; invalid input rejected; no selection mutation.
- ARC-02: tenant/role authorization enforced before data access; denied actions audited; tenant isolation is enforced by TenantContext + PostgreSQL FORCE RLS (real RLS proven by real-PostgreSQL integration tests; this mock-backed controller test proves only service/interceptor concealment/denial decisions).

## Acceptance mapping
1. Read controller/service/existing tests and identified gaps: no controller-level tests for DrugCatalogController; existing coverage was service-level (`PrescriptionServiceEdgeCasesTest`, `VersionedPrescriptionCatalogTest`) and HTTP security integration (`PrescriptionHttpSecurityTest`) but missed controller-boundary edge cases for absent/blank/max/oversized/unicode inputs, missing-subject 401, wrong-role DENIED audit/no-repo-touch, and inactive-membership denial on both endpoints.
2. New `DrugCatalogControllerEdgeCasesTest` uses same MockMvc standalone style/fixtures as `PrescriptionControllerEdgeCasesTest` (real controller+service+TenantContextInterceptor+ApiErrorHandler, mocked repo/audit/TransactionTemplate, fixed clock).
3. Asserted only current observable behavior. No real bug found.
4. No production code/existing test/contract/migration changed. Targeted tests and SpotBugs run (evidence below).
5. No missing dependency blocked completion.

## N/A case mapping (no fabricated tests)
- Stale version / If-Match: N/A — GET catalog search endpoints have no version precondition / If-Match input and no draft mutation.
- Same idempotency key twice / concurrently: N/A — GET endpoints, no idempotency-key field; HTTP replay/idempotency is not part of this contract.
- Identifier from another tenant (must look like not found): N/A — no resource identifier in path/request; tenant is derived from TenantContext and enforced by PostgreSQL FORCE RLS. Mock-based tests prove concealment/authorization wiring only, not RLS.
- Dates at midnight / DST changes / different facility time zones: N/A as request fields — no date/time/facility-time-zone request field exists. Nearest real protection is catalog effective-window evaluation using fixed `clock.instant()` (covered at service level). Added one deterministic fixed-clock wiring smoke test at a DST spring-forward instant; it does not claim timezone request-field coverage.

## Test evidence
Tested revision: 3952586cee94019b6dcef1eed3927111190b34a6 (tests run on this HEAD plus the uncommitted scoped test file; no production code changed)

Commands run:
- `git merge --no-edit origin/main`
  - `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest=DrugCatalogControllerEdgeCasesTest test`
  - `[INFO] Tests run: 19, Failures: 0, Errors: 0, Skipped: 0 -- in com.aurevia.prescription.DrugCatalogControllerEdgeCasesTest`
  - `[INFO] BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest=DrugCatalogControllerEdgeCasesTest,PrescriptionServiceEdgeCasesTest,VersionedPrescriptionCatalogTest test`
  - `[INFO] Tests run: 62, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - `[INFO] BugInstance size is 0`
  - `[INFO] Error size is 0`
  - `[INFO] No errors/warnings found`
  - `[INFO] BUILD SUCCESS`

## Coverage
Command/result: `mvn -f apps/api/pom.xml -Dtest=DrugCatalogControllerEdgeCasesTest,PrescriptionServiceEdgeCasesTest,VersionedPrescriptionCatalogTest test` (targeted; worker does not run full JaCoCo gate) => 62 tests, 0 failures. New test file only; no production code branches added/changed.

New/changed test branches and assertions (test-side):
- Missing subject (search, search-with-version) -> 401 `UNAUTHENTICATED`, no membership/catalog/audit calls: `searchRejectsMissingSubjectOverHttp`, `searchWithVersionRejectsMissingSubjectOverHttp`.
- Wrong role denial (search reception, search-with-version reception) -> 403 `FORBIDDEN`, DENIED audit `RX_SEARCH_CATALOG/PRESCRIPTION_DRAFT/CATALOG`, no catalog repo load: `searchRejectsWrongRoleOverHttp`, `searchWithVersionRejectsWrongRoleOverHttp`.
- Inactive membership denial (both endpoints) -> 403 `FORBIDDEN`, DENIED audit, no activeRoles/catalog load: `searchRejectsInactiveMembershipOverHttp`, `searchWithVersionRejectsInactiveMembershipOverHttp`.
- Absent query/formulation (both endpoints) -> 200 empty result, catalog loaded, SUCCESS audit: `searchAcceptsAbsentQueryAndFormulationOverHttp`, `searchWithVersionAcceptsAbsentQueryAndFormulationOverHttp`.
- Blank query/formulation normalized (both endpoints) -> 200 empty result, SUCCESS audit: `searchAcceptsBlankQueryAndFormulationOverHttp`, `searchWithVersionAcceptsBlankQueryAndFormulationOverHttp`.
- Max-length query(128)/formulation(64) accepted (both endpoints) -> 200: `searchAcceptsMaxLengthQueryAndFormulationOverHttp`, `searchWithVersionAcceptsMaxLengthQueryAndFormulationOverHttp`.
- Oversized query 129 rejected (both endpoints) -> 422 `INVALID_QUERY`, no auth/repo/audit: `searchRejectsOversizedQueryOverHttp`, `searchWithVersionRejectsOversizedQueryOverHttp`.
- Oversized formulation 65 rejected (both endpoints) -> 422 `INVALID_FORMULATION`, no auth/repo/audit: `searchRejectsOversizedFormulationOverHttp`, `searchWithVersionRejectsOversizedFormulationOverHttp`.
- Arabic+RTL mark+emoji accepted (both endpoints) -> 200, repo load/audit SUCCESS: `searchAcceptsArabicRtlAndEmojiQueryOverHttp`, `searchWithVersionAcceptsArabicRtlAndEmojiQueryOverHttp`.
- DST spring-forward fixed-clock wiring smoke (no timezone request field) -> 200 stable behavior: `searchRemainsStableAtDstSpringForwardInstantOverHttp`.

## Findings
- No real bug found. Existing behavior matched expectations.
- Plan-reviewer NO-GO items addressed: missing-subject asserted as 401 `UNAUTHENTICATED`; DENIED audit args exact; happy-path stubs/verifications per endpoint explicit; both endpoints covered by case matrix; DST case framed as N/A request field / deterministic clock wiring only; SpotBugs command used compile-before-check.
- Test-engineer note applied: wrong-role uses `reception` (not allowed). `tenant_admin` is allowed for `RX_SEARCH_CATALOG` and must not be used as wrong-role.

## Review verdicts
- aurevia-plan-reviewer: GO (after recheck; initial NO-GO gaps addressed)
- aurevia-code-reviewer: GO
- aurevia-coverage-auditor: GO
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO

## Lessons for workers
- For `DrugCatalogController`/`PrescriptionService.searchCatalog*`, input validation happens before `execute()` (no auth/repo/audit on invalid input). `RX_SEARCH_CATALOG` allows clinician, tenant_admin, privacy_auditor — use reception/pharmacy_clerk for wrong-role denial tests.

## Why this is not finished
- N/A (complete).
