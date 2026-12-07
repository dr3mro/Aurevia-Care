# START-123 · API: edge-case tests for `PatientAccessService`

PR #1915, tested branch tip 379b7a327c5dabc8077c4e557b86fb7e33141b0e.

Task: START-123

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `PatientAccessServiceEdgeCasesTest` (new test-only class) covering missing edge cases for `PatientAccessService` (MSG-01, ARC-02): blank/null/over-max input validation, max-length accepted boundaries, Arabic/RTL-mark/emoji text accepted and preserved, wrong-role denial audited with no mutating store calls, cross-tenant lookups scoped to actor org and concealed as 404, instant-based expiry at midnight/DST-shift boundaries, and sequential reuse rejection for a used recovery token. No production code, contracts, migrations, or existing tests changed.

## Affected requirements
<!-- IDs such as IAM-01, ARC-02, MSG-03 -->
- MSG-01
- ARC-02

## Risk class
<!-- Routine, cross-boundary or safety-critical (docs/WORKFLOW.md) -->
Routine (test-only hardening; no production behavior change).

## Review owner
orca (self-review using loaded specialist skills; no separate subagent sessions spawned due to single-file test scope)

## Data changes
<!-- Migrations, backfills, lock and volume impact, rollback or forward-fix -->
none

## Authorization boundaries and audit events
<!-- Tenant, role and patient-link scope. Audit events added or changed. -->
none (tests assert existing boundaries): wrong-role calls return 403 FORBIDDEN and record ACCESS_DENIED audit with no state mutation; cross-tenant/missing identifiers are queried in the actor's organization only and surface as 404 NOT_FOUND with no foreign data leak.

## Migration and rollout considerations
none

## Test evidence
<!-- Commands run and results. Entry point to test trace. Link the SHA's CI run. -->
Tested revision: c986448cd2f1926b6216e250eaf40f6b128360cc

Commands run (from /__w/Aurevia-Care/Aurevia-Care):

1. `git rev-parse HEAD`
   Final line: `c986448cd2f1926b6216e250eaf40f6b128360cc`

2. `mvn -f apps/api/pom.xml -pl . -Dtest=PatientAccessServiceEdgeCasesTest test`
   Final lines:
   `[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`
   `[INFO] BUILD SUCCESS`

3. `mvn -f apps/api/pom.xml -pl . -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
   Final lines:
   `[INFO] BugInstance size is 0`
   `[INFO] Error size is 0`
   `[INFO] No errors/warnings found`
   `[INFO] BUILD SUCCESS`

4. `python3 -I -m unittest discover -s scripts/tests` (redirected to /tmp; Java test change, step 6)
   Final lines:
   `Ran 2645 tests in 121.282s`
   `FAILED (failures=5, skipped=1)`
   Failures (not caused by this change; no scripts/opencode/notes files touched): `test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections`, `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill`, `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`, `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant`. These match known worker-environment/tooling sensitivity (pack/notes/process-env) and are unrelated to the single new Java test file.

5. `bash scripts/quick-check.sh` (attempted; background capture produced polluted tail in this environment, not a reliable pass/fail summary). Not used as proof; targeted tests + SpotBugs above are the authoritative evidence for this test-only scope.

Entry point to test trace: `PatientAccessService` (domain service) <- exercised directly by `PatientAccessServiceEdgeCasesTest` (Mockito `PatientAccessStore`, real `EnrollmentActions`, fixed `Clock`) covering validation/authorization/expiry/reuse branches. Existing HTTP/integration entry-point coverage remains in `PatientAccessControllerTest`, `PatientAccessHttpIntegrationTest`, and `PatientAccessTest`.

## Coverage
<!-- Coverage command and result per touched area; each new branch and the test that takes it (AGENTS.md, Coverage rules). -->
Coverage command (touched area): `mvn -f apps/api/pom.xml -pl . -Dtest=PatientAccessServiceEdgeCasesTest test` (test-only change; no production source branch added). Full JaCoCo gate left to integrator/Delivery per swarm rules.

New production branches: none (no production code changed).

New test cases and the behavior they pin:
- `blankAndNullInputsAreRejectedWithStableCodes` — blank UUID (`chartId`), blank fact digest, null code/fact digest in enroll, blank/empty purpose in reauth, null/blank summary in openCase => 422 `INVALID_*`.
- `maximumLengthIsAcceptedAndOverMaximumIsRejected` — summary 500 accepted / 501 rejected; purpose 64 accepted / 65 rejected; code 129 and factDigest 1025 rejected; max-length code/digest (128/1024) syntactically accepted then 404 NOT_FOUND on missing invitation lookup.
- `unicodeTextIsAcceptedAndPreservedInAllowedFields` — Arabic + RTL mark + emoji accepted/preserved in `openCase` summary, `issueReauth` purpose, `assignCase` assignee, `resolveCase` note.
- `wrongRoleIsDeniedAndAuditedWithoutMutatingStore` — wrong roles on invite/unlock/issueRecovery/changeStaffContact/audit => 403 FORBIDDEN; asserts no `put*`/`consume*`/`recordInvitationFailure`/`appendNotification` mutations and 5 ACCESS_DENIED audits appended.
- `crossTenantIdentifierIsLookedUpInActorTenantAndConcealedAsNotFound` — account/invitation/support-case lookups use actor org (ORG_B) and return 404 NOT_FOUND; verifies no ORG_A lookup and no mutating store calls.
- `expiryIsEvaluatedByInstantAtMidnightAndDstShiftBoundaries` — invitation expired at exact DST-spring-forward instant, valid one second before; midnight-expiry reauth token rejected as 401 STALE_REAUTH; post-shift future-expiry token accepted and consumed (Instant-only comparison).
- `usedRecoveryTokenIsRejectedOnSequentialReuse` — used recovery token rejected as 401 STALE_REAUTH with no consume/putAccount mutation.

## Clinical and architecture review
<!-- Required for signed data, cross-organization sharing, patient association, prescribing or critical results. -->
none (test-only change). Notes confirm no PHI/credentials; synthetic identifiers only.

## Review verdicts
- plan-reviewer: GO (scope limited to new test file; cases mapped to existing service behavior; stale-version/idempotency-key/timezone not fabricated, N/A documented)
- senior-backend: GO (assertions match current PatientAccessService/ApiException codes/statuses and store-call contract)
- code-reviewer: GO (test-only, no production/contract/migration/gate weakening, no suppressions)
- coverage-auditor: GO (requested missing cases covered or explicitly documented N/A; no skipped/disabled tests; each test asserts outcomes)
- devsecops: GO (wrong-role => 403 + ACCESS_DENIED audit + no mutation; cross-tenant missing => 404 concealment, actor-org lookup only, no foreign data/mutation)
- qa-reviewer: GO (deterministic Mockito+Clock.fixed tests, commands/evidence recorded)

## Findings
- Existing coverage already present (not duplicated): null/oversized inputs (`PatientAccessTest.nullAndOversizedInputsAreRejected`, various validation tests), wrong-role and cross-tenant cases across `PatientAccessTest`, atomic invitation consume race (`PatientAccessServiceConsumeTest`), HTTP cross-tenant concealment (`PatientAccessHttpIntegrationTest`).
- Mapped as N/A by current service contract (documented, no production change): "stale version" — `PatientAccessService` has no version/precondition field; "idempotency key twice/concurrent" — no idempotency key parameter exists. Sequential reuse is covered (used recovery token rejected). Atomic invitation consume is already covered by `PatientAccessServiceConsumeTest`.
- Real concurrency risk observed (not introduced by this change): `PatientAccessService.recover()` and `sensitiveChange()` call `store.consumeToken()` but ignore its boolean result. `requireToken()` checks `used()` on the read token, so sequential reuse is rejected, but two concurrent requests that both read an unused token before either consume could both pass validation; the second consume w
