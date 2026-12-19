# START-180 · API: edge-case tests for `ServiceProfileController`

PR #2013, tested branch tip d39c90cc2bcb46e18e8e82e3ec977e6bc577f649.

Task: START-180

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-180 — API: edge-case tests for `ServiceProfileController`

## Story
- Task: START-180 (tasks/01105000-START-180.md)
- Requirements: MSG-01, ARC-02
- Scope: `apps/api/src/test/java/com/aurevia/messaging/service/ServiceProfileControllerEdgeCasesTest.java` (new test only)

## Summary
- Added controller-level edge-case tests for `ServiceProfileController` (MSG-06 thin HTTP adapter) to harden delegation/error-mapping behavior coverage without changing production code.
- No production code, contract, migration, or existing test changed.

## Acceptance mapping
- Read `ServiceProfileController.java`, `ServiceProfileService.java`, `ServiceProfileContract.java`, `ServiceProfileInputs.java`, `IfMatch.java`, and existing tests under `apps/api/src/test/java/com/aurevia/messaging/service/`. Controller is a thin adapter: delegates view/availability/history/supervisor; publish overrides only `unitId` via `withUnit` and passes through all other fields; approve parses `If-Match` with `IfMatch.parse` then delegates. No tenant/role/idempotency/timezone validation in controller.
- Existing tests covered happy-path delegation and approve with `W/"1"`. Missing cases covered by new test (real controller behavior): missing/blank If-Match (428), malformed/non-positive If-Match (422), stale-version 412 propagation from service on approve, wrong-role 403 and cross-tenant/not-found 404 propagation on all routes, publish 422/412 propagation, publish unitId override while preserving null scalars / empty lists / max-length / Arabic+RTL+emoji fields and midnight effectiveFrom pass-through.
- N/A (no such controller input/behavior): same idempotency key twice/concurrently — no idempotency-key parameter in `ServiceProfileController.publish` or `PublishProfileRequest`/service publish; nearest real protection is service expected-version precondition (`STALE_VERSION`) asserted as propagation. Midnight/DST/facility time zones — controller has no date/timezone parsing/logic and passes string fields through; timezone/DST/midnight behavior is `ServiceProfileInputs`/`ServiceHoursCalculator`/service concern (already covered by `ServiceProfileServiceEdgeCasesTest` and `ServiceHoursCalculatorTest`).
- No real bug found; no failing test added. (Senior-backend proposal noted a publish Location/route-shape contract drift and unused approve `unitId` path binding as existing contract observations; not changed, out of scope, no failing test added.)

## Test evidence
Tested revision: c512edd69d4b9b0251c3078883d1b80cd21c16e4

- `git merge --no-edit origin/main` (start) -> `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest=ServiceProfileControllerEdgeCasesTest,ServiceProfileControllerTest test` (repo root) -> BLOCKED by environment/network dependency resolution (not a code failure):
  - `Non-resolvable import POM: software.amazon.awssdk:bom:pom:2.60.0 ... HTTP Status: 429`
  - `The build could not read 1 project ... has 2 errors`
  - Maven used `MAVEN_OPTS=-Dmaven.repo.local=/opt/m2`; BOM not cached locally and Maven Central returned 429.
- Retry `mvn -f apps/api/pom.xml -Dtest=ServiceProfileControllerEdgeCasesTest,ServiceProfileControllerTest test` -> same 429 / unresolved `software.amazon.awssdk:bom:pom:2.60.0`.
- `mvn -o -f apps/api/pom.xml -Dtest=ServiceProfileControllerEdgeCasesTest,ServiceProfileControllerTest test` -> cannot resolve BOM offline (not previously downloaded).
- Repair attempt 1 (2026-12-16): confirmed no JaCoCo coverage report was produced because Maven failed before test execution (same 429). `find /opt/m2 -name "*aws*2.60.0*"` and `/opt/m2/repository/software/amazon/awssdk/bom/2.60.0/` both absent; no cached BOM/S3 jar. This is an environment dependency-resolution blocker, not an uncovered line/branch.
- SpotBugs (required command, not run due same build-resolution blocker): `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
- `python3 -I -m unittest discover -s scripts/tests` -> `EXIT:1`, final lines: `Ran 2652 tests in 121.422s` / `FAILED (failures=5, skipped=1)`. Failures unrelated to this test-only Java change: `test_check_pack` (3, opencode.json stale/pack expectations in this worktree), `test_notes_files.test_daily_archives_keep_the_documented_dated_shape` (1), `test_process_env.test_run_gate_reaps_a_started_background_descendant` (1). `python3 -I scripts/gen-opencode.py --check` exited 0.
- `git merge --no-edit origin/main` (before finish) -> pending after reviews/finalization.

## Coverage
- New production branches: none (test-only change; `ServiceProfileController` has no conditional branches, only straight delegation + `IfMatch.parse` call + `withUnit` construction). Static review confirmed no `if/?:/&&/||/switch/catch` in controller.
- Branch-to-test list (all controller lines/paths):
  - `view()` delegation/happy path -> `ServiceProfileControllerTest.viewRouteDelegatesTheUnitIdentifier`; 403/404 propagation -> `ServiceProfileControllerEdgeCasesTest.routesPropagateServiceDenialsConflictsAndValidation`.
  - `availability()` delegation/happy path -> `ServiceProfileControllerTest.availabilityRouteDelegatesTheUnitIdentifier`; 403/404 propagation -> `routesPropagateServiceDenialsConflictsAndValidation`.
  - `history()` delegation/happy path -> `ServiceProfileControllerTest.historyRouteDelegatesTheUnitIdentifier`; 403/404 propagation -> `routesPropagateServiceDenialsConflictsAndValidation`.
  - `supervisor()` delegation/happy path -> `ServiceProfileControllerTest.supervisorRouteDelegatesTheUnitIdentifier`; 403/404 propagation -> `routesPropagateServiceDenialsConflictsAndValidation`.
  - `publish()` 201/location/body + `withUnit` override -> `ServiceProfileControllerTest.publishRouteReturnsCreatedWithTheNewProfile` and `ServiceProfileControllerEdgeCasesTest.publishOverridesUnitIdAndPassesThroughFields` (max-length/Unicode/RTL/emoji/empty/midnight pass-through); null-scalar/empty-list pass-through -> `publishPassesThroughNullFieldsAndPropagatesServiceRejections`; 403/404/422/412 propagation -> `routesPropagateServiceDenialsConflictsAndValidation` and `publishPassesThroughNullFieldsAndPropagatesServiceRejections`.
  - `approve()` happy path/version parse -> `ServiceProfileControllerTest.approveRouteParsesTheVersionPreconditionAndPassesItToTheService`; missing/blank If-Match 428 -> `approveRejectsMissingIfMatch` / `approveRejectsBlankMalformedAndNonPositiveIfMatch`; malformed/non-positive 422 -> `approveRejectsBlankMalformedAndNonPositiveIfMatch`; stale 412 propagation -> `approvePropagatesStaleVersionConflictFromService`; 403/404/412 propagation -> `routesPropagateServiceDenialsConflictsAndValidation`.
  - `withUnit()` private helper is executed by every publish test above (no branch).
- No uncovered line/branch identified in `ServiceProfileController`; no production code changed. No threshold lowered, no exclusion added, no test skipped.
- The reported "coverage check" failure is NOT a JaCoCo coverage miss. It is a Maven build failure before test execution: dependency resolution of `software.amazon.awssdk:bom:pom:2.60.0` returned HTTP 429 from Maven Central (`/opt/m2` has aws sdk 2.59.7 cached but not 2.60.0; BOM/S3 2.60.0 absent). No JaCoCo report was produced.
- Coverage command (blocked by env): `mvn -f apps/api/pom.xml -Dtest=ServiceProfileControllerEdgeCasesTest,ServiceProfileControllerTest test` then full JaCoCo by integrator/Delivery.

## Review verdicts
- plan-reviewer: GO (re-review after fixing initial NO-GO gaps: explicit propagation matrix, null-scalar/empty-list pass-through, exact commands documented)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO (re-review after note-integrity fix; Maven execution/JaCoCo/SpotBugs blocked by env 429/missing cached deps, documented as environment blocker separate from product defects)
- senior-backend: consulted (bounded proposal recorded in
