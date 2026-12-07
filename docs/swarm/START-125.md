# START-125 · API: edge-case tests for `ConsolidationService`

PR #1917, tested branch tip a3178f99feebef7fc1f17f7e443c38c50e144fce.

Task: START-125

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-125 - ConsolidationService edge-case tests

## Scope
- `apps/api/src/test/java/com/aurevia/patient/consolidation/ConsolidationServiceEdgeCasesTest.java` (new, test-only)

## Requirements
- PAT-01 (task-listed; note: PAT-01 is "appointments" in `.opencode/config/PROJECT_V1_SPEC.md`, not consolidation domain — recorded as mismatch, no scope/behavior guess made)
- ARC-02 (tenant isolation / no existence leak)

## Acceptance mapping
- Read `ConsolidationService` and existing consolidation tests (`ConsolidationServiceTest`, clause tests, `PatientNegativePathsTest`): done; identified already-covered vs missing cases.
- Added `ConsolidationServiceEdgeCasesTest` with missing expressible edge cases, asserting current behavior only.
- No production code, existing test, contract, or migration changed.
- Non-expressible requested cases documented under "Why this is not finished" (seam limitations, not bugs).

## Plan
- Reused Mockito/JUnit5/TransactionTemplate callback pattern from `apps/api/src/test/java/com/aurevia/it/patientidentity/ConsolidationServiceTest.java`.
- Plan reviewed by `plan-reviewer` (NO-GO then GO after fixes). Fixes applied: real class/path references, alternate-process stub reaches intended confirmationFailure branch, already-covered cases reconciled, non-expressible seams documented.
- Invalid-input tests that fail before transaction use no transaction/repo stubbing; transaction-path tests stub the execute callback.

## Skills loaded
- aurevia-delivery: required delivery loop for every story.
- aurevia-senior-backend: Java/Spring service test patterns and domain invariants.
- aurevia-senior-java-build: Maven/SpotBugs/coverage gate commands.
- aurevia-context-optimizer: identified smallest relevant source/test context.
- aurevia-test-engineer: test design, branch mapping, deterministic tests.
- aurevia-plan-reviewer: pre-code plan review (required gate).
- aurevia-code-reviewer: post-code review (required gate).
- aurevia-coverage-auditor: branch-to-test coverage audit (required gate).
- aurevia-devsecops: security/tenant concealment/PHI check (required gate).

## Findings
- PAT-01/spec mismatch (appointments vs consolidation) noted; ARC-02 applies.
- Non-expressible at `ConsolidationService` seam (no fake tests): "same idempotency key sent twice and at the same time" — service has no idempotency-key parameter/store; "dates at midnight, daylight-saving changes and different facility time zones" — service has no date/time inputs/time-zone seam.
- Existing coverage already present (not duplicated): null reason/IDs (ConsolidationServiceTest.coversRareFailureAndNullInputBranches), stale version consolidate/correct, wrong-role reception/missing-membership on worklist/review/consolidate, open duplicate-key conflict / created-not-visible, correct wrong-role (privacy_auditor) and not-found/stale/conflict paths. Consolidate missing-membership already covered by clause + existing tests.
- Cross-tenant concealment at service seam is proven by repo returning empty Optional => generic 404; this does NOT prove SQL/RLS isolation (DB integration tests own ARC-02 RLS evidence).

## Test evidence
- `git merge --no-edit origin/main` (start) -> `Already up to date.`
- `cd apps/api && mvn -Pno-security -Dtest=ConsolidationServiceEdgeCasesTest,ConsolidationServiceTest,SecondAuthorizedReviewerApprovesConsolidationTest,UseAuditedSupportWorkflowCorrectErroneousConsolidationTest -Dsurefire.failIfNoSpecifiedTests=false test` (run_tmp=/tmp/aurevia-orca.wbItKu)
  - `[INFO] Tests run: 16, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.048 s -- in com.aurevia.patient.consolidation.ConsolidationServiceEdgeCasesTest`
  - `[INFO] Tests run: 71, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `cd apps/api && mvn -q -B -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` (same run_tmp)
  - exit 0, no SpotBugs output (quiet), `target/spotbugsXml.xml` updated 2026-12-04T14:55Z, BugInstance count 0.
- Post-review minor tighten (added insert-argument verifies for max-length boundary tests; removed unused import): `cd apps/api && mvn -Pno-security -Dtest=ConsolidationServiceEdgeCasesTest -Dsurefire.failIfNoSpecifiedTests=false test`
  - `[INFO] Tests run: 16, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `git merge --no-edit origin/main` (before finish) -> `Already up to date.`

Tested revision: c986448cd2f1926b6216e250eaf40f6b128360cc

## Coverage
- Production code changed: none (test-only). No new production branches.
- New test class `ConsolidationServiceEdgeCasesTest` (16 tests) — branch/case mapping:
  - `consolidateRejectsEmptyReason` -> `validateReason("")` rejects empty reason => 422 INVALID_REASON (consolidate path).
  - `correctRejectsEmptyReason` -> `validateReason("")` rejects empty reason => 422 INVALID_REASON (correct path).
  - `consolidateRejectsNonAsciiReason` -> `validateReason` rejects Arabic/RTL mark/emoji => 422 INVALID_REASON (consolidate).
  - `correctRejectsNonAsciiReason` -> `validateReason` rejects Arabic/RTL mark/emoji => 422 INVALID_REASON (correct).
  - `consolidateAcceptsMaxLengthReasonBoundary` -> 200-char reason accepted through full consolidate success path => CONSOLIDATED + SUCCESS audit.
  - `correctAcceptsMaxLengthReasonBoundary` -> 200-char reason accepted through full correct success path => CORRECTED + SUCCESS audit.
  - `consolidateAcceptsMaxLengthAlternateProcessBoundary` -> 32-char `[a-z_]` alternate process accepted (no confirmed identifiers) => CONSOLIDATED + ALTERNATE audit.
  - `consolidateRejectsNonAsciiAlternateProcess` -> non-ASCII/non-pattern alternate process (emoji/Arabic/RTL, no confirmed identifiers) hits confirmationFailure pattern branch => 422 INVALID_ALTERNATE_PROCESS, no writes.
  - `openDeniesWhenMembershipMissing` -> authorize() inactive membership on open => 403 FORBIDDEN + DENIED audit, no insertReview/findPatient.
  - `correctDeniesWhenMembershipMissing` -> authorize() inactive membership on correct => 403 FORBIDDEN + DENIED audit, no consolidation lookup/writes.
  - `reviewCrossTenantIdentifierConcealedAsNotFound` -> repo empty (cross-tenant seam) on review => 404 NOT_FOUND generic, NOT_FOUND audit.
  - `openCrossTenantIdentifierConcealedAsNotFound` -> repo empty on open => 404 NOT_FOUND, no insertReview.
  - `consolidateCrossTenantReviewConcealedAsNotFound` -> review repo empty on consolidate => 404 NOT_FOUND, no lockPair.
  - `correctCrossTenantConsolidationConcealedAsNotFound` -> consolidation repo empty on correct => 404 NOT_FOUND, no lockPair.
  - `openRejectsNullSurvivorId` -> validateId(null,"SURVIVOR") => 422 INVALID_SURVIVOR.
  - `correctRejectsNullReviewId` -> validateId(null,"REVIEW") => 422 INVALID_REVIEW.

## Review verdicts
- plan-reviewer: GO (after addressing required gaps)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers
- For `ConsolidationService` edge-case tests, check the real seam first: no idempotency-key parameter/store and no date/time inputs means those requested cases are not expressible at service level; document them explicitly instead of faking.
- When reviewing plan/test commands, confirm the referenced test class names exist in this checkout (`ConsolidationServiceTest` is under `com.aurevia.it.patientidentity`, not `com.aurevia.patient.consolidation` package path).
- For alternate-process validation tests, pass `confirmedIdentifiers=null/empty` so the test reaches `INVALID_ALTERNATE_PROCESS` pattern validation (not the mutually-exclusive confirmation conflict).


## Why this is not finished
- N/A — task completed within scope. Non-expressible requested cases (idempotency key replay/concurrency; midnight/DST/facility timezone) are documented as seam limitations, not as unfinished code work.
