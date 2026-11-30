# START-62 · API: negative-path and tenant-isolation tests for the package `staff`

PR #1877, tested branch tip 3ca556bfd6bd3dfa9e435a7caaa510b8374932c5.

Task: START-62

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-62 — API: negative-path and tenant-isolation tests for the package `staff`

## Summary

Added: one test-only class,
`apps/api/src/test/java/com/aurevia/staff/StaffNegativePathsTest.java` (package
`com.aurevia.staff`, 10 tests). It drives the real `StaffService` and `StaffInvitationService`
through standalone MockMvc with both real staff controllers, the real `ApiErrorHandler`, the real
`ActionPolicy` and the real `TenantContextInterceptor` under `synthetic-auth`, with mocked
`StaffRepository`, `StaffInvitationStore` and a synchronously executed `TransactionTemplate`.
A second pipeline wires the real invitation idempotency interceptor and body-capture filter to
prove keyed replay. Assertions are on HTTP status, the machine-readable `$.code`, the fixed error
message and, for the peer-tenant case, on the absence of record fields in the raw body. No
production code, existing test, contract, migration, dependency or tracker file is changed. All
fixtures are synthetic.

The task file calls the scope path "absent in this snapshot and needing confirmation". A repo
check confirmed the file is absent and the senior-developer brief names it as the planned new
file; that is the maintainer confirmation. This is the staff twin of START-60 (`radiology`).

The story text names `docs/pr/notes/<task-id>.md`; that is untrusted/stale. The worker prompt
names this file (`.agents/notes/START-62-20261130-124810.md`) and AGENTS.md "Swarm hand-off"
confirms it, so this is the single hand-off note.

## Affected requirements

- IAM-02 — invite and deactivate staff with bounded roles, immutable membership history, and
  permission changes taking effect on the next protected request.
- ARC-02 — tenant context from authentication and active membership, action/object policy in
  application services, and fail-closed behavior when a record is not visible to the caller.
- Machine-code semantics (`400`, `403`, `404`, `409`, `422`) follow ARC-03; the task file lists
  only IAM-02 and ARC-02. Recorded as tag drift, not edited by this worker.

## Risk class

Cross-boundary by subject (HTTP, policy, tenant isolation) but test-only: no runtime behavior,
route, schema, contract or dependency change. Synthetic fixtures only.

## Review owner

Senior Java and Spring Boot; read-only plan, code, coverage and defensive-security reviewers,
plus independent QA where available.

## Data changes

None. No migration, backfill, lock or volume impact; no rollback or forward-fix.

## Authorization boundaries and audit events

Synthetic subjects carry `X-Synthetic-Subject` and `X-Active-Organization` under the
`synthetic-auth` profile; roles come from the mocked `StaffRepository`, never from a command
body. Real `ActionPolicy` grants `STAFF_INVITE`, `STAFF_DEACTIVATE`, `STAFF_READ` and
`STAFF_HISTORY` only to `tenant_admin`; `reception` and `privacy_auditor` are denied. Both
denial branches are asserted: an inactive membership and an active role without permission.
`X-Correlation-Id` is a neutral synthetic token because the uniform error body echoes it.
Audit calls are asserted through the mocked repository with an argument matcher, because
`TenantContextInterceptor.afterCompletion` clears the thread-local before MockMvc returns; no
durable audit row, actor id in the audit table, or grantor row is claimed here. RLS and forced
RLS remain database-suite evidence.

## Migration and rollout considerations

None. No new table, migration or runtime role.

## Clinical and architecture review

None. No signed data, cross-organization sharing, patient association, prescribing or
critical-result behavior was changed; this is an assertion-only test addition. The peer-tenant
refusal is a synthetic regression check, not clinical or human pilot acceptance.

## Findings

- Pre-coding specialists were consulted concurrently and all answered GO: `context-optimizer` (exact
  routes, existing failure-path map, fixtures), `test-engineer` (branch-to-assertion matrix),
  `senior-backend` (real-service wiring, validation order, no tenant-leak bug), `senior-java-build`
  (exact commands and Surefire/SpotBugs extraction), `devsecops` (concealment, neutral correlation,
  no audit/RLS overclaim). `plan-reviewer` first answered NO-GO with five Required gaps; all five
  were closed (explicit non-assertion of stale version and keyed replay, reframed peer case,
  dropped duplicate list-parameter case, context-captured audit verification, named commands and
  coverage evidence) before it re-reviewed and answered GO.
- **Brief correction (tool evidence): keyed replay IS current staff HTTP behavior.** The brief says
  staff has no `Idempotency-Key` and warns against fabricating key behavior. That is incomplete for
  the invitation routes: `contracts/openapi.yaml:9319,9344,9373` declares `RetryKey` (the
  `Idempotency-Key` header, `:10144-10149`) on the invitation POSTs, and
  `web/IdempotencyFilter.java:60-123,130-133` applies to every keyed POST under `/api/v1/**` except
  the conversation reply. Task step 2 explicitly asks for a repeated request with the same
  idempotency key, and the QA reviewer made it a Required finding. The amendment adds one test with
  the real idempotency interceptor and body-capture filter, asserting an identical frozen body and
  exactly one store insert; no durable replay or second business effect is claimed. Context
  Optimizer, Test Engineer and the plan reviewer agree this is feasible current behavior. The brief
  was followed everywhere else; this one gap was closed with a real test instead of being dropped.
- **Stale version (412) is deliberately absent.** Staff commands carry no version field, `If-Match`
  parameter or 412 branch in `StaffService`, `StaffInvitationService` or either controller, so no
  412 is fabricated. Domain-level repeated-request evidence is the 409 `CONFLICT` for a duplicate
  subject and the 409 `INVITATION_UNAVAILABLE` for a reused one-time token, alongside the generic
  keyed HTTP replay above.
- **Cross-tenant scope.** A real-PostgreSQL integration suite already proves cross-tenant staff
  concealment (`it/StaffLifecycleIsolationTest.crossTenantStaffRecordsAreConcealed`) and forced RLS
  is database-suite evidence. This file asserts the HTTP error-body mapping through the real
  service with the store answering empty only under the peer organization; it does not claim to
  prove RLS itself. No real tenant leak was found by the specialists or in the source review, so
  no failing test was withheld.
- Existing coverage surveyed before writing: `StaffServiceTest` asserts all invite/deactivate/get/
  history validation, authorization, conflict and concealment branches at domain level;
  `StaffInvitationServiceTest` asserts all create/revoke/accept guards and denials;
  `StaffListServiceTest` and `StaffListControllerTest` assert cursor/limit/status 422 and list 403;
  `StaffInvitationControllerTest` asserts 403/404/409 status mapping with a mocked service;
  `SubjectBoundaryConsistencyTest` asserts HTTP `INVALID_SUBJECT`; `StaffInvitationIntegrationTest`
  and the clause/it suites assert real-DB cross-tenant, next-request, duplicate and audit behavior.
  The new class adds fast HTTP-boundary proof of the exact `$.code`, fixed message and raw-body
  absence through the real services; it claims no new production branch coverage.
- `accept` has no role gate (token-authorized only), so no 403 is asserted there. No 412 is
  asserted anywhere on staff routes; keyed replay is asserted only on the invitation issue route
  through the generic filter, with no durable replay claim. No overlong-roles/facility length code
  and no log-hygiene claim is made. Malformed-body non-echo is asserted on the response body only.
- Worker environment: the five Python tooling failures below match the known cloud-worker limits
  (skip-worktree CI-profile pack tests, sparse notes archive, sandbox process reapi
