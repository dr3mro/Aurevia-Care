# START-199 · API: edge-case tests for `GateEvidenceController`

PR #2032, tested branch tip 2f61e0ea4b707e4d7554ba4f1ddd441be6e64368.

Task: START-199

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added controller-level edge-case tests for `GateEvidenceController` (MSG-01, ARC-02) in a single new test class. No production code, existing tests, contracts, or migrations changed.

## Affected requirements

- MSG-01 (gate evidence / audited proof bundle boundary used by the wave)
- ARC-02 (tenant context binding / fail-closed at HTTP boundary)

## Risk class

Routine (test-only, no production behavior change).

## Review owner

orca (worker) with read-only specialist review.

## Data changes

None.

## Authorization boundaries and audit events

No changes. Tests assert existing behavior: org is read from `TenantContext` (`X-Active-Organization`) by `TenantContextInterceptor`, never from the request body; missing auth/tenant context fails closed (401 UNAUTHENTICATED, already covered by existing controller test, re-confirmed by context-scoping setup).

## Migration and rollout considerations

None.

## Test evidence

Tested revision: 45d095259bf28cac41d3dddaafcf8ea0fffd6d4a

Commands run (all from repo root):

1. `mvn -f apps/api/pom.xml -Dtest=GateEvidenceControllerEdgeCasesTest,GateEvidenceControllerHttpTest,GateEvidenceTest -Dsurefire.failIfNoSpecifiedTests=false test`
   - Result: `Tests run: 37, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` (Total time: 19.252 s)
2. `mvn -f apps/api/pom.xml -Dtest=GateEvidenceControllerEdgeCasesTest -Dsurefire.failIfNoSpecifiedTests=false test` (after adding null-json-body case)
   - Result: `Tests run: 8, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`
3. `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false -pl . compile spotbugs:check`
   - Result: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS`
4. `mvn -f apps/api/pom.xml -Dtest=GateEvidenceControllerEdgeCasesTest,GateEvidenceControllerHttpTest -Dsurefire.failIfNoSpecifiedTests=false test` (after review fixes: comment correction, missing active-org fail-closed test, TIMESTAMP_MISSING/CHAIN_INVALID absence assertions)
   - Result: `BUILD SUCCESS` (GateEvidenceControllerEdgeCasesTest: 9 tests, GateEvidenceControllerHttpTest: 3 tests, 0 failures)

Entry point to test trace:
- `POST /api/v1/gate-evidence/produce` (`GateEvidenceController.produce`) -> reads org via `GateEvidenceController.org()` from `TenantContext.current()` (fail-closed 401) -> `GateEvidenceService.produce(org, input)` (validates nonblank org, synchronized, fresh ledger per call) -> `GateEvidenceEvaluator` (blank-audit FAIL codes, Instant/Duration boundaries) -> HTTP response. Exercised by `GateEvidenceControllerEdgeCasesTest` through MockMvc standalone setup with `ApiErrorHandler` + `TenantContextInterceptor` (synthetic-auth), matching existing controller test wiring.

## Coverage

Coverage command: `mvn -f apps/api/pom.xml -Dtest=GateEvidenceControllerEdgeCasesTest,GateEvidenceControllerHttpTest,GateEvidenceTest -Dsurefire.failIfNoSpecifiedTests=false test` (targeted package tests; full JaCoCo/verify left to integrator per AGENTS.md). SpotBugs: `compile spotbugs:check` clean (0 bugs).

New/changed branches covered (all in new test class, no production code changed):

| Branch / behavior | Test |
|---|---|
| Controller org() non-null path via context header for ORG_A | `producesReportScopedToContextOrganization_notBody` (asserts organizationId=ORG_A, verdict PASS) |
| Controller org() non-null path via different context header for ORG_B (context binding, not body) | `producesReportScopedToContextOrganization_notBody` (asserts organizationId=ORG_B, verdict PASS) |
| Max-length/Unicode/Arabic/RTL mark (U+200F)/emoji string pass-through across snapshot/journal/restore/commands/audit fields | `maxLengthAndUnicodeTextFieldsAcceptedInBody` (asserts 200 PASS, 5 records) |
| Blank/whitespace audit text fields -> evaluator FAIL verdict (not 422) with each *_MISSING code; non-null timestamp/valid chain false sides | `emptyOrBlankAuditTextFieldsYieldFailVerdictNotException` (asserts 200, verdict FAIL, AUDIT record FAIL, contains ACTOR/PURPOSE/SCOPE/CORRELATION/ACTION/RESOURCE/OUTCOME_MISSING; asserts TIMESTAMP_MISSING and CHAIN_INVALID absent) |
| Authenticated subject present but missing X-Active-Organization -> tenant-selection fail-closed (ARC-02) | `missingActiveOrganizationHeaderFailsClosed` (asserts 422 INVALID_TENANT_SELECTION) |
| Missing @RequestBody -> HttpMessageNotReadableException -> 400 MALFORMED_REQUEST_BODY | `missingBodyIsRejectedByBinding` |
| Malformed JSON body -> 400 MALFORMED_REQUEST_BODY | `malformedJsonBodyIsRejectedByBinding` |
| JSON `null` body -> 400 MALFORMED_REQUEST_BODY | `nullJsonBodyIsRejectedByBinding` |
| Midnight UTC / DST-spring-forward-spanning Instants (Europe/Paris 2026-03-29 01:50 CET->03:10 CEST) evaluated deterministically by Duration only | `midnightUtcAndDstBoundaryInstantsAreEvaluatedDeterministically` (asserts PASS, rpo=10m rto=15m events=1) |
| Duplicate identical POST (no idempotency key) returns same deterministic report with fixed clock | `duplicateIdenticalPostReturnsSameDeterministicReport` (asserts identical response bodies) |

## Review verdicts

- plan-reviewer: GO (optional: empty JSON `{}` / null nested components may cause 500 via `EvidenceInput` compact constructor - not asserted as green test, documented as finding)
- code-reviewer: GO (after fix: DST/midnight comment corrected; no remaining required findings)
- coverage-auditor: GO (optional: added TIMESTAMP_MISSING/CHAIN_INVALID absence assertions)
- devsecops: GO (after fix: missing active-organization fail-closed test added; no remaining findings)
- qa-reviewer: GO (optional: same empty-JSON `{}` null-component 500 observation documented; unicode pass-through test proves acceptance/PASS boundary)

## Clinical and architecture review

Not required (test-only; no signed data, no cross-org sharing, no prescribing, no critical-result workflow change). ARC-02 tenant binding is exercised by context-scoping test.

## Findings

- Domain specialist proposals (brief-driven, no subagent edits):
  - **senior-backend**: Controller is a thin adapter; only real inputs are JSON body (EvidenceInput) and tenant context org. Role/resource-id/version/idempotency/timezone inputs do not exist - do not fabricate assertions. MockMvc setup must match existing controller test (standaloneSetup + ApiErrorHandler + TenantContextInterceptor synthetic-auth).
  - **senior-java-build**: Use targeted surefire `-Dtest=...` (not full verify). SpotBugs must run after compile (`-DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`) to avoid vacuous pass.
  - **test-engineer**: Cover real boundary branches only. Empty/blank audit text is a domain FAIL (200) not a 4xx; missing/malformed/null body is 400 MALFORMED_REQUEST_BODY via ApiErrorHandler. DST/midnight must be relative to fixed clock to avoid RPO failure.
  - **context-optimizer**: Existing tests already cover service-level max-length unicode org, duplicate commands, concurrent produce, midnight/DST restore, and controller missing-tenant/401. Missing at controller level: context-org scoping across two orgs, unicode/max-length body pass-through, blank audit fields over HTTP, body binding rejection, duplicate POST determinism.
- N/A templated cases (mapped to nearest real protection, per AGENTS.md): wrong role = N/A (no role check; endpoint requires authenticated context; missing auth 401 covered by existing `GateEvidenceControllerHttpTest.withoutLoginReturns401`). Cross-tenant identifier looks like not found = N/A (no resource-id lookup/parameter; org is bound from authenticated tenant context only, asserted by context-scoping test; real RLS/DB isolation is outside this controller's inputs and not claimed by mock-backed tests). Stale version = N/A (no version/precondition). Same idempotency key twice / concurrently = N/A (no idempotency-key input; nearest real protecti
