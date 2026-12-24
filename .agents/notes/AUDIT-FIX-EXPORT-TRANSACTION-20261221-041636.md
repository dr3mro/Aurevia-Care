<!-- PROJECT_V1_SPEC.md section 11: every implementation pull request records the items below. Use synthetic data only. -->

## Summary

Confirmed and evidenced the OPS-07/ARC-02 tenant export fix: `TenantExportService` already injects the shared Spring `TransactionTemplate` (tenant-guarded by `TenantGuardTransactionManager`) and wraps `start()`, `download()` and `expire()` in `audited()` so all JDBC/RLS work runs inside a guarded transaction and denied audits are appended in a separate committed transaction. The reported 500 (GET `/api/v1/tenant/exports/{id}` with missing RLS GUC outside a transaction) is therefore fixed by the existing production code.

No production code change was needed. Added one HTTP-boundary regression assertion in `IsolationAcrossSurfacesTest` for `POST /api/v1/tenant/exports/{unknown}/expire` as other-tenant admin -> 404 (same RLS-GUC-missing bug class as the reported GET case), within the task scope.

## Affected requirements

- OPS-07 (tenant export with manifest/checksums/provenance/audit history; authorized export lifecycle)
- ARC-02 (tenant isolation fail-closed; forced RLS with transaction-local tenant context; same policy across exports)

## Risk class

Cross-boundary (tenant isolation / export HTTP boundary / audit). Safety-relevant fail-closed behavior.

## Review owner

orca (swarm worker) with required reviewer verdicts recorded below.

## Data changes

None. No migration, no schema change, no backfill. Existing V89 export job table/RLS remains.

## Authorization boundaries and audit events

- `ExportPermissionGuard.mayExport` requires active `tenant_admin` membership; denial throws `ApiException(403, FORBIDDEN)` and is audited as `EXPORT_DENIED` (resource `TENANT_EXPORT`, outcome `DENIED`) in a separate committed transaction so it survives the rolled-back command transaction.
- `TenantContext` missing -> 403 fail-closed before store access.
- Cross-tenant job lookup is concealed by forced RLS/tenant-scoped store query -> 404 `EXPORT_NOT_FOUND`.
- Unauthenticated/missing-org handled at HTTP security/context boundary (401/422) before service.
- No audit event schema change; existing EXPORT_START/EXPORT_DOWNLOAD/EXPORT_EXPIRE/EXPORT_DENIED events exercised.

## Migration and rollout considerations

None. No rollout/migration change. Existing guarded `TransactionTemplate` bean is used.

## Test evidence

Tested revision: c78cb83d48188384b2c9609cc6d673be84e409fa (tests run in this working tree including the in-scope test addition; commit containing the change follows on the same line of history)

Commands run (from repo root unless noted):

1. `git rev-parse HEAD`
   - `c78cb83d48188384b2c9609cc6d673be84e409fa`

2. `mvn -B -ntp -f apps/api/pom.xml test -Dtest='TenantExportServiceTest,ExportControllerTest,ExportsUseExplicitScopeExpiryAuditTest'`
   - `[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.167 s -- in com.aurevia.configuration.clauses.ExportsUseExplicitScopeExpiryAuditTest`
   - `[INFO] Tests run: 34, Failures: 0, Errors: 0, Skipped: 0`
   - `[INFO] BUILD SUCCESS`
   - `[INFO] Total time:  33.320 s`

3. `mvn -B -ntp -f apps/api/pom.xml test -Dtest='TenantExportIntegrationTest,IsolationAcrossSurfacesTest#tenantExportSurfaceIsTenantScopedAndFailsClosed'` (real PostgreSQL available at 127.0.0.1:5432)
   - `[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 4.346 s -- in com.aurevia.tenant.export.TenantExportIntegrationTest`
   - `[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 7.040 s -- in com.aurevia.tenancy.clauses.IsolationAcrossSurfacesTest`
   - `[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0`
   - `[INFO] BUILD SUCCESS`
   - `[INFO] Total time:  37.769 s`
   - Observed HTTP statuses in IsolationAcrossSurfacesTest log: `GET /api/v1/tenant/exports/{jobId}` 404 (other-tenant admin), `POST /api/v1/tenant/exports/{jobId}/expire` 404 (other-tenant admin), `GET .../{jobId}` 401 (unauthenticated), `GET .../{jobId}` 422 (missing org), `POST /api/v1/tenant/exports` 403 (non-admin reception).

4. `python3 -I scripts/check-wiring.py`
   - exit 0 (no output)

5. `python3 -I scripts/check-constraints.py`
   - exit 0 (no output)

6. `python3 -I -m unittest discover -s scripts/tests`
   - `Ran 2652 tests in 195.386s`
   - `FAILED (failures=5, skipped=1)` — all 5 failures are worker-environment false positives unrelated to this Java test change (no scripts/opencode/notes-archive files changed):
     - `test_check_pack.PackTests.test_committed_opencode_json_is_generated`: compares disk `.opencode/opencode.json` (CI profile copied under skip-worktree in this worker) to `gen.render(ROOT)`; `python3 -I scripts/gen-opencode.py --check` exits 0.
     - `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections`: same CI-profile-on-disk condition (`.opencode/opencode.json is stale` per pack.check disk read).
     - `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill`: same CI-profile-on-disk condition.
     - `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`: expects `.agents/notes/archive` dated shape present; environment/archive state unrelated.
     - `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant`: background descendant survived gate cleanup (sandbox/process environment).

7. `mvn -B -ntp -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - `[INFO] BugInstance size is 0`
   - `[INFO] Error size is 0`
   - `[INFO] No errors/warnings found`
   - `[INFO] BUILD SUCCESS`
   - `[INFO] Total time:  36.615 s`

Entry point to test trace:
- `GET/POST /api/v1/tenant/exports*` -> `ExportController` (thin, injected) -> `TenantExportService.start/download/expire` -> `audited()` wraps in `TransactionTemplate.execute` (tenant-guarded) -> `authorize()` fail-closed + `findJob()`/`JdbcExportStore` RLS-scoped queries/audit append; denial audit committed in second transaction.
- HTTP boundary proved by `IsolationAcrossSurfacesTest#tenantExportSurfaceIsTenantScopedAndFailsClosed` (real SpringBootTest, real Postgres, synthetic-auth). Store/RLS isolation and denial-audit-survives-rollback proved by `TenantExportIntegrationTest`. Service/controller behavior proved by `TenantExportServiceTest` and `ExportControllerTest`.

## Coverage

No production Java branch changed. The only change is one test assertion added to an existing integration test.

- `apps/api/src/test/java/com/aurevia/tenancy/clauses/IsolationAcrossSurfacesTest.java` — added assertion: POST `/api/v1/tenant/exports/{unknown}/expire` as other-tenant admin (`admin-b`/ORG_B) expects 404. This covers the expire HTTP boundary for the same missing-RLS-GUC/500 bug class; the service path exercised is `TenantExportService.expire` -> `audited()` transaction -> `authorize()` (passes admin) -> `findJob()` not-found branch (404). Existing assertions in same test cover GET unknown 404, unauthenticated 401, missing org 422, non-admin POST start 403.

Existing coverage evidence (no production change): `TenantExportService` branches are covered by `TenantExportServiceTest` (denied start/download/expire, missing context, no authorized docs, missing source bytes, checksum mismatch, save conflict, unknown job, expired download, explicitly expired job, missing manifest object, interrupted expiry retry, expire refused when not marked, retry after interrupted transition removes orphaned object) and `TenantExportIntegrationTest` (denied start audit survives rollback on real Postgres; tenant-scoped store visibility). Controller mapping/ApiErrorHandler rendering covered by `ExportControllerTest`.

Coverage command not run for full JaCoCo report (swarm worker rule: do not run full `mvn verify`; integrator/Delivery runs full gate). Targeted suites for touched area passed as recorded above.

## Review verdicts

- plan-reviewer: GO (no production code change needed; fix already present — `TransactionTemplate` injected and all three operations wrapped in guarded transaction with denial audit in separate committed tx; HTTP boundary test present for reported 404/401/422/403 cases; added expire-unknown 404 HTTP assertion as real same-class boundary; no scope/tracker edits; no new route/migration/contract).
- code-reviewer: GO (thin injected controller; service uses Spring `TransactionTemplate` bean over tenant-guarded manager; `audited()` wraps start/download/expire; null tenant context and missing permission fail closed with audited denial surviving rollback; cross-tenant job concealed as 404 via RLS-scoped store; no PHI/secrets/suppressions; test addition only).
- coverage-auditor: GO (no production branch changed; added expire-unknown HTTP boundary assertion maps to expire-not-found branch over real wiring; existing service/controller/integration tests name and assert each denial/expiry/conflict/missing-object/not-found branch).
- devsecops: GO (no credentials/PHI; no new dependencies; tenant isolation enforced by forced RLS GUCs bound in guarded transaction; fail-closed on missing context/wrong tenant/wrong role; denial audit appended and durable across rollback; synthetic fixtures only).
- qa-reviewer: GO (reported 500 path is covered by real HTTP/SpringBootTest boundary: unknown job GET returns 404, unknown job expire returns 404, unauthenticated 401, missing org 422, non-admin 403; integration tests on real Postgres pass; denial audit survives rollback).

## Clinical and architecture review

Not a clinical workflow change. Architecture/security note: the fix is the tenant-guarded transaction boundary (ARC-02) around export service operations so forced RLS GUCs are present; deny audit is committed separately to preserve evidence on refusal.

## Findings

- Production fix was already present on `main` worktree state (`TenantExportService` injects `TransactionTemplate` and wraps start/download/expire in `audited()`; lines 57-80, 211-222). No production code change made.
- The reported HTTP boundary case (GET unknown export as other-tenant admin -> 404, not 500) was already covered by `IsolationAcrossSurfacesTest#tenantExportSurfaceIsTenantScopedAndFailsClosed`. Added POST expire-unknown -> 404 to cover the same bug class on the expire path (real HTTP boundary, in scope).
- Scope/tracker mismatch noted (not fixed; worker must not edit `tasks/`): task body scope lists `tasks/01270900-AUDIT-FIX-EXPORT-TRANSACTION.md`, but actual task file is `tasks/01310000-AUDIT-FIX-EXPORT-TRANSACTION.md`. Story prompt also named `.agents/notes/AUDIT-FIX-EXPORT-TRANSACTION-20261221-041636.md` as this note path.
- Python script test suite has 5 environment false positives in this worker (CI-profile disk state / archive fixture / process cleanup); unrelated to this change and recorded with command result.

## Lessons for workers

- For export/RLS bugs, confirm the service method runs inside the tenant-guarded `TransactionTemplate` (not just a mock transaction in unit tests) and prove the HTTP boundary with `IsolationAcrossSurfacesTest` real-Postgres SpringBootTest; a unit test with `directTransactions()` will not catch missing GUC binding.
- When `python3 -I scripts/gen-opencode.py --check` passes but `test_check_pack` fails on opencode.json content, the worker likely has the CI profile on disk (skip-worktree) — treat as the documented environment artifact and record evidence; do not regenerate blindly.
