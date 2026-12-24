# START-147 · API: edge-case tests for `FollowUpService`

PR #1977, tested branch tip 7a5d0ba59e656556b2987db483812e033cae83ad.

Task: START-147

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added edge-case unit tests for `FollowUpService` in `FollowUpServiceEdgeCasesTest` (test-only). No production code, existing tests, contracts, or migrations changed.

Skills loaded (task-matched): `aurevia-delivery` (every story), `aurevia-senior-backend` (service behavior/validation), `aurevia-senior-java-build` (Maven/SpotBugs/compile gate), `aurevia-context-optimizer` (bounded discovery), `aurevia-test-engineer` (edge-case test design), `aurevia-plan-reviewer` (pre-code plan review), `aurevia-code-reviewer` (post-code review), `aurevia-coverage-auditor` (branch/test mapping), `aurevia-devsecops` (security/PHI check). No additional skill matched beyond these.

## Affected requirements
- CLN-01
- ARC-02

## Risk class
Routine (new test class only; no production behavior change).

## Review owner
orca (primary), with read-only reviewer subagents (plan/code/coverage/devsecops/qa).

## Data changes
None.

## Authorization boundaries and audit events
None changed. Tests assert existing behavior: wrong role for `tasks()` (missing `APPOINTMENT_READ`) returns 403 `FORBIDDEN` and records a `DENIED` audit (`FOLLOWUP_TASK_READ`, follow-up id). Existing tests already cover cross-tenant concealment (404 NOT_FOUND) and other denial/audit paths.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 3b2e9bd8da0b602f6490340db15a57a20fdd0345

Environment note: `mvn -o -B -f apps/api/pom.xml -Dmaven.repo.local=/opt/m2 -Dtest='FollowUpServiceEdgeCasesTest,FollowUpServiceTest' test` could not complete test execution because `/opt/m2` is missing `org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1` (and aws-sdk 2.60.0 BOM parent artifacts required an offline-cache workaround in `/tmp`). The module and test classes compiled successfully (`test-compile` BUILD SUCCESS, 875 test source files compiled including the new test). I executed the compiled JUnit Jupiter tests with a small reflection harness against the test runtime classpath from `dependency:build-classpath` (synthetic/local only) to obtain real pass/fail evidence.

Commands/results:

1. `cd /__w/Aurevia-Care/Aurevia-Care && mvn -o -B -f apps/api/pom.xml -Dmaven.repo.local=/tmp/aurevia-orca.GdqoiG/m2c -Dtest='FollowUpServiceEdgeCasesTest,FollowUpServiceTest' test > /tmp/aurevia-orca.GdqoiG/test-run6.out 2>&1; echo EXIT:$?; tail -30 /tmp/aurevia-orca.GdqoiG/test-run6.out`
   - EXIT:1 (test execution blocked by missing surefire-junit-platform provider)
   - Final lines: `Compiling 875 source files...` / `BUILD FAILURE` / `The following artifacts could not be resolved: org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1 (absent) ... in offline mode`

2. `cd /__w/Aurevia-Care/Aurevia-Care && mvn -o -B -f apps/api/pom.xml -Dmaven.repo.local=/tmp/aurevia-orca.GdqoiG/m2c -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check > /tmp/aurevia-orca.GdqoiG/spotbugs.out 2>&1; echo EXIT:$?; tail -20 /tmp/aurevia-orca.GdqoiG/spotbugs.out`
   - EXIT:0
   - Final lines: `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS`

3. `cd /__w/Aurevia-Care/Aurevia-Care && java -cp "/tmp/aurevia-orca.GdqoiG:apps/api/target/test-classes:apps/api/target/classes:$(cat /tmp/aurevia-orca.GdqoiG/cp.txt)" RunTests2 com.aurevia.scheduling.followup.FollowUpServiceEdgeCasesTest`
   - EXIT:0
   - Final line: `TOTAL 15 passed=15 failed=0`

4. `cd /__w/Aurevia-Care/Aurevia-Care && java -cp "/tmp/aurevia-orca.GdqoiG:apps/api/target/test-classes:apps/api/target/classes:$(cat /tmp/aurevia-orca.GdqoiG/cp.txt)" RunTests2 com.aurevia.it.schedulingfollowup.FollowUpServiceTest`
   - EXIT:0
   - Final line: `TOTAL 42 passed=42 failed=0`

5. Follow-up package unit tests (same harness, excludes DB/integration tests `JdbcFollowUpStoreTest` and `it/FollowUpHttpIntegrationTest`):
   - `FollowUpAuthorizationGuardTest` -> `TOTAL 2 passed=2 failed=0`
   - `FollowUpBookingServiceTest` -> `TOTAL 2 passed=2 failed=0`
   - `FollowUpCommandServiceTest` -> `TOTAL 5 passed=5 failed=0`
   - `FollowUpConfigurationTest` -> `TOTAL 5 passed=5 failed=0`
   - `FollowUpControllerTest` -> `TOTAL 6 passed=6 failed=0`

6. `python3 -I -m unittest discover -s scripts/tests -q > /tmp/aurevia-orca.GdqoiG/pytests.out 2>&1; echo EXIT:$?; tail -10 /tmp/aurevia-orca.GdqoiG/pytests.out`
   - EXIT:1
   - Summary: `Ran 2652 tests in 123.645s` / `FAILED (failures=5, skipped=1)`
   - Failures (unrelated to this test-only Java change): `test_check_pack.PackTests.test_committed_opencode_json_is_generated` (stale opencode.json diff), `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections` (stale opencode.json), `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill` (stale opencode.json), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` (empty archives), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). No Python/scripts files changed.

7. Repair attempt 1 (coverage gate failure triage, 2026-12-15): the reported "coverage check failed" output is a Maven dependency-resolution failure, not a JaCoCo miss. `scripts/coverage-check.sh` runs `mvn -q -B -f apps/api/pom.xml -Pno-security verify`; it fails before tests/coverage with HTTP 429 resolving `software.amazon.awssdk:aws-sdk-java-pom:pom:2.60.0` (missing from `/opt/m2`, only `.lastUpdated` present) and then missing surefire provider. Confirmed locally:
   - `cd /__w/Aurevia-Care/Aurevia-Care && rm -f /opt/m2/software/amazon/awssdk/aws-sdk-java-pom/2.60.0/aws-sdk-java-pom-2.60.0.pom.lastUpdated /opt/m2/software/amazon/awssdk/bom/2.60.0/bom-2.60.0.pom.lastUpdated && cp /tmp/aurevia-orca.GdqoiG/m2c/software/amazon/awssdk/aws-sdk-java-pom/2.60.0/aws-sdk-java-pom-2.60.0.pom /opt/m2/software/amazon/awssdk/aws-sdk-java-pom/2.60.0/ && echo FIXED_CACHE` -> `FIXED_CACHE` (system cache repair, not a repo file)
   - `cd /__w/Aurevia-Care/Aurevia-Care && mvn -o -B -f apps/api/pom.xml -Dmaven.repo.local=/tmp/aurevia-orca.GdqoiG/m2c -DskipTests -Djacoco.skip=true -Dspotbugs.skip=true test-compile 2>&1 | tail -5` -> EXIT:0 / `BUILD SUCCESS` / `Total time:  15.082 s`
   - `mvn -o ... -Pno-security verify` still cannot execute tests in this environment because `org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1` is absent from both `/opt/m2` and `/tmp/aurevia-orca.GdqoiG/m2c` (no download possible under policy; 429 previously blocked central). No production code was touched, so no new production line/branch is uncovered by this change.

## Coverage
Touched production code: none (test-only change). No production line/branch added or changed, so JaCoCo production coverage is unaffected by this task; the 100% gate is blocked by environment (Maven 429 / missing surefire-junit-platform provider), not by an uncovered production branch.
Touched test file: `apps/api/src/test/java/com/aurevia/scheduling/followup/FollowUpServiceEdgeCasesTest.java`.

New/changed test branches/assertions (each mapped to a test):
- `suggestRejectsEmptyStringsForRequiredInputs` -> empty string `patientId`/`facilityCode`/`visitType`/`encounterAt` hit `uuid()`/`code()`/`instant()` invalid branches; asserts 422 codes `INVALID_PATIENT_ID`, `INVALID_FACILITY_CODE`, `INVALID_VISIT_TYPE`, `INVALID_ENCOUNTER_AT` and `booking.book` never called.
- `commandsRejectNullIdentifiers` -> null `suggestionId` for override/confirm, null `followUpId` for createTask/tasks, null `taskId` for completeTask hit uuid invalid branch; asserts 422 `INVALID_SUGGESTION_ID`/`INVALID_FOLLOW_UP_ID`/`INVALID_TASK_ID`.
- `suggestAcceptsMaxLengthVisitTypeAndUsesRuleLookup` -> max-length 32-char visit type passes `code()` validation, reaches rule/prior lookup, and follows existing no-rule path; asserts 422 `NO_FOLLOW_UP_RULE`.
- `suggestUsesMidnightUtcEncoun
