# START-61 · API: negative-path and tenant-isolation tests for the package `scheduling`

PR #1872, tested branch tip 2cd13fcab0b66c7b770db032c1a87fb4ad2415cf.

Task: START-61

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-61 — API: negative-path and tenant-isolation tests for `scheduling`

## Summary

One new JUnit/MockMvc test class `apps/api/src/test/java/com/aurevia/scheduling/SchedulingNegativePathsTest.java` that proves the scheduling API's negative paths and tenant isolation (wrong role, cross-tenant concealment, malformed input, stale version, duplicate slot) with synthetic data. No production code, existing tests, contract, migration, dependency or tracker changes.

## Affected requirements

- CLN-01 — booking rules, state transitions, slot exclusivity and reason/actor recording.
- ARC-02 — tenant context from authentication, action policy in services, isolation and fail-closed concealment.

## Risk class

Cross-boundary (HTTP adapter + service authorization + tenant context). No contract or data change. Real RLS proof is reused by citation, not re-created by a mock.

## Review owner

Senior backend / QA (read-only specialists: plan-reviewer, test-engineer, senior-backend, code-reviewer, coverage-auditor, devsecops).

## Data changes

None. No migration, backfill, lock or volume impact; no rollback or forward-fix.

## Authorization boundaries and audit events

Tests exercise the existing boundaries only: `X-Synthetic-Subject` plus `X-Active-Organization` bound `TenantContext` under the `synthetic-auth` profile; `ActionPolicy` reception roles are allowed and `privacy_auditor` is denied; `If-Match` preconditions are parsed by the controller; `ApiErrorHandler` renders the uniform error body. No new audit event is added; the existing `APPOINTMENT_*` DENIED/SUCCESS appends are observed through the mocked `AuditAppender` only where relevant.

## Migration and rollout considerations

None. Test-only change; no deployment or rollout step.

## Brief corrections

- The story text names `docs/pr/notes/<task-id>.md`; the prompt and AGENTS.md name `.agents/notes/START-61-20261130-101541.md`. The retired `docs/pr/notes/` path is out of scope, so this file is the hand-off and PR description.
- Routing correction from the advisor is accepted: context-optimizer's method was already applied by the advisor and senior-java-build's SpotBugs command is inside the senior-backend call, so neither gets a separate worker call (no pom/build change).
- The task asks for "a repeated request with the same idempotency key" and the brief says scheduling has no such header. **The brief is wrong**: `contracts/openapi.yaml:369` declares `RetryKey` for POST `/api/v1/appointments`, and production handles replay in the shared filter layer (`IdempotencyBodyCaptureFilter`, `IdempotencyFilter`, `JdbcIdempotencyLedger`, `CommandCatalog` entry `bookAppointment` → `APPOINTMENT_BOOK`), not in `AppointmentController`/`AppointmentService`. The standalone MockMvc fixture registers only `TenantContextInterceptor`, so a keyed second request there would assert a fixture artifact. The test therefore sends **no** key and asserts the unkeyed `409 SLOT_CONFLICT`, which is also asserted with real wiring in `SchedulingBookingTest.rejectsSlotConflictAndKeepsSingleWinner`. The untested keyed-replay path is recorded as a test-coverage gap under `## Why this is not finished` with a task request.

## Skills loaded (task evidence)

- `aurevia-delivery` — every story; delivery loop and swarm hand-off.
- `aurevia-senior-backend` — Java/Spring scheduling service and SpotBugs command.
- `aurevia-test-engineer` — red-first negative test design and branch mapping.
- `aurevia-plan-reviewer` — pre-code plan review.
- `aurevia-code-reviewer` — post-code verdict.
- `aurevia-coverage-auditor` — 100% coverage gate and branch tracing.
- `aurevia-devsecops` — tenant isolation, no PHI/secrets, no fabricated idempotency evidence.
- No additional skill matched: no migration, client, workflow, script or deployment file is touched.

## Discovery (tool evidence, before coding)

- `git log --oneline -12 -- apps/api/src/main/java/com/aurevia/scheduling apps/api/src/test/java/com/aurevia/scheduling`:
  `c7c4c486 docs(api): complete source documentation for scheduling, tenancy, tenant and staff messaging`; `c8e84a5f Agent changes for DOC-API-07`; `e8449bdb Rename Orevia to Aurevia`; `3a309e1b refactor(java): propagate com.aurevia package root across repository`.
- Working tree clean at start; branch `swarm/START-61-1801`; HEAD `46c5aff47d16905e9bd2b17cb448855f1c2a8eaa`. Task already `[-]` with `agent: swarm-4`; workers do not edit `tasks/`.
- Scope file `apps/api/src/test/java/com/aurevia/scheduling/SchedulingNegativePathsTest.java` does not exist yet — a planned new file, not a stale reference.

### Failure paths already covered by neighbouring tests (from `@Test` inventory)

- `AppointmentServiceTest`: booking denial 403, unknown reference data 404, availability 422, slot conflict 409, series denial/malformed 403/422, `get` denial 403 and malformed id 422, stale/illegal/missing transitions 412/422/409/404/403, reschedule failures 409/412/404/422/412/409/403, and cross-tenant reschedule concealment 404 (`concealsAnAppointmentMissingFromTheActiveTenant`).
- `AppointmentListServiceTest`: `INVALID_CURSOR`, `INVALID_LIMIT`, `INVALID_RANGE`, `INVALID_RESOURCE`, `INVALID_STATE`, denial 403, cursor pagination sides.
- `AppointmentListControllerTest`: HTTP 401 unauthenticated, 403 forbidden, 422 `INVALID_LIMIT` on the list route only.
- `SchedulingInputsTest`: all bounded field validation (uuid, code, instant, reason, text, zone, localTime, weekday, duration, newId).
- `SchedulingAdminServiceTest`: admin denials 403 and validation 422/404.
- `SeriesHttpIntegrationTest.peerTenantCannotSeeAnotherTenantsSeries` (line ~350): real two-tenant forced-RLS concealment on PostgreSQL — cited, not duplicated.

Gap addressed here: HTTP-level negative evidence through the real controller, real `ApiErrorHandler`, real `TenantContextInterceptor` and real `AppointmentService`, including the `If-Match` routes (428/422) that the neighbouring controller test does not exercise.

## Plan review (pre-code) and response

`plan-reviewer` returned `VERDICT: NO-GO` with four Required gaps. All are resolved below before any code was written:

1. **Required — most listed cases already covered at HTTP level.** Tool check confirms `apps/api/src/test/java/com/aurevia/it/SchedulingBookingTest.java` (real Spring wiring, real PostgreSQL) already asserts: wrong role 403 (`authorizationAndInputValidation`, ~L763-808), cross-tenant GET 404 (`tenantsWithIdenticalIdentifiersStayIsolated`, ~L693-719), bad instant 422 (~L791-800), stale reschedule 412 (L514), missing If-Match on reschedule 428 (L516), and `SLOT_CONFLICT` 409 (`rejectsSlotConflictAndKeepsSingleWinner`, L385-390). `AppointmentListControllerTest` asserts HTTP `INVALID_LIMIT`; `AppointmentListServiceTest` asserts `INVALID_CURSOR`/`INVALID_RANGE`/`INVALID_STATE` at service level only.
   **Resolution:** reshape the new class to the genuinely new HTTP-level gaps in the standalone pipeline, each kept as a fast no-DB regression with a machine-code assertion and, where the real wiring already proves the behavior, an explicit citation to the integration suite. Genuine gaps: malformed `If-Match` 422 on scheduling routes; missing `If-Match` on confirm/check-in; list `INVALID_CURSOR`/`INVALID_RANGE`/`INVALID_STATE` HTTP mapping; reschedule `loadForUpdate` 404 body shape; inactive-membership vs missing-role denial branches. Wrong-role, cross-tenant, stale and duplicate cases are retained ONLY as fast standalone-pipeline regressions with explicit integration citations, not claimed as new proof.
2. **Required — idempotency claim was factually wrong.** `contracts/openapi.yaml:369` declares `RetryKey` on POST `/api/v1/appointments`, and `contracts/openapi.yaml:10144-10149` defines `Idempotency-Key`; `AppointmentController.book` (L54-58) and `AppointmentService.create` do not read the header directly.
   **Initial resolution was wrong:** "declared 
