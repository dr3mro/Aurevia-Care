# START-127 · API: edge-case tests for `ResultRoutingService`

PR #1919, tested branch tip 4f736243a993536fcf60223dc7cbc0742fc0b479.

Task: START-127

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

<!-- PROJECT_V1_SPEC.md section 11: every implementation pull request records the items below. Use synthetic data only. -->

## Summary
Add `ResultRoutingServiceEdgeCasesTest` (test-only) covering missing boundary/authorization/replay/date edge cases for `ResultRoutingService` (XCH-01, ARC-02). No production code changed.

## Affected requirements
<!-- IDs such as IAM-01, ARC-02, MSG-03 -->
- XCH-01
- ARC-02

## Risk class
<!-- Routine, cross-boundary or safety-critical (docs/WORKFLOW.md) -->
Routine (test-only hardening of existing result-routing service behavior).

## Review owner
senior-backend / test-engineer (per brief)

## Data changes
<!-- Migrations, backfills, lock and volume impact, rollback or forward-fix -->
none

## Authorization boundaries and audit events
<!-- Tenant, role and patient-link scope. Audit events added or changed. -->
none (tests assert existing boundaries only). Covered: inactive membership / wrong-role denial (403) for register/import/read/ack/list paths; tenant-concealed missing identifiers return 404 NOT_FOUND (no cross-tenant leak) for getReport/acknowledge. Import missing-order behavior remains existing reconciliation diversion (not asserted as 404).

## Migration and rollout considerations
none

## Test evidence
<!-- Commands run and results. Entry point to test trace. Link the SHA's CI run. -->
Tested revision: d83e641c12edf3f22d156a3255e7ce42722468e0

Entry point to test trace (test-only change, no production code): `ResultRoutingService` (exchange result routing) <- `ResultRoutingServiceEdgeCasesTest` (Mockito/TransactionTemplate, real `ResultActionPolicy`) exercises validation, authorization, replay/conflict and date parsing boundaries.

Commands:
```sh
mvn -f apps/api/pom.xml -Dtest='ResultRoutingServiceEdgeCasesTest,ResultRoutingServiceTest' test
```
Final lines:
```
[INFO] Tests run: 51, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

```sh
mvn -f apps/api/pom.xml -Dtest='com.aurevia.exchange.result.*Test,com.aurevia.it.exchangeresult.ResultRoutingServiceTest' test
```
Final lines:
```
[INFO] Tests run: 91, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

```sh
mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false test-compile spotbugs:check
```
Final lines:
```
[INFO] BugInstance size is 0
[INFO] Error size is 0
[INFO] No errors/warnings found
[INFO] BUILD SUCCESS
```

## Coverage
<!-- Coverage command and result per touched area; each new branch and the test that takes it (AGENTS.md, Coverage rules). -->
Test-only change (new test class only; no production lines/branches changed). No JaCoCo delta in production code. New test cases and the service behavior they exercise:

- `registerOrderAcceptsMaxLengthAndUnicodeText` - 128-char max-length accepted + Arabic/RTL-mark/emoji preserved (code() trim/length pass path).
- `registerOrderRejectsNullAndNonUuidPatientId` - null UUID field required / non-UUID rejected (uuid()/code() INVALID_INPUT branches).
- `importRejectsNullBlankNonUuidAndTooLongTextFields` - null/blank/too-long/non-UUID import boundary validation (INVALID_INPUT).
- `importAcceptsMidnightAndDstUtcInstants` - midnight UTC and DST spring/fall UTC instants accepted (instant() parse path).
- `importAcceptsOffsetTimestampAndNormalizesToUtcInstant` - offset timestamp accepted/normalized to UTC instant (Instant.parse actual behavior; no facility TZ field).
- `getReportDeniesInactiveOrWrongRoleAndConcealsOtherTenant` - inactive membership denied (403), wrong role denied (403), other-tenant/missing repo-empty concealed as 404 NOT_FOUND.
- `acknowledgeDeniesInactiveOrWrongRoleAndRejectsBadVersion` - inactive membership denied (403), wrong role denied (403), negative version rejected (422 INVALID_IF_MATCH), stale version conflict (412 STALE_VERSION).
- `acknowledgeConcealsOtherTenantReviewTask` - missing/other-tenant review task concealed as 404 NOT_FOUND.
- `listReconciliationDeniesInactiveMembership` - inactive membership denied (403).
- `sameRequestSentTwiceReturnsStoredRevisionWithoutDuplicateInsert` - natural-key replay returns stored revision, no duplicate insert/review (replay path).
- `concurrentSameTimeInsertConflictReturnsWinnerRevision` - insert conflict + winner same payload => replay outcome.
- `concurrentSameTimeInsertConflictRejectsDifferentPayload` - insert conflict + winner different payload => 409 PAYLOAD_CONFLICT.

## Clinical and architecture review
<!-- Required for signed data, cross-organization sharing, patient association, prescribing or critical results. -->
none

## Review verdicts
- plan-reviewer: GO (after fixes: offset timestamp behavior verified with green test, idempotency-key mapped to natural-key/replay with overlap noted, package+SpotBugs commands run, tenant concealment asserted as 404 for get/ack only, notes updated).
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Story step 6 asked to paste results into `docs/pr/notes/<task-id>.md`, but task scope allows only the new test file; per AGENTS I did not write outside scope. Evidence is recorded in this assigned notes file.
- "Different facility time zones" case: `ResultRoutingService` has no facility time-zone field and parses timestamps with `java.time.Instant.parse(...)` then truncates to micros. Current behavior accepts ISO-8601 instants including offset forms and normalizes them to UTC (e.g. `2026-03-29T03:00:00+03:00` -> `2026-03-29T00:00:00Z`). Test asserts this real behavior; no production change.
- "Same idempotency key sent twice / at the same time": service has no idempotency-key parameter. Equivalent protection is the natural key (order/source/accession/version) plus payload fingerprint replay and the insert-conflict race path. Existing `ResultRoutingServiceTest` already covers replay, concurrent insert conflict, replay after correction, and duplicate registration. The new tests add explicit named edge cases in the scoped package but overlap with existing IT coverage; no missing production behavior was found.
- No production code, existing test, contract, or migration changes.

## Lessons for workers
- For Java `Instant.parse`, offset timestamps like `+03:00` are accepted (normalized to UTC) on modern JDKs; don't assume rejection without checking actual runtime behavior.

## Why this is not finished
none
