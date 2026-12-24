# START-143 · API: edge-case tests for `CareUnitDirectoryService`

PR #1969, tested branch tip d2dfbe62e4b9a22190c0b8b99c256ec50cefa807.

Task: START-143

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `CareUnitDirectoryServiceEdgeCasesTest` for MSG-01/ARC-02 to pin existing `CareUnitDirectoryService` edge-case behavior (validation, role denial, tenant concealment, time boundaries, and natural-key replay/concurrency) without changing production code.

## Affected requirements

- MSG-01
- ARC-02

## Risk class

Routine (new synthetic unit tests only; no production, contract, migration, or workflow change).

## Review owner

orca (swarm worker)

## Data changes

none

## Authorization boundaries and audit events

No production changes. Tests assert existing behavior: wrong role (`lab_verifier`) is denied (403) for connect/list/revoke/connection-use; cross-tenant connection identifiers are concealed as 404; invalid inputs fail 422 before store/audit.

## Migration and rollout considerations

none

## Test evidence

Tested revision: 1d094d8a149fa6f5e7fa6d8ce017e582b7a68e65

Entry point to test trace:
- `CareUnitDirectoryService.connect/listConnections/revoke/requireActiveConnection/requireActiveConnectionById/requireUsableConnection` (MSG-01/ARC-02 input validation, role/tenant fail-closed, verified-relationship/time boundaries) -> `com.aurevia.messaging.units.CareUnitDirectoryServiceEdgeCasesTest`.

Commands run (from repo root):

```sh
mvn -f apps/api/pom.xml -Dtest='com.aurevia.messaging.units.*Test' test
```

Final lines:

```text
[INFO] Running com.aurevia.messaging.units.CareUnitDirectoryServiceEdgeCasesTest
[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.034 s -- in com.aurevia.messaging.units.CareUnitDirectoryServiceEdgeCasesTest
[INFO] Running com.aurevia.messaging.units.CareUnitControllerTest
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.759 s -- in com.aurevia.messaging.units.CareUnitControllerTest
[INFO]
[INFO] Results:
[INFO]
[INFO] Tests run: 80, Failures: 0, Errors: 0, Skipped: 0
[INFO]
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
[INFO] Total time:  21.991 s
[INFO] Finished at: 2026-12-14T19:11:40Z
[INFO] ------------------------------------------------------------------------
```

```sh
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
```

Final lines:

```text
EXIT:0
```

## Coverage

No production Java was changed (new test class only), so no new production line/branch was added. JaCoCo full gate was not run (worker rule; integrator/Delivery runs it).

New test-to-behavior mapping (each covers an existing branch/outcome not exercised by the named cases in existing tests):
- `connectRejectsNullAndEmptyIdentifiersBeforeStoreAccess` -> `MessagingInputs.uuid` null/blank branch for connect `patientId`/`unitId` (422 `INVALID_PATIENTID`/`INVALID_UNITID`, no audit/store access).
- `connectRejectsNullAndEmptyContextAndReferenceBeforeStoreAccess` -> `MessagingInputs.context` null/unknown-empty branch and `MessagingInputs.text` null/blank branch for connect `context`/`contextReference` (422, no audit).
- `contextReferenceAcceptsMaxLengthAndRejectsOneCharacterOver` -> `MessagingInputs.text` max-length boundary (128 accepted) and over-max branch (129 -> 422 `INVALID_CONTEXTREFERENCE`).
- `contextReferenceAcceptsArabicRightToLeftMarkAndEmoji` -> `MessagingInputs.text` accepts Unicode/RTL/emoji content when length/relationship match (no accidental normalization/rejection).
- `wrongRoleIsDeniedForConnectListRevokeAndConnectionUse` -> `authorize` role-miss deny branch for `CONNECTION_CREATE`, `CONNECTION_LIST`, `CONNECTION_USE`, `CONNECTION_REVOKE` (lab_verifier), and revoke leaves connection ACTIVE.
- `nullAndEmptyIdentifiersAreRejectedForReadAndRevokeOperations` -> `MessagingInputs.uuid` null/blank branches for `listConnections`, `revoke`, `requireActiveConnectionById`.
- `nullAndEmptyIdentifiersAreRejectedForConnectionUseChecks` -> `MessagingInputs.uuid` null/blank branches for `requireActiveConnection` and `requireUsableConnection`.
- `crossTenantConnectionIdentifiersAreConcealedAsNotFound` -> tenant-scoped `findConnection` miss/concealment for cross-org connection id on `requireActiveConnectionById`, `requireUsableConnection`, and `revoke` (404 NOT_FOUND).
- `invitationExpiringAtTheCurrentInstantIsNotUsable` -> `isUsable` exact-expiry boundary (`expiresAt.isAfter(now)` false) -> 422 `NO_ELIGIBLE_RELATIONSHIP`.
- `invitationExpiringAfterCurrentInstantIsUsableAtMidnightUtcBoundary` -> `Instant` midnight UTC clock boundary accepted when invitation is still valid after `now`.
- `concurrentConnectWithSameReferenceReturnsTheOriginalConnection` -> deterministic concurrent same-reference replay/idempotent insert path (two threads, same request) returns original connection and one stored row.

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings

- context-optimizer (consulted via brief/files): read task, AGENTS/CODING_STYLE, MSG-01/ARC-02 spec lines, CareUnitDirectoryService, MessagingInputs/Contract/Actions/Store, existing service/controller/domain tests, and InMemoryMessagingStore. Scope confirmed to one new test file.
- senior-backend (consulted): confirmed service has no version/precondition, no idempotency-key field, and no timezone input; validation is via `MessagingInputs` (422 before store/audit), authorization via `authorize` role+active membership, tenant isolation via org-scoped store lookups and concealment (404). Natural-key replay is `findConnectionByReference` + `insertConnection` business-key idempotency; invitation expiry uses `expiresAt.isAfter(clock.instant())`.
- Concealment caveat (AGENTS): cross-tenant 404 assertions in this unit test prove service/store concealment only, not PostgreSQL FORCE RLS isolation; real PostgreSQL isolation is covered by existing DB-backed integration tests (not re-run by worker).
- test-engineer (consulted): selected deterministic cases only; concurrent same-reference test uses thread-safe InMemoryMessagingStore `putIfAbsent` and asserts same id/single row; no sleeps/timing races.
- senior-java-build (consulted): used targeted package tests (`-Dtest='com.aurevia.messaging.units.*Test'`) and explicit SpotBugs command with compile (`-Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`); avoided full verify/fast-integration trap.
- Reviewers spawned (read-only): plan-reviewer, code-reviewer, coverage-auditor, devsecops.
- plan-reviewer: GO (N/A mappings justified: no version/precondition field, no idempotency-key field, no facility timezone input; nearest real protections covered by natural-key replay + exact-expiry/midnight Instant boundaries). Optional: note cross-tenant 404 assertions prove service/store concealment only, not PostgreSQL FORCE RLS isolation.
- code-reviewer: GO (scoped to new test file only; asserts existing behavior; deterministic concurrency; synthetic data). Optional: use shutdown() instead of shutdownNow() after completed futures; extract repeated foreign-unit UUID constant.
- coverage-auditor: GO (no production code changed; all requested edge cases mapped to real service behavior or justified N/A; each new test has meaningful assertions; concurrent replay is deterministic enough via putIfAbsent store).
- devsecops: GO (synthetic IDs only, no PHI/secrets, no new dependency; wrong-role denied 403 and cross-tenant connection IDs concealed 404; no posture weakening). Optional: could also assert no audit side effects on wrong-role deny block (non-blocking).

## Lessons for workers

- For messaging edge-case stories, map "stale version / idempotency key / timezone" to real inputs before writing tests: this service has no version or idempotency-key field and uses `Instant` only; the nearest real protections are natural-key reference replay and 
