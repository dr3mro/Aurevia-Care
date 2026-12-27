# ATTACHMENT-SCANNER - Scan uploads with a real malware scanner instead of a caller-supplied verdict

## Story
- Task: `01466000-ATTACHMENT-SCANNER`
- Requirements: `MSG-03`, `ARC-06`, `OPS-02`
- Scope: `apps/api/src/main/java/com/aurevia/documents/scanning`, `apps/api/src/test/java/com/aurevia/documents/scanning`

## What was done in this segment (4 of 4)
- Resumed from existing branch commit `aadbceeef` ("Agent changes for ATTACHMENT-SCANNER") after merge with `origin/main` (commit `58d85bd50`).
- Confirmed the scanning package already implements the requested port/adapters/job and tests.
- Fixed Javadoc `{@link}` targets in the scanning package to be fully qualified (required by `scripts/tests/test_java_conventions.py` / Doxygen rule).
- Addressed review findings (in scope): hardened `ClamAvNetworkScanner.parseResponse()` to accept only strict ClamAV INSTREAM shapes (`stream: OK`, `stream: <signature> FOUND`, `stream: <reason> ERROR`); capped `readResponse()` to 4096 bytes to prevent unbounded reads; made `DeterministicMalwareScanner` fail closed for unknown/unconfigured checksums (no guessed clean verdict). Added regression tests for malformed responses, oversized response, and unknown checksum.
- Verified targeted tests, SpotBugs, convention test, and wiring check on this revision.
- No files outside scope.

## Acceptance mapping
1. Scanner port with ClamAV network adapter and deterministic test adapter; background job scans quarantined bytes and records engine, version, checksum and time.
   - `MalwareScanner` port (`scan(bytes, expectedChecksum)`).
   - `ClamAvNetworkScanner` uses ClamAV INSTREAM/VERSION over TCP, computes SHA-256, returns `ScanReport(engine, engineVersion, checksum, clean, scannedAt, detail)`. Connection/timeout/protocol/error response -> `ScanUnavailableException`.
   - `DeterministicMalwareScanner` supports configured clean/denied checksums, detects EICAR content, and can be set unavailable/available.
   - `QuarantineScanJob.scan(...)` reads quarantined bytes, rejects checksum mismatch, calls scanner, returns empty on `ScanUnavailableException` (keeps quarantine), refuses mismatched report checksum, records verdict via `QuarantineService.scan(...)` as scanner identity with engine/version/checksum/scannedAt detail.
2. Only scanner identity may record a verdict. Timeout/missing scanner keeps file in quarantine.
   - `QuarantineService.scan` (existing, outside scope) authorizes `Action.SCAN` for `security_scanner` only; job passes scanner actor. Job catches `ScanUnavailableException` and records nothing.
3. Tests: EICAR, scanner outage, file replaced after its scan, a staff user who calls `/scan`.
   - `QuarantineScanJobTest#eicarTestStringIsDetectedAndRecordedAsFailed`
   - `QuarantineScanJobTest#scannerOutageKeepsArtifactInQuarantine`
   - `QuarantineScanJobTest#replacedFileAfterScanIsNotRecorded`
   - `QuarantineScanJobTest#staffUserCallingScanIsDenied` (also asserts Action.SCAN denied for clinical_assistant and allowed for security_scanner)

## Test evidence
Tested revision: a85109b5227ab2005f9cc705a6bdced77bff05f5

Commands (run at /__w/Aurevia-Care/Aurevia-Care):

1. `mvn -q -B -f apps/api/pom.xml -Dtest='QuarantineScanJobTest,ClamAvNetworkScannerTest,DeterministicMalwareScannerTest,ScanReportTest' test`
   Final lines: `EXIT:0` (quiet success)

2. `python3 -I -m unittest discover -s scripts/tests -p test_java_conventions.py`
   Final lines:
   `..`
   `----------------------------------------------------------------------`
   `Ran 2 tests in 0.034s`
   `OK`

3. `python3 -I scripts/check-wiring.py`
   Final lines: `EXIT:0` (no new violations)

4. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   Final lines: `EXIT:0` (quiet success)

5. `mvn -q -B -f apps/api/pom.xml jacoco:report`
   Final lines: `EXIT:0`

7. Post-fix re-run (after hardening commit): `mvn -q -B -f apps/api/pom.xml -Dtest='QuarantineScanJobTest,ClamAvNetworkScannerTest,DeterministicMalwareScannerTest,ScanReportTest' test` -> `EXIT:0`; SpotBugs -> `EXIT:0`; `python3 -I -m unittest discover -s scripts/tests -p test_java_conventions.py` -> `Ran 2 tests ... OK`; jacoco report regenerated (all scanning classes 0 missed).

6. `bash scripts/quick-check.sh` (captured to /tmp/aurevia-orca.quick.out)
   Final lines: `EXIT:1` (failed). Failures observed: 10 `test_javadoc_links_are_fully_qualified` in scanning package (fixed in this segment) plus 4 pre-existing/unrelated failures (`test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections`, `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill`, `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`, `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant`). The 10 scanning failures were resolved before commit; the 4 unrelated failures were not in scope and not caused by this change.

8. Repair pass (this session, tool evidence): added in-scope cross-tenant negative test `QuarantineScanJobTest#crossTenantScannerIsDenied` (ARC-06). `mvn -q -B -f apps/api/pom.xml -Dtest='QuarantineScanJobTest' test` -> `EXIT:0` (quiet success) on working tree (same branch). Also re-ran `mvn -q -B -f apps/api/pom.xml -Dtest='QuarantineScanJobTest,ClamAvNetworkScannerTest,DeterministicMalwareScannerTest,ScanReportTest' test` -> `EXIT:0` after the edit.

Not run: full `bash scripts/worker-check.sh` (includes frontend-check.sh, integration tests, db/check.sh; heavy / integration env-dependent). Targeted scanning tests, SpotBugs, wiring, and Java convention tests were run as shown. Integrator runs full gate.

## Coverage
Command: `mvn -q -B -f apps/api/pom.xml -Dtest='QuarantineScanJobTest,ClamAvNetworkScannerTest,DeterministicMalwareScannerTest,ScanReportTest' test && mvn -q -B -f apps/api/pom.xml jacoco:report`
Result (JaCoCo CSV for `com.aurevia.documents.scanning`): all 5 classes 100% instruction/branch/line/method (0 missed).

| Class | Line miss | Branch miss | Method miss |
|---|---:|---:|---:|
| ClamAvNetworkScanner | 0 | 0 | 0 |
| QuarantineScanJob | 0 | 0 | 0 |
| DeterministicMalwareScanner | 0 | 0 | 0 |
| ScanUnavailableException | 0 | 0 | 0 |
| ScanReport | 0 | 0 | 0 |

New/changed branches and covering tests (scanning package, this story):
- `QuarantineScanJob.scan`: checksum mismatch (bytes replaced) -> `replacedFileAfterScanIsNotRecorded`; scanner unavailable -> `scannerOutageKeepsArtifactInQuarantine`; report checksum mismatch -> `mismatchedReportChecksumIsRejected`; clean verdict path -> `cleanScanRecordsVerdictAndProvenance`; failed/EICAR verdict path -> `eicarTestStringIsDetectedAndRecordedAsFailed`; detail with/without result and bounded length -> `detailFormatsAndBounds`; cross-tenant scanner denied (no verdict recorded, artifact unchanged) -> `crossTenantScannerIsDenied`.
- `DeterministicMalwareScanner.scan`: unavailable (custom/blank/null reason) -> `unavailableScannerThrows`; restored after outage -> `canBeRestoredAfterOutage`; configured infected -> `reportsConfiguredInfectedChecksum`; EICAR content -> `detectsEicarTestString`; configured clean -> `reportsConfiguredCleanChecksum`; checksum mismatch/null args -> `rejectsChecksumMismatch`.
- `ClamAvNetworkScanner`: clean response -> `cleanResponseProducesCleanReport`; EICAR FOUND -> `eicarResponseProducesFailedReport`; ERROR response -> `errorResponseIsUnavailable`; unrecognized response -> `unrecognizedResponseIsUnavailable`; empty scan response -> `emptyScanResponseIsUnavailable`; empty version response -> `emptyVersionResponseIsUnavailable`; missing scanner connect failure -> `missingScannerIsUnavailable`; checksum mismatch/null args -> `checksumMismatchIsRejected`; constructor arg validation (null/blank/range/timeout/clock) -> `constructorValidatesArguments`; parse/read helper branches -> `parseAndReadHelpers`; unsupported digest -> `digestRejectsUnsupportedAlgorithm`; close-failure suppression on connect failure -> `closeFailureAfterConnectFailureIsSuppressed`; version-check IO failure via socket factory throw -> `instreamIoFailureIsUnavailable`; scan-command failure after version succeeds -> `scanCommandFailureAfterVersionIsUnavailable`.
- `ScanReport` compact constructor: normalization and null/blank validation branches -> `validatesAndNormalizesFields`, `rejectsMissingOrBlankFields`.

## Review verdicts
- plan-reviewer: not run (no new code plan authored in this segment; code existed from prior segment and only in-scope hardening fixes were made). See Findings.
- code-reviewer: GO (after in-scope fixes; scope-limited wiring gap recorded in Findings)
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: NO-GO

## Findings
- Scope limit: the task scope is only `com.aurevia.documents.scanning`. The existing `/scan` controller endpoint (`DocumentArtifactController#scan`) and `QuarantineService.scan(Actor, id, ScanRequest, expectedVersion)` still accept a caller-supplied verdict outside this package. This change adds the scanner port/adapters/job that compute verdicts from actual bytes, but wiring the controller/flows to invoke the job instead of taking caller verdict is outside scope and would require API/contract changes (OpenAPI) and cross-package edits.
- The QuarantineScanJob is a plain class (not a Spring bean) to stay within scope; it is constructed with a `QuarantineService` and `MalwareScanner`. Deterministic/ClamAV adapters are usable directly. Production scheduling/wiring needs a follow-up in the documents wiring/controller layer.
- `bash scripts/quick-check.sh` reported 4 unrelated pre-existing/environment failures (opencode.json generated check, daily archive shape, process_env reaper) not caused by this change; 10 Javadoc qualifier failures in this package were fixed.
- Review fix: `DeterministicMalwareScanner` now fails closed for unconfigured checksums (no guessed clean result). `ClamAvNetworkScanner` now rejects malformed INSTREAM responses and caps response size at 4096 bytes.
- QA review (aurevia-qa-reviewer, subagent session ses_d4b020851ffeOQ6KEgy6EixX1p, reviewer evidence): returned NO-GO. Critical (scope-blocked): `QuarantineScanJob` has no production caller/scheduler/Spring wiring and `POST /{id}/scan` still accepts caller-supplied verdict (`DocumentArtifactController.java:95-99`, `QuarantineService.java:109-124`), so end-to-end "nothing examines an uploaded file" is not satisfied by this scoped change. Required (scope-blocked): no HTTP integration test exercising `POST /{id}/scan` as staff user against real controller/wiring. Required (fixed in-scope): added cross-tenant negative `QuarantineScanJobTest#crossTenantScannerIsDenied` proving a scanner from another org cannot record a verdict (404 NOT_FOUND, artifact unchanged). Optional: bind job to tenant-scoped object-store read when wired.
- QA re-run (this repair pass, subagent session ses_d4afb5677ffee0HEU2NTyebyfb, reviewer evidence, no code changes): confirmed in-scope deliverables pass (port, ClamAV adapter, deterministic adapter, job scans bytes and records engine/version/checksum/time; outage keeps quarantine; EICAR/replaced-file/staff-denied/cross-tenant-denied covered). Final verdict remains NO-GO because the only remaining blockers are outside scope: production caller/wiring and caller-supplied `/scan` endpoint/contract + missing HTTP integration test. No in-scope code fix available without violating declared scope.
- Because the critical/required reachability gaps require changes outside the declared scope (controller, QuarantineService API, OpenAPI, config/wiring, HTTP integration tests), they cannot be fixed in this task without violating scope/AGENTS rules. This is recorded as a scope blocker.

## Lessons for workers
- When adding Javadoc `{@link}` in Java, always use fully qualified class names (and `java.util.Optional#empty()` style for JDK members); `scripts/tests/test_java_conventions.py` fails otherwise.
- For the documents scanning flow, keep the scan verdict provenance (engine, version, checksum, scannedAt) in the audit detail and reject any mismatch between scanned bytes and artifact checksum before recording.

## Why this is not finished
- QA verdict is NO-GO (scope-blocked). In-scope scanning port/adapters/job/tests are present and passing; in-scope cross-tenant negative added in repair pass. However end-to-end acceptance is not met within the declared scope: `QuarantineScanJob` has no production caller/scheduler/wiring and `DocumentArtifactController` `/scan` still accepts caller-supplied verdicts, so no production path examines uploaded bytes yet. Fixing this requires out-of-scope changes (controller/API/OpenAPI/config/wiring and HTTP integration test). The missing `aurevia-qa-reviewer` verdict line requested by the gate has been added; the underlying NO-GO cannot be resolved without expanding scope.
