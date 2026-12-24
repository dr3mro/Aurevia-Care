# START-181 · API: edge-case tests for `InstructionController`

PR #2011, tested branch tip 2668959cb046e4aadbdb557a090e48e9eda7e8a4.

Task: START-181

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-181 API: edge-case tests for `InstructionController`

## Scope
- `apps/api/src/test/java/com/aurevia/messaging/instructions/InstructionControllerEdgeCasesTest.java` (new test only)

## Requirements
- MSG-01, ARC-02

## Plan (before coding)
1. Read controller/service/inputs/contract/actions/store and existing tests.
2. Identify gaps at controller level vs required edge-case list.
3. Add controller-level edge-case tests using same fixture style as `InstructionControllerTest`.
4. Run targeted Maven tests and SpotBugs; record evidence.
5. Collect reviewer verdicts.

## Gap analysis (existing coverage)
- `InstructionControllerTest` covers: happy path all routes (define/send/replace/withdraw/get/list), missing If-Match -> 428, invalid If-Match -> 422, patient read own content.
- `InstructionServiceEdgeCasesTest` covers many service-level validations/roles/tenant/stale/time cases but not through `InstructionController` routes.
- Missing at controller level (this task): null/empty/whitespace/max-length inputs on controller routes; Arabic/RTL/emoji preservation; wrong role (finance) on all routes; cross-tenant identifier -> 404 / empty list; stale version -> 412 via controller; idempotency-key twice/at same time (N/A - no idempotency key field; nearest real behavior = two identical sends create distinct threads); midnight UTC dueAt accepted; offset instant normalizes to UTC; no facility-timezone field exists (N/A).

## Skill loading (task start)
- aurevia-delivery: matched — all swarm/story tasks (delivery loop).
- aurevia-senior-backend: matched — Java/Spring controller/service test context.
- aurevia-senior-java-build: matched — Maven/SpotBugs/JaCoCo test execution.
- aurevia-context-optimizer: matched — brief named it; used to locate bounded context.
- aurevia-test-engineer: matched — edge-case test design.
- aurevia-plan-reviewer: matched — required pre-code plan review.
- aurevia-code-reviewer: matched — required post-code review.
- aurevia-coverage-auditor: matched — required coverage review/100% branch mapping.
- aurevia-devsecops: matched — required security review (PHI/synthetic/no secrets).
- aurevia-qa-reviewer: matched — brief named it for acceptance/edge-case evidence.
No other non-delivery skill matched beyond those named by the brief.

## Environment / baseline
- `git merge --no-edit origin/main` -> Already up to date.
Tested revision: c512edd69d4b9b0251c3078883d1b80cd21c16e4

## Test evidence
- `git rev-parse HEAD` -> `c512edd69d4b9b0251c3078883d1b80cd21c16e4`
- `mvn -B -f apps/api/pom.xml -pl . -Dtest=InstructionControllerEdgeCasesTest,InstructionControllerTest test` (RUN_TMP=/tmp/aurevia-orca.drhVJ3)
  - Final lines: `Tests run: 17, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  17.385 s`
  - Includes: `InstructionControllerEdgeCasesTest` (14 tests, 0 failures) + `InstructionControllerTest` (3 tests, 0 failures).
- `mvn -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` (RUN_TMP=/tmp/aurevia-orca.38k9EL)
  - Final lines: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS` / `Total time:  19.568 s`

- `python3 -I -m unittest discover -s scripts/tests` (RUN_TMP=/tmp/aurevia-orca.YFQovK)
  - Final lines: `Ran 2652 tests in 126.699s` / `FAILED (failures=5, skipped=1)`
  - Failures (unrelated to this test-only Java change; no scripts/.opencode files changed): `test_check_pack.PackTests.test_committed_opencode_json_is_generated` (opencode.json stale vs generator), `test_simulated_user_skills_need_no_process_sections` (same stale opencode.json), `test_system_namespace_skill_is_not_a_project_skill` (same stale opencode.json), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` (no tracked daily archives found in worktree), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). I did not modify opencode.json/scripts; worker cannot edit protected files.

## Coverage
Command/result (touched test class only; worker does not run full JaCoCo gate): `mvn -B -f apps/api/pom.xml -pl . -Dtest=InstructionControllerEdgeCasesTest,InstructionControllerTest test` -> 17 tests, 0 failures, 0 errors, 0 skipped.
No production code changed (test-only scope). New test branches/assertions map:
- defineTemplate null/empty/whitespace/overlong unitId/templateId/title/body/language -> 422 INVALID_* : `defineTemplateRejectsNullEmptyWhitespaceAndOverlongInputs`.
- defineTemplate max-length keys/title/body accepted -> 201 + values preserved : `defineTemplateAcceptsMaxLengthKeysAndText`.
- send null/empty/whitespace/overlong patientId/connectionId/unitId/title/text; blank templateId invalid -> 422 INVALID_* : `sendRejectsNullEmptyWhitespaceAndOverlongTextAndIds`.
- send max-length title/body accepted -> 201 + values preserved : `sendAcceptsMaxLengthText`.
- replace null/empty/whitespace/overlong title/text/reason -> 422 INVALID_* : `replaceRejectsNullEmptyWhitespaceAndOverlongInputs`.
- withdraw null/empty/whitespace/overlong reason -> 422 INVALID_* : `withdrawRejectsNullEmptyWhitespaceAndOverlongReason`.
- replace/withdraw max-length reason/title/body accepted -> revision/state/reason preserved : `replaceAndWithdrawAcceptMaxLengthReason`.
- Arabic + RTL mark + emoji preserved in defineTemplate/send/replace/withdraw fields; Arabic language preserved : `arabicRtlMarkAndEmojiArePreservedThroughControllerRoutes`.
- Wrong role (finance) denied on defineTemplate/send/replace/withdraw/get/listForPatient -> 403 FORBIDDEN : `financeRoleIsDeniedOnEveryControllerRoute`.
- Cross-tenant get/replace/withdraw -> 404 NOT_FOUND; cross-tenant listForPatient empty (org-B caller has READ/WITHDRAW permission+membership; version "1" used) : `crossTenantIdentifierLooksLikeNotFoundOrEmptyList`.
- Stale version on replace/withdraw (If-Match "2", current 1) -> 412 STALE_VERSION : `staleVersionIsRejectedOnReplaceAndWithdraw`.
- Same idempotency key twice / at same time (N/A: no idempotency-key field) nearest real behavior: two identical sequential sends create distinct thread IDs, revision 1, list size 2 : `repeatedIdenticalSendCreatesDistinctThreadsNoIdempotencyKey`.
- actionDueAt midnight UTC accepted; +02:00 offset normalizes to UTC Instant (real Instant.parse boundary) : `actionDueAtMidnightUtcAcceptedAndOffsetNormalizesToUtc`.
- actionDueAt null allowed; empty/whitespace/invalid/past/equal-to-now rejected -> 422 INVALID_ACTIONDUEAT : `actionDueAtNullAllowedButInvalidPastAndNowRejected`.

## Review verdicts
- plan-reviewer: GO (after fixing Required gaps: org-B permissioned membership seeded for cross-tenant 404/empty-list cases with version "1"; DST/facility-timezone mapped as N/A with exact missing input; Tested revision + exact commands + validate-note gate evidence added).
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- No idempotency-key input exists on `SendRequest`/`InstructionStore` (MSG-04 instruction API). "Same idempotency key twice / at same time" is N/A; nearest real behavior tested is two identical sequential sends creating distinct thread IDs (no dedupe). No concurrent same-time test (would be flaky and no key exists).
- No facility-timezone field exists on instruction requests; `actionDueAt` is parsed as ISO-8601 instant (`Instant.parse`) and normalized to UTC. Midnight UTC and offset (+02:00) boundaries are real; daylight-saving wall-clock transitions and different facility time zones are N/A because there is no local facility-timezone input/conversion to represent them.
- Cross-tenant concealment tests seed an org-B clinician with READ/WITHDRAW permission and active membership so permission passes and tenant-scoped lookup proves 404/empty-list (not a 403 short-circuit). Replace/withdraw use If-Match "1" (real current ve
