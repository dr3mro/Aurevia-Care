# START-190 · API: edge-case tests for `CareUnitController`

PR #2021, tested branch tip c213a9c6125f2e18649e561571e6f1c37247670b.

Task: START-190

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-190 — API: edge-case tests for `CareUnitController`

## Summary

Added a green, test-only edge-case class for `CareUnitController` (MSG-01, ARC-02). The controller is a thin HTTP adapter with no validation, authorization, tenant, version, idempotency, or time logic; the new tests assert current pass-through behavior for boundary and Unicode inputs only. No production code, existing tests, contracts, or migrations were changed.

## Context

- Task: `tasks/01115000-START-190.md` (`[-]` swarm-4, attempts 1). Scope: `apps/api/src/test/java/com/aurevia/messaging/units/CareUnitControllerEdgeCasesTest.java` only.
- Requirements: `MSG-01` (eligible verified care units, server-side validation at service/domain boundary), `ARC-02` (tenant derived from auth/membership context; fail closed) — context only; controller delegates to `CareUnitDirectoryService`.
- Read first (per brief): task, AGENTS.md, CODING_STYLE.md, PROJECT_V1_SPEC.md MSG-01/ARC-02, `CareUnitController.java`, `CareUnitDirectoryService.java`, `MessagingInputs.java`, `MessagingContract.java`, `CareUnitControllerTest.java`, `CareUnitDirectoryServiceEdgeCasesTest.java`.

## What changed

- Added `apps/api/src/test/java/com/aurevia/messaging/units/CareUnitControllerEdgeCasesTest.java` (Mockito/JUnit 5, same fixture style as `CareUnitControllerTest`).
- Cases covered (controller-applicable): null and empty `ConnectRequest` fields; max-length (128 Java chars) and overlong (129) Unicode/RTL-mark/emoji `contextReference` pass-through; Arabic/RTL-mark/emoji in all four connect text fields; null/empty/Arabic-RTL-emoji `patientId` on `connections(...)`; null/empty/Arabic-RTL-emoji `id` on `revoke(...)`. All assertions verify delegation unchanged and current response/location behavior.

## Affected requirements

- MSG-01, ARC-02 (context only; no behavior/contract change).

## Risk class

Routine (test-only edge-case coverage for an existing thin controller; no production code, contract, migration, or security boundary change).

## Review owner

swarm-4 (worker) / qa-reviewer (this repair).

## Data changes

none

## Authorization boundaries and audit events

none (no production code changed; controller has no auth/tenant/audit logic — service/store own those boundaries, covered by existing service/HTTP tests).

## Migration and rollout considerations

none

## Test evidence

Tested revision: 7b5e2abb6846f61f2801b98840e75998d1f335b8

Commands (run from repo root):

```sh
git rev-parse HEAD
mvn -f apps/api/pom.xml -pl :aurevia-api -Dtest='CareUnitControllerTest,CareUnitControllerEdgeCasesTest' test
mvn -f apps/api/pom.xml -pl :aurevia-api -DskipTests -Djacoco.skip=true test-compile
mvn -f apps/api/pom.xml -pl :aurevia-api -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false spotbugs:check
python3 -I scripts/swarm_gate.py validate-note --note-path .agents/notes/START-190-20261217-082651.md
```

Final lines:

- `git rev-parse HEAD`:
  - `7b5e2abb6846f61f2801b98840e75998d1f335b8`
- `mvn -f apps/api/pom.xml -pl :aurevia-api -Dtest='CareUnitControllerTest,CareUnitControllerEdgeCasesTest' test` (EXIT=0):
  - `[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.115 s -- in com.aurevia.messaging.units.CareUnitControllerTest`
  - `[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.039 s -- in com.aurevia.messaging.units.CareUnitControllerEdgeCasesTest`
  - `[INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -pl :aurevia-api -DskipTests -Djacoco.skip=true test-compile` (EXIT=0):
  - `[INFO] BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -pl :aurevia-api -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false spotbugs:check` (EXIT=0):
  - `[INFO] BugInstance size is 0`
  - `[INFO] Error size is 0`
  - `[INFO] No errors/warnings found`
  - `[INFO] BUILD SUCCESS`
- `python3 -I scripts/swarm_gate.py validate-note --note-path .agents/notes/START-190-20261217-082651.md` (EXIT=0):
  - `Swarm gate: note revision valid: 7b5e2abb6846f61f2801b98840e75998d1f335b8`

## Coverage

- Test-only change; no production code or production branch changed (`CareUnitController` unchanged). No new production lines/branches/methods/classes to cover.
- Controller paths exercised by new edge-case tests (all pass-through assertions with Mockito verify): `connect` (null/empty fields, max-length 128 Unicode/RTL/emoji, overlong 129 Unicode/RTL/emoji, Unicode/RTL/emoji in all four request fields) -> `CareUnitDirectoryService.connect(request)`; `connections` (null, empty, Unicode/RTL/emoji patientId) -> `CareUnitDirectoryService.listConnections(patientId)`; `revoke` (null, empty, Unicode/RTL/emoji id) -> `CareUnitDirectoryService.revoke(id)`. Existing `CareUnitControllerTest` covers normal happy-path delegation for all 4 routes including Location header.

## Clinical and architecture review

none (no signed data, cross-organization sharing, patient association, prescribing, or critical-results behavior changed; test-only adapter coverage).

## Findings

### Step 1 — existing test inventory (before change)

- `CareUnitControllerTest` (existing): covers happy-path delegation for all 4 routes with normal synthetic UUID/string inputs (`units()`, `connect` returns 201 + Location, `connections(patientId)`, `revoke(id)`). Missing: null/empty/maximum-length/overlong inputs and Arabic/RTL-mark/emoji text-field pass-through for controller-reachable inputs.
- `CareUnitDirectoryServiceEdgeCasesTest` / `CareUnitDirectoryServiceTest` (existing): cover service-side validation, wrong role, cross-tenant concealment, UUID validation, max-length 128/129 reference, Arabic/RTL/emoji reference, midnight UTC boundary, invitation expiry, concurrent same-reference connect, etc. These are service/domain behaviors, not controller adapter inputs.

### N/A mapping (no fabricated tests)

- Wrong role: N/A at controller — no auth/role/membership check in `CareUnitController`; owned by `CareUnitDirectoryService.authorize(...)` / active role checks. Nearest real protection: service edge tests (wrong role denied) and HTTP/integration authorization tests.
- Cross-tenant identifier (must look like not found): N/A at controller — no tenant context derivation or tenant-scoped lookup in controller; owned by `CareUnitDirectoryService` + tenant-scoped store/RLS layers. Nearest real protection: service edge tests for cross-tenant concealment and store/RLS isolation.
- Stale version: N/A — no version/If-Match/ETag field or precondition in `CareUnitController` or `ConnectRequest`; no optimistic concurrency input on these routes.
- Same idempotency key sent twice and at the same time: N/A — no `Idempotency-Key` header/input in controller; nearest real protection is service reference-idempotency (`findConnectionByReference`) and DB unique constraint; covered by service tests including concurrent same-reference connect.
- Dates at midnight, DST changes, different facility time zones: N/A — no date/time/clock/facility-timezone input in controller (no `Clock`/time field). Nearest real protection: service uses injected `Clock` and has midnight UTC boundary coverage in `CareUnitDirectoryServiceEdgeCasesTest`; controller has no temporal logic.

### Review notes

- Plan reviewer: GO after two required-gap rounds (concrete compile-before-SpotBugs command sequence; full notes deliverables/path/Tested-revision rule; explicit Unicode/RTL/emoji coverage across all four connect fields plus list/revoke id cases).

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers

- For thin-adapter edge-case tasks, map the task's templated case list to real inputs first: if the controller has no role/tenant/version/idempotency/time field, record N/A with the exact missing input and owning layer instead of fabricating a passing test.
- When a Mock
