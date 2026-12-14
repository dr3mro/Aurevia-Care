# START-63 · API: negative-path and tenant-isolation tests for the package `tenancy`

PR #1884, tested branch tip 45cd0aba87ffd1040704c27b9d38f2709ec87c98.

Task: START-63

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-63 — API: negative-path and tenant-isolation tests for the package `tenancy`

## Summary

Adds one new JUnit 5 test class, `apps/api/src/test/java/com/aurevia/tenancy/TenancyNegativePathsTest.java`, covering negative and tenant-isolation paths of `com.aurevia.tenancy` that the neighbouring `FacilityServiceTest`, `FacilityListServiceTest` and `FacilityListControllerTest` do not already assert. No production code, existing test, contract or migration changes. Synthetic identifiers only.

Tested revision: 55fd85588b885890dcdf87d87dfef0d5a612888f

## Affected requirements

- ARC-02 — tenant isolation and cross-tenant concealment (not-found, never reveal the record).
- ARC-03 — API trust-boundary error contract (machine-readable codes, uniform body).

## Risk class

Routine (test-only consolidation of existing behaviour). No deployment, data or clinical-order behaviour changes.

## Data changes

None. No migration, backfill, lock or volume impact.

## Which failure paths the neighbouring tests already cover

Surveyed `apps/api/src/main/java/com/aurevia/tenancy` and the existing tests:

- `FacilityServiceTest` — rejects null/lowercase/overlong/arabic codes; rejects null/blank/long names; denies inactive membership and missing permission on `create`; maps duplicate to 409; creates and reads with audit; conceals missing facility (404); explicit time zone and invalid time zone.
- `FacilityListServiceTest` — cursor/limit validation, authorization on list, page boundaries, freeze/value semantics.
- `FacilityListControllerTest` — HTTP mapping for list 401/403/422 and happy path.

Gaps closed by this class:

- `FacilityService.get` with inactive membership (403 FORBIDDEN) and missing permission (403 FORBIDDEN) — previously only covered on `create`.
- `FacilityService.get` cross-tenant concealment: a code absent under forced RLS surfaces as 404 NOT_FOUND with message "facility not found" (no foreign identifier).
- `FacilityService.create` with blank, short (1 char) and empty code (422 INVALID_CODE) — previously only null/lowercase/overlong/arabic.
- Controller HTTP mapping for facility get/create: 401, 403, 404, 409, 422 (status + code), plus invalid tenant selection (422 INVALID_TENANT_SELECTION).

## Plan and red/green note

No production behaviour is missing, so there is no production change to drive red to green. The acceptance gap is the missing test class itself. Before this change no `TenancyNegativePathsTest.java` existed; after adding it the targeted suite is green. No failing test for a real bug is added.

## Test evidence

Tool evidence (commands run in this checkout, HEAD `55fd85588b885890dcdf87d87dfef0d5a612888f`):

- `git merge --no-edit origin/main` → `Already up to date.`; `git grep -nE '^(<<<<<<<|>>>>>>>) '` → no conflict markers.
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest=TenancyNegativePathsTest test` → exit 0; Surefire: `Tests run: 14, Failures: 0, Errors: 0, Skipped: 0`.
- SpotBugs (compiled first): `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` → exit 0, no findings.
- Policy scripts: `python3 -I scripts/check-names.py`, `check-docs.py`, `check-secrets.py`, `check-constraints.py`, `check-wiring.py` → all exit 0.
- `python3 -I -m unittest discover -s scripts/tests` → pre-existing cloud-worker failures (skip-worktree CI profile / sandbox git fixtures); not caused by this diff.

Entry point to test trace: tests call the real `FacilityService` and `FacilityController` entry points (service-level via mocked `FacilityRepository`/`TransactionTemplate`; HTTP-level via `MockMvc` + `TenantContextInterceptor` + `ApiErrorHandler`), asserting status and machine-readable code for each negative path.

## Coverage

Test-only change: no production file touched, so JaCoCo production coverage cannot regress and no production branch is added. The new test class adds 14 tests; every `@Test` method asserts a status and code (and message where applicable). Helper code (`setUp`, `authorize`, `buildMvc`) contains no conditional branches.

- Command: `mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest=TenancyNegativePathsTest test`
- Result: Surefire `Tests run: 14, Failures: 0, Errors: 0, Skipped: 0`.

Branch-to-test map (newly covered negative paths):

- `FacilityService.get` inactive membership → `getDeniesInactiveMembership`
- `FacilityService.get` missing permission → `getDeniesMissingPermission`
- `FacilityService.get` `findByCode` empty (concealment) → `getConcealsMissingFacilityAsNotFound`
- `FacilityService.create` blank/short/empty code → `createRejectsBlankCode`, `createRejectsShortCode`, `createRejectsEmptyCode`
- Controller get/create HTTP mapping 401/403/404/409/422 → `getWithoutLoginReturns401`, `getForbiddenRoleReturns403`, `getMissingFacilityReturns404`, `createWithoutLoginReturns401`, `createForbiddenRoleReturns403`, `createDuplicateReturns409`, `createInvalidCodeReturns422`, `getInvalidTenantSelectionReturns422`

Full JaCoCo gate belongs to the integrator/Delivery.

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO (after notes file created)
- devsecops: GO
- qa-reviewer: GO

## Findings

- Cross-tenant concealment is asserted at unit level via `findByCode` returning empty; real forced-RLS concealment is proven by `FacilityListIntegrationTest`.
- Optional (devsecops): `getMissingFacilityReturns404` MockMvc case now also asserts `$.message == "facility not found"` for defense-in-depth.
- Optional (devsecops): failed reads are not audited because `authorize`/`findByCode` throw before `appendAudit`; out of scope for this test-only task, possible follow-up story.
- Python tooling tests have pre-existing cloud-worker failures unrelated to this diff (skip-worktree CI profile / sandbox git fixtures).

## Lessons for workers

- When a task's acceptance lists behaviour not present in the package (here: stale version and idempotency key), do not invent tests; report it under "Why this is not finished" and keep the PR green.
- Reuse the neighbouring test fixtures (`mock(TransactionTemplate)` with `doAnswer`, `TenantContext.set/clear`, `MockMvc` + interceptor) rather than creating new harnesses.

## Why this is not finished

Stale-version and idempotency-key behaviour does not exist in `com.aurevia.tenancy`: `FacilityService` has no version field, no `If-Match` handling, no idempotency ledger and `FacilityController` declares no `Idempotency-Key` header. `FacilityService`/`FacilityController` do not implement stale-version (412) or idempotency replay/conflict (409/200). Asserting them would require inventing behaviour, which is forbidden by the task ("Only assert behaviour the code has today"). The package's real idempotency/stale-version surfaces live in `com.aurevia.api.contract` and other owning services outside this one-file scope; those are already covered by `ApiNegativePathsTest` and their own tests.

Missing to finish those acceptance items: a story that adds version tracking and idempotency to facility commands (out of scope here; requested via task-requests if needed). No production change was made.

task-requests: []
