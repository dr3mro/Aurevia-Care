# START-169 · API: edge-case tests for `CriticalResultController`

PR #1999, tested branch tip e308aa48bd02204973f64bf7563c3592f70418ed.

Task: START-169

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-169 — API: edge-case tests for `CriticalResultController`

Tested revision: 8299f278591240f6c6f0d301a0fd15ad694e953a

## Requirement IDs
- XCH-01
- ARC-02

## Acceptance mapping
- Added `apps/api/src/test/java/com/aurevia/exchange/critical/CriticalResultControllerEdgeCasesTest.java` (only scoped file) using the XCH03-style mocked-service controller pattern.
- Covered real controller behavior today: pass-through delegation for register/report/get and all command methods with null/empty/max-length and Arabic/RTL/emoji text and IDs; `If-Match` missing/blank (428 PRECONDITION_REQUIRED) and malformed/zero (422 INVALID_IF_MATCH) rejected before service; parsed positive version (999999) passed through (no staleness check in controller).
- No production code, existing test, contract, or migration changed.
- Cases mapped as N/A (not fabricated): wrong-role and cross-tenant-not-found are service/repository/RLS concerns (`CriticalResultControllerHttpTest` covers 401/403-no-membership/422-malformed-org only; controller has no role/tenant logic). Stale version 412 is service `requireVersion()` (controller only parses and forwards version). No idempotency-key field exists in any `CriticalContract` request or controller method (nearest real protection: service/repository duplicate constraints and transactional guards). No facility-timezone field exists; `dueAt` is passed through unchanged by controller and parsed as ISO-8601 instant by `CriticalInputs.instant` (midnight/offset/DST-boundary strings included as pass-through inputs).

## Test evidence
Commands run (from repo root):

1. `git rev-parse HEAD`
   - Final line: `8299f278591240f6c6f0d301a0fd15ad694e953a`

2. `mvn -o -f apps/api/pom.xml -Pno-security -Dtest=CriticalResultControllerEdgeCasesTest -Dmaven.repo.local=/tmp/m2 test`
   - Result: FAILED in this environment before test execution because surefire junit-platform provider jar is missing from cached /opt/m2 (`org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1` absent, offline). Compilation completed (`Compiling 893 source files ... to target/test-classes`). Final lines:
     - `[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.6.1:test (default-test) on project aurevia-api: The following artifacts could not be resolved: org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1 (absent)`
     - `[INFO] BUILD FAILURE`

3. Direct JUnit execution (same compiled classes/classpath, environment workaround for missing surefire provider; runs the scoped test only):
   - Command: `java -cp "$(cat /tmp/opencode/cp.txt):apps/api/target/classes:apps/api/target/test-classes:/tmp/opencode" RunOne com.aurevia.exchange.critical.CriticalResultControllerEdgeCasesTest`
   - Final line: `Tests run: 7, Failures: 0`

4. `mvn -o -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests -Dmaven.repo.local=/tmp/m2 compile spotbugs:check`
   - Final lines:
     - `[INFO] BugInstance size is 0`
     - `[INFO] Error size is 0`
     - `[INFO] No errors/warnings found`
     - `[INFO] BUILD SUCCESS`

5. `python3 -I scripts/check-constraints.py`
   - Exit: `0` (no output)

6. `python3 -I -m unittest discover -s scripts/tests`
   - Final line: `FAILED (failures=5, skipped=1)` (`Ran 2652 tests in 121.756s`)
   - Failures are pre-existing/environment and not caused by this change (no scripts/opencode/notes-archive/process-env files touched): `test_check_pack` opencode.json stale (3 tests), `test_notes_files.test_daily_archives_keep_the_documented_dated_shape` (archive dir missing in this checkout), `test_process_env.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup).

7. Repair attempt 2 (2026-12-16, coverage-gate repair): confirmed no production code changed and re-ran scoped test on current HEAD.
   - `git rev-parse HEAD` final line: `8299f278591240f6c6f0d301a0fd15ad694e953a`
   - `java -cp "$(cat /tmp/opencode/cp.txt):apps/api/target/classes:apps/api/target/test-classes:/tmp/opencode" RunOne com.aurevia.exchange.critical.CriticalResultControllerEdgeCasesTest`
   - Final line: `Tests run: 7, Failures: 0`

## Coverage
No production code changed (test-only scoped change), so there are no uncovered production lines/branches to add tests for. JaCoCo 100% cannot be proven by the worker in this environment because the coverage gate fails before test execution due to missing Maven artifacts / Maven Central HTTP 429 (see below). The scoped test class passes (7/7) on current HEAD.

Branch-to-test list (all new/changed branches/paths are in the test class only; production code unchanged):
- `delegatesReadEndpointsWithNullEmptyMaxLengthAndUnicodeIds` -> covers get/report controller pass-through branches for null, empty, max-length, Arabic+RTL+emoji ID inputs; asserts same returned view/report and verifies service called with exact args.
- `delegatesRegisterWithNullEmptyMaxLengthAndUnicodeFields` -> covers register pass-through for null/empty/max-length/Arabic+RTL+emoji fields; asserts response body same result and verifies service.register received exact request objects.
- `delegatesCommandsWithBoundaryAndUnicodeTextFields` -> covers verify/assign/escalate/readBack/acknowledge/followUp/release pass-through including empty/null/max-length/Arabic+RTL+emoji fields and midnight dueAt string; asserts same result and verifies exact request+parsed version args.
- `delegatesAssignWithDstAndOffsetDateStringsUnchanged` -> covers DST-offset and facility-like timezone-offset dueAt strings passed through unchanged; asserts same result and verifies exact args.
- `rejectsMissingAndBlankIfMatchBeforeService` -> covers IfMatch missing/empty/blank 428 PRECONDITION_REQUIRED branch and no delegation for representative commands.
- `rejectsMalformedIfMatchBeforeService` -> covers IfMatch malformed/non-positive 422 INVALID_IF_MATCH branch and no delegation.
- `passesParsedPositiveVersionThroughWithoutStalenessCheck` -> covers parsed positive version pass-through (999999) with no controller staleness check; asserts same result and verifies exact version.

N/A cases (not fabricated, no production code changed): wrong-role and cross-tenant-not-found are service/repository/RLS concerns (controller has no role/tenant logic). Stale version 412 is service `requireVersion()`; controller only parses/forwards version. No idempotency-key field exists in any `CriticalContract` request or controller method (nearest real protection: service/repository duplicate constraints and transactional guards). No facility-timezone field exists; `dueAt` is passed through unchanged by controller and parsed as ISO-8601 instant by `CriticalInputs.instant`.

Repair attempt 1 (2026-12-16): coverage gate failed before JaCoCo ran due to environment dependency resolution failure, not missing coverage. `scripts/coverage-check.sh` runs `mvn -q -B -f apps/api/pom.xml -Pno-security verify` (triggered because changed file is under `apps/api/`). Maven could not resolve `software.amazon.awssdk:bom:pom:2.60.0` (HTTP 429 from Maven Central) and then `software.amazon.awssdk:s3:jar` version was missing because the BOM import failed. Local cache `/opt/m2/software/amazon/awssdk/bom/2.60.0/` contained only `bom-2.60.0.pom.lastUpdated` (no pom); `s3:2.60.0` jar is not cached in `/opt/m2` or `/tmp/m2`. Copied existing `/tmp/m2/.../bom-2.60.0.pom` into `/opt/m2` to clear stale marker, but could not obtain `s3-2.60.0.jar` (Maven Central returned 429 again).

Repair attempt 2 (2026-12-16, this attempt): coverage gate still fails in this environment for the same infrastructure reason (Maven Central HTTP 429 / missing cached surefire-junit-platform provider and AWS SDK s3 jar). No production code changed, so there are zero uncovered production lines/branches attributable to this task. I did not lower thresholds, add exclusions, or add suppressions. Scoped test re-run passed (`Te
