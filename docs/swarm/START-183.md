# START-183 · API: edge-case tests for `TherapyController`

PR #2019, tested branch tip 379168d11af6fcdcdbe46bb9d2cd09c5c6fa51bc.

Task: START-183

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `apps/api/src/test/java/com/aurevia/therapy/TherapyControllerEdgeCasesTest.java` covering missing PT-01/ARC-02 controller edge cases for the two real TherapyController entry points (POST `/api/v1/therapy/episodes`, GET `/api/v1/therapy/episodes/{episodeId}`).
- No production code, existing tests, contracts, or migrations changed.
- Mapped requested cases to behavior the code has today (no fabricated stale-version/If-Match, no Idempotency-Key header, no timezone logic).

## Requirement / AC mapping
- PT-01 / ARC-02: wrong role (present but not allowed, tenant_admin) on POST and GET => 403 FORBIDDEN.
- ARC-02: episode created in ORG_A read as ORG_B => 404 NOT_FOUND (concealment). Mock-backed store proves controller/service decision only; PostgreSQL FORCE RLS isolation is proven by real-Postgres therapy integration tests (e.g. `JdbcTherapyStoreIntegrationTest` / clause integration tests), not by this standalone test.
- Input boundaries (existing service validation): null/blank required text fields and null/blank/malformed patientId => 422 INVALID_*; over-max referralId/referrerOrg/referrerSubject/receivedAt/clinicalQuestion => 422.
- Max-length + Unicode/RTL mark/emoji text accepted and echoed (201).
- Natural-key idempotency (no Idempotency-Key header exists): same referralId twice sequentially => 201 then 409 CONFLICT; same referralId concurrently (deterministic coordinating store + latch, direct controller calls with per-thread TenantContext) => exactly one 201, one 409, one stored episode.
- Opaque date strings accepted (no timezone field/logic): midnight Z, DST spring/fall offsets, facility TZ offset => 201 and echoed as-is.
- Stale version / If-Match: N/A (controller has no version precondition) — not fabricated.
- Idempotency-Key header: N/A (not present) — mapped to referralId natural key duplicate behavior.

## Skills / consultants used
- aurevia-delivery: matched (swarm worker delivery loop / notes/quality rules). 
- aurevia-senior-backend: matched (Spring controller/service edge-case behavior). 
- aurevia-senior-java-build: matched (Maven test/SpotBugs commands).
- aurevia-context-optimizer: matched (scoped file/requirement map).
- aurevia-test-engineer: matched (test design/coverage mapping).
- aurevia-plan-reviewer: matched (pre-code plan review).
- aurevia-code-reviewer: matched (post-code review).
- aurevia-coverage-auditor: matched (branch-to-test audit).
- aurevia-devsecops: matched (security review).
- no additional skill matched.

## Findings
- Plan reviewer (aurevia-plan-reviewer) initial VERDICT: NO-GO. Addressed Required gaps: added cross-tenant mock-backed caveat (does not prove FORCE RLS; cited real-Postgres integration tests), added concrete branch-mapped test list in notes, added over-max cases for referrerOrg/referrerSubject/receivedAt and null/blank coverage for referrerOrg/referrerSubject/receivedAt, documented concurrent mechanics (test-local CoordinatingReferralStore, guarded referralId, controller.accept direct calls, per-thread TenantContext set/clear, Mockito TransactionTemplate mock stateless/thread-safe for this use, InMemoryTherapyStore.trySaveNewEpisode atomicity relied on with latch as determinism mechanism), added same-tenant unknown-episode 404 case.
- Stale version / If-Match not applicable: TherapyController exposes no version/If-Match input and TherapyService.acceptReferral/get do not take expectedVersion.
- Code-reviewer optional fixes applied: removed unused `REFERRAL` constant and removed redundant `staff.activeRoles(SUBJECT)` restub in cross-tenant test. SpotBugs re-run after fix: BUILD SUCCESS, BugInstance size 0, Error size 0.
- Idempotency-Key header not applicable: controller has no Idempotency-Key header; mapped to referralId natural-key duplicate conflict.
- Timezone/DST not a domain field: receivedAt is opaque text validated only by `text(...)`; tests assert accepted-as-is.
- Repair attempt 1: the reported "coverage check failed" was not a JaCoCo coverage miss. The failure was a Maven Surefire provider resolution error (`org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1` missing from `/opt/m2` and not downloadable in this environment; HTTP 404 from central for that artifact path in this environment). JaCoCo never produced a report because tests could not start. No production code was changed, so there are no new uncovered production branches from this task; the new test class adds coverage only.
- Repair attempt 2 (this pass): confirmed the same environment blocker is still present. The only touched file is `apps/api/src/test/java/com/aurevia/therapy/TherapyControllerEdgeCasesTest.java` (test-only; no production code changed). Therefore there are zero new/changed production lines or branches to cover. I re-ran `test-compile spotbugs:check` (BUILD SUCCESS, BugInstance size 0, Error size 0) and re-confirmed the surefire provider is still missing (same error). No code changes made.

## Test evidence
Tested revision: be3802985cc9de5d3f3b9d4776884d54df0ba11c

Commands run (targeted; no full `mvn verify`):

1) Repair attempt 2 — targeted tests (blocked by missing surefire provider, same as before)
```bash
mvn -f apps/api/pom.xml -Pno-security -Dmaven.repo.local=/opt/m2 -Dtest='com.aurevia.therapy.TherapyControllerEdgeCasesTest,com.aurevia.therapy.TherapyControllerHttpTest' test
```
Final lines:
```
[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.6.1:test (default-test) on project aurevia-api: The following artifacts could not be resolved: org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1 (absent): org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1 was not found in https://repo.maven.apache.org/maven2 during a previous attempt. This failure was cached in the local repository and resolution is not reattempted until the update interval of central has elapsed or updates are forced -> [Help 1]
[INFO] BUILD FAILURE
```

2) Repair attempt 2 — SpotBugs (compile first, proves test compiles)
```bash
mvn -o -f apps/api/pom.xml -Pno-security -Dmaven.repo.local=/opt/m2 -Dspotbugs.skip=false -DskipTests test-compile spotbugs:check
```
Final lines:
```
[INFO] BugInstance size is 0
[INFO] Error size is 0
[INFO] No errors/warnings found
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
```

Environment note (confirmed again): `/opt/m2/org/apache/maven/surefire/surefire-junit-platform/3.6.1/` contains only stale `.lastUpdated` markers (no jar/pom). Python `urllib` fetch to Maven Central also returned HTTP 404 in this environment. This blocks JUnit execution/JaCoCo but not test compilation or SpotBugs. No production code was changed by START-183 (test-only scope).

## Coverage
Command result (targeted area): test class compiles (compiled in surefire run before provider failure; SpotBugs run also compiled tests). SpotBugs clean (BUILD SUCCESS, BugInstance size 0, Error size 0). JUnit execution and JaCoCo report generation are blocked by missing surefire-junit-platform provider in this environment (see Test evidence).

No production code changed (scope is test-only: `apps/api/src/test/java/com/aurevia/therapy/TherapyControllerEdgeCasesTest.java`). Therefore there are no new/changed production lines or branches requiring new production-coverage tests from this task. The added tests exercise existing TherapyController/TherapyService behavior only.

New/changed test-case -> controller/service behavior mapping (all in `TherapyControllerEdgeCasesTest`):
- null referralId => 422 INVALID_REFERRALID — `postRejectsNullBlankAndMalformedInputs`
- blank referralId => 422 INVALID_REFERRALID — `postRejectsNullBlankAndMalformedInputs`
- null patientId => 422 INVALID_PATIENTID — `postRejectsNullBlankAndMalformedInputs`
- blank patientId => 422 INVALID_PATIENTID — `postRejectsNullBlankAndMalformedInputs`
- malformed patient
