# START-175 · API: edge-case tests for `MessagingGovernanceController`

PR #2007, tested branch tip d2e022f5673bc71ae705ddaecaee3cc720b63615.

Task: START-175

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `MessagingGovernanceControllerEdgeCasesTest` (MSG-01, ARC-02) to pin HTTP-level edge-case behavior of `MessagingGovernanceController` through the real MVC pipeline (standalone MockMvc + `TenantContextInterceptor` + `ApiErrorHandler` + `InMemoryMessagingGovernanceStore`). No production code, no existing test, no contract, and no migration changed.

## Affected requirements
- MSG-01
- ARC-02

## Risk class
Routine (test-only, no production/contract/migration change).

## Review owner
orca (worker)

## Data changes
None.

## Authorization boundaries and audit events
No changes. Tests assert existing behavior: wrong role => 403 `FORBIDDEN`; cross-tenant identifiers => 404 `NOT_FOUND` (concealment, ARC-02). No audit/event schema changes.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 0c1e839c2afd21e41c98d651ce2ce2aefb8359e1

Commands run (from repo root):
- `mvn -f apps/api/pom.xml -q -B -Dtest='MessagingGovernanceControllerEdgeCasesTest' test > /tmp/opencode/mvn-edge.txt 2>&1; echo EXIT:$?; tail -15 /tmp/opencode/mvn-edge.txt`
  - Final lines:
    - `14:56:44.813 [main] INFO org.springframework.mock.web.MockServletContext -- Initializing Spring TestDispatcherServlet ''`
    - `14:56:44.814 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Initializing Servlet ''`
    - `14:56:44.815 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Completed initialization in 0 ms`
    - `EXIT:0`
  - Surefire report (`TEST-com.aurevia.messaging.governance.MessagingGovernanceControllerEdgeCasesTest.xml`): `tests="11" errors="0" skipped="0" failures="0"`.

- `mvn -f apps/api/pom.xml -q -B -Dtest='com.aurevia.messaging.governance.*Test' test > /tmp/opencode/mvn-pkg.txt 2>&1; echo EXIT:$?; tail -10 /tmp/opencode/mvn-pkg.txt`
  - Final lines:
    - `14:57:32.557 [main] INFO org.springframework.mock.web.MockServletContext -- Initializing Spring TestDispatcherServlet ''`
    - `14:57:32.557 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Initializing Servlet ''`
    - `14:57:32.558 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Completed initialization in 0 ms`
    - `EXIT:0`
  - Surefire totals (package):
    - `com.aurevia.messaging.governance.JdbcMessagingGovernanceDeletionEvidenceTest tests=3 failures=0 errors=0 skipped=0`
    - `com.aurevia.messaging.governance.MessagingAuditDomainTest tests=14 failures=0 errors=0 skipped=0`
    - `com.aurevia.messaging.governance.MessagingGovernanceControllerEdgeCasesTest tests=11 failures=0 errors=0 skipped=0`
    - `com.aurevia.messaging.governance.MessagingGovernanceControllerHttpTest tests=7 failures=0 errors=0 skipped=0`
    - `com.aurevia.messaging.governance.MessagingGovernanceServiceEdgeCasesTest tests=7 failures=0 errors=0 skipped=0`
    - `com.aurevia.messaging.governance.MessagingGovernanceServiceTest tests=31 failures=0 errors=0 skipped=0`

- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check > /tmp/opencode/spotbugs.txt 2>&1; echo EXIT:$?; tail -10 /tmp/opencode/spotbugs.txt`
  - Final lines:
    - `EXIT:0`
  - SpotBugs report: `apps/api/target/spotbugsXml.xml` present, `BugInstance` count 0.

- Post-fix rerun (after removing unused imports and adding RLS-caveat Javadoc per devsecops Required finding): `mvn -f apps/api/pom.xml -q -B -Dtest='MessagingGovernanceControllerEdgeCasesTest' test > /tmp/opencode/mvn-edge2.txt 2>&1; echo EXIT:$?; tail -5 /tmp/opencode/mvn-edge2.txt`
  - Final lines:
    - `15:01:20.226 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Initializing Servlet ''`
    - `15:01:20.227 [main] INFO org.springframework.test.web.servlet.TestDispatcherServlet -- Completed initialization in 0 ms`
    - `EXIT:0`

## Coverage
No production code changed (test-only). New test class: `apps/api/src/test/java/com/aurevia/messaging/governance/MessagingGovernanceControllerEdgeCasesTest.java` (11 tests). Branch/case mapping (each case asserts status + error code/body):
- null/blank/empty reason, null/malformed resourceId on POST /legal-holds -> 422 `INVALID_REASON` / `INVALID_RESOURCEID` (`placeHoldRejectsNullOrBlankReasonAndInvalidResourceId`).
- blank/empty release reason param on POST /legal-holds/{id}/release -> 422 `INVALID_REASON` (`releaseHoldRejectsBlankReason`).
- null/blank scope on POST /exports -> 422 `INVALID_SCOPE` (`createExportRejectsNullOrBlankScope`).
- null/blank purpose on POST /copy-requests -> 422 `INVALID_PURPOSE` (`requestCopyRejectsNullOrBlankPurpose`).
- unknown action and governance-command action on POST /actions -> 422 `INVALID_ACTION` (`recordActionRejectsUnknownAndGovernanceCommandActions`).
- max-length reason 256 accepted / 257 rejected on place hold and release; max-length purpose 128 accepted / 129 rejected on copy request (`maxLengthReasonAcceptedAndOverLimitRejectedOverHttp`, `maxLengthPurposeAcceptedAndOverLimitRejectedOverHttp`).
- Arabic/RTL/emoji in reason and purpose accepted/preserved over HTTP (`unicodeArabicRtlAndEmojiAreAcceptedInTextFieldsOverHttp`).
- wrong role denied (clinician place hold/audit/copy, patient export/retention) -> 403 `FORBIDDEN` (`wrongRoleIsDeniedOverHttp`).
- cross-tenant resource/hold/export-source/retention identifier concealed as 404 `NOT_FOUND` for OTHER_ORG admin (`crossTenantIdentifiersAreConcealedAsNotFoundOverHttp`). Mock-backed lookup proves only controller/service concealment decision; real-PostgreSQL FORCE RLS isolation for messaging governance is proven by `com.aurevia.messaging.governance.it.JdbcMessagingGovernanceStoreIntegrationTest` (cross-tenant WITH CHECK/RLS rejection assertions).
- duplicate active hold on same resource -> 409 `HOLD_EXISTS` (`duplicateActiveHoldIsRejectedAsConflictOverHttp`), nearest real protection (no idempotency key input exists).

Coverage command result: not applicable for production code (no production lines/branches changed). Targeted package tests 73/0/0.

## Clinical and architecture review
Not required (test-only edge-case coverage; no clinical workflow/data contract change).

## Findings
- Mapped requested cases to real controller/service behavior. Covered over HTTP: null/blank/empty/malformed inputs, max-length accepted/rejected, Arabic/RTL/emoji pass-through, wrong role (403), cross-tenant identifier concealment (404 NOT_FOUND per ARC-02), and duplicate active hold conflict (409).
- Not applicable (no such input/behavior in this controller/service; no fabricated tests): stale version (no version/If-Match precondition), same idempotency key sent twice/at same time (no Idempotency-Key field or idempotent command; nearest real protection is duplicate active hold -> 409 `HOLD_EXISTS`), dates at midnight/DST/different facility time zones (no date-time request field; service uses injected `Clock`; DST/midnight retention is already covered at service level in `MessagingGovernanceServiceEdgeCasesTest`).

## Lessons for workers
- For `MessagingGovernanceController` edge cases, seed resources/connections in the in-memory store and use `MockMvcBuilders.standaloneSetup` with `TenantContextInterceptor` + `ApiErrorHandler` to exercise real MVC binding/validation; assert 404 `NOT_FOUND` (not 403) for cross-tenant IDs.

## Review verdicts
- plan-reviewer: GO (scope limited to new test file; N/A cases named: no version/If-Match, no idempotency key, no facility time-zone/date input; no prod/contract/migration changes; real behavior only)
- code-reviewer: GO (test-only diff; deterministic fixed clock; assertions on status+code+body; cross-tenant asserted as 404 NOT_FOUND; wrong role 403 FORBIDDEN; no fabricated behavior)
- coverage-auditor: GO (no production branches changed; 11 tests all assert outcomes; no skips/exclusions/threshold changes; coverage mapping recorded)
- devsecops: GO (after fix: added RLS cave
