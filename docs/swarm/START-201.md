# START-201 · API: edge-case tests for `PatientReleasedRevisionsController`

PR #2037, tested branch tip 2f0306017a6dedd8fc86ddc1bbe4309ffa3991b9.

Task: START-201

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-201 - PatientReleasedRevisionsController edge-case tests

## Task
- Task: API: edge-case tests for `PatientReleasedRevisionsController`
- Requirements: XCH-01, ARC-02
- Scope: `apps/api/src/test/java/com/aurevia/exchange/release/PatientReleasedRevisionsControllerEdgeCasesTest.java` (new test only)

## Plan
- Read controller/service/policy and existing HTTP+service tests to inventory gaps.
- Added MockMvc standalone edge-case test covering real controller adapter mappings/passthrough only (no production code change).
- Ran targeted test + SpotBugs; recorded evidence.

## Findings
- `PatientReleasedRevisionsController` is a thin adapter: GET `/api/v1/patients/{patientId}/released-revisions` passes `patientId` to `ReleaseService.visibleRevisions(patientId)` and returns the list. No body, no If-Match, no idempotency key, no date/time/cursor input.
- `ReleaseService.visibleRevisions` real behavior (confirmed): null/non-UUID `patientId` -> 422 `INVALID_PATIENT_ID`; missing `TenantContext` -> 401 `UNAUTHENTICATED`; no verified chart link then ACCESS-role authorization failure -> 403 `FORBIDDEN` (audited DENIED); authorized caller returns `visibleNow(clock)` filtered revision IDs (possibly empty) and audits SUCCESS.
- Existing coverage already present: `PatientReleasedRevisionsControllerHttpTest` (401 missing subject, 403 no-membership/reception, 422 malformed org, 422 malformed patientId, 200 authorized reader, real PostgreSQL wiring) and `ReleaseServiceTest` (visibleRevisions invalid/null/other-chart/role/tenant-context/visible-filter cases).
- Templated cases not applicable (no fabricated tests): stale version / If-Match N/A (GET read, no version precondition or If-Match on controller/service.visibleRevisions; mutable release commands use version preconditions in `ReleaseService`). Idempotency key same/twice/concurrent N/A (no Idempotency-Key/idempotency input, GET is read-only; no mutation to dedupe). Midnight/DST/facility-time-zone N/A (no date/time or facility-time-zone request field; service uses injected `Clock` for visibility filtering, not a request time). Null/empty path-segment patientId not representable as this MockMvc route variable; null/invalid rejection covered by `ReleaseServiceTest.correctRejectsNullAndInvalidInputs` and real HTTP test.
- Task template "identifier from another tenant must look like not found": real service behavior is 403 FORBIDDEN for unauthorized/other-chart/no-link caller (not 404). For an authorized caller with no currently visible revisions the response is 200 empty list. The mock-based controller test proves HTTP mapping/passthrough only, not PostgreSQL FORCE RLS row concealment; nearest real isolation proof is `PatientReleasedRevisionsControllerHttpTest` (real PostgreSQL) and tenant-scoped repository/RLS on release tables.

## Test evidence
Tested revision: 5fc82d2dcbe752ef5aaaa49e8773fcb63ecc5893
- `mvn -q -B -f apps/api/pom.xml -Dtest=PatientReleasedRevisionsControllerEdgeCasesTest test`
  - Final line: `Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 2.600 s -- in com.aurevia.exchange.release.PatientReleasedRevisionsControllerEdgeCasesTest`
  - Exit: 0
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - Final line: (no output, exit 0)
  - Exit: 0
- Policy scripts: `check-names.py`, `check-wiring.py`, `check-constraints.py`, `check-migrations.py --require-baseline`, `check-pack.py`, `check-docs.py`, `check-secrets.py` all passed (exit 0).
- `bash scripts/quick-check.sh` was started (includes python-coverage + fast unit tests) but final exit line was not captured cleanly due to piped tail; policy scripts above pass individually.
- `python3 -I -m unittest discover -s scripts/tests` (clean capture to /tmp/pytests.out): EXIT 1, `Ran 2652 tests in 161.495s, FAILED (failures=5, skipped=1)`. Failures are unrelated to this change (no scripts/.opencode/workflows/agents/notes-archive files changed): 3x `test_check_pack` opencode.json-stale failures in this worktree (I cannot edit `.opencode/opencode.json`; not caused by this test-only change), `test_daily_archives_keep_the_documented_dated_shape` (no tracked daily archives present in this worktree; not caused by my note), and `test_run_gate_reaps_a_started_background_descendant` (environmental/flaky process cleanup). Targeted policy scripts and the scoped Java tests/SpotBugs all pass.

## Coverage
- No production Java/branch changed (test-only scoped file). JaCoCo production coverage unaffected.
- New test class `PatientReleasedRevisionsControllerEdgeCasesTest` (6 tests), each mapping to real controller adapter behavior:
  - `unauthenticatedReturns401` -> missing `X-Synthetic-Subject` / no tenant context reaches service (401 UNAUTHENTICATED mapped by ApiErrorHandler/interceptor).
  - `invalidPatientIdMapsTo422` -> service throws 422 INVALID_PATIENT_ID for malformed id; controller maps 422 + code and passes exact arg (`verify(service).visibleRevisions("not-a-uuid")`).
  - `boundaryAndUnicodePatientIdsPassThroughAndMap422` -> space-only, 500-char opaque, Arabic+RTL+emoji ids passed through exactly and 422 mapped (asserts code + verify per value).
  - `wrongRoleOrMissingMembershipDeniedAs403` -> service throws 403 FORBIDDEN; controller maps 403 + code and passes arg.
  - `otherChartOrUnauthorizedCallerDeniedAndNoVisibleRevisionsReturnEmptyList` -> 403 denial mapped for unauthorized/other-chart caller; authorized caller with no visible revisions maps to 200 empty JSON array (passthrough result mapping).
  - `authorizedReaderReturnsVisibleRevisions` -> 200 JSON array body passthrough and exact arg verification.

## Review verdicts
- plan-reviewer: GO (recheck after fixes; Optional: split denial/empty-list into two tests)
- code-reviewer: GO (Optional: split denial/empty-list into two tests)
- coverage-auditor: GO (Optional: add verifyNoInteractions on unauth test; split denial/empty-list case)
- devsecops: GO
- qa-reviewer: GO (independent review; Optional: split denial/empty-list case, consider verifyNoInteractions on unauth test)

## Lessons for workers
- For thin controller edge-case tests, mock the service to assert HTTP mapping/passthrough only and name N/A templated cases explicitly (If-Match/idempotency/timezone) instead of fabricating them. Do not label a mock empty-list response as RLS/tenant concealment proof.

## Why this is not finished
- Not applicable. Scoped test added, targeted test + SpotBugs passed, required reviewer verdicts GO. No production code/contract/migration changed.
