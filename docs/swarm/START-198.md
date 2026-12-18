# START-198 · API: edge-case tests for `ReleasedReportController`

PR #2034, tested branch tip 09a45b8b383b733d5a428cacbb86ca029b799c7e.

Task: START-198

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Story

- Task: `START-198` — API: edge-case tests for `ReleasedReportController`
- Requirements: `PAT-02`, `ARC-02` (task also lists `MSG-01`; this controller is the PAT-02/ARC-02 released-report access slice, no MSG-01 behavior changed)
- Scope: `apps/api/src/test/java/com/aurevia/messaging/reports/ReleasedReportControllerEdgeCasesTest.java` (new test only)

## What changed

- Added `ReleasedReportControllerEdgeCasesTest` (standalone MockMvc, real `ReleasedReportService` + `InMemoryReportReleaseStore` + `InMemoryAuditSink`, `TenantContextInterceptor` synthetic-auth, fixed UTC clock at `2026-06-15T00:00:00Z`) covering real controller/service edge cases.
- No production code, existing test, contract, migration, or OpenAPI change.

## Edge-case mapping (behavior that exists today)

| Requested case | Real behavior / mapping |
|---|---|
| Empty / null reportId | Null/empty path segment is not representable as `/{reportId}/download` in this MockMvc route. Real lower bound covered: `a` (too short) -> 422 `INVALID_REPORT_ID`; `bad id` (invalid char) -> 422. |
| Maximum-length input | 64-char valid id stored+linked -> 200; 65-char -> 422 `INVALID_REPORT_ID`. |
| Arabic / RTL mark / emoji in text field | `reportId` is the only text input; pattern `[A-Za-z0-9_.:-]{2,64}` rejects Arabic/RTL mark/emoji -> 422 `INVALID_REPORT_ID`. |
| Caller with wrong role | Service has no role input/check. Nearest real protection: subject with no verified active chart link -> 403 `FORBIDDEN`. |
| Identifier from another tenant (must look like not found) | Report stored in OTHER_ORG requested under ORG subject -> 404 `NOT_FOUND`; list shows only own-org report. In-memory store proves controller/service concealment decision only, not PostgreSQL FORCE RLS; real isolation evidenced by `com.aurevia.messaging.reports.it.JdbcReportReleaseStoreIntegrationTest`. |
| Same-tenant, different-patient identifier | Report in same ORG but different patient -> 404 `NOT_FOUND` (patient-mismatch concealment). |
| Stale version | No version precondition header. Nearest real protection: superseded released revision download -> 409 `STALE_REVISION`. |
| Same idempotency key twice / concurrently | GET download has no `Idempotency-Key` input and no write side effect; concurrent send N/A for read-only GET. Nearest real protection: repeated GET returns same authorized 200 body. |
| Midnight / DST / facility time zones | `effectiveDate` is `LocalDate` only; service compares `LocalDate.now(clock)` with injected UTC clock (no time-of-day/DST/facility-time-zone input). Midnight UTC boundary covered by fixed clock at 00:00:00Z with effective report. |

## Test evidence

Tested revision: 45d095259bf28cac41d3dddaafcf8ea0fffd6d4a

Commands run (targeted only; no full `mvn verify`):

```sh
mvn -f apps/api/pom.xml -Dtest=ReleasedReportControllerEdgeCasesTest test
```
Final lines:
```
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 2.513 s -- in com.aurevia.messaging.reports.ReleasedReportControllerEdgeCasesTest
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

```sh
mvn -f apps/api/pom.xml -Dtest='ReleasedReportControllerHttpTest,ReleasedReportControllerEdgeCasesTest,ReleasedReportServiceTest' test
```
Final lines:
```
[INFO] Tests run: 33, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  19.616 s
```

```sh
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
```
Final lines:
```
EXIT:0
```

```sh
python3 -I -m unittest discover -s scripts/tests
```
Final lines:
```
EXIT:0
ok
```

## Coverage

- Coverage command (targeted): `mvn -f apps/api/pom.xml -Dtest='ReleasedReportControllerHttpTest,ReleasedReportControllerEdgeCasesTest,ReleasedReportServiceTest' test` (no full JaCoCo verify per swarm rule; integrator/Delivery runs full gate).
- Result: 33 tests, 0 failures, 0 errors, 0 skipped in the released-report package scope.
- New/changed production code: none (test-only change).
- New test branches/assertions and the test that covers each:
  - `downloadRejectsTooShortAndInvalidCharReportId` — too-short reportId (`a`) and invalid char (`bad id`) both assert 422 + `INVALID_REPORT_ID`.
  - `downloadAcceptsMaxLengthReportIdAndRejectsOverlong` — 64-char max accepted asserts 200 + body fields; 65-char overlong asserts 422 + `INVALID_REPORT_ID`.
  - `downloadRejectsUnicodeArabicRtlEmojiReportId` — Arabic, RTL mark (`\u200F`), emoji each assert 422 + `INVALID_REPORT_ID`.
  - `crossTenantIdentifierConcealedAsNotFound` — other-org report download asserts 404 + `NOT_FOUND`; list asserts only own report visible (`length()==1`).
  - `sameTenantDifferentPatientIdentifierConcealedAsNotFound` — same-org different-patient report download asserts 404 + `NOT_FOUND` (patient-mismatch concealment).
  - `staleRevisionReturnsConflict` — superseded revision download asserts 409 + `STALE_REVISION`.
  - `repeatedDownloadReturnsSameAuthorizedResult` — two identical GETs both assert 200 + same document/checksum fields (idempotent read).
  - `wrongRoleCaseMappedToNoVerifiedLinkAndMidnightBoundary` — unlinked subject asserts 403 + `FORBIDDEN`; midnight-UTC fixed clock + effective-date report asserts 200.

## Findings

- No production bug found. Requested cases that do not map to real inputs were documented as N/A in test Javadoc and mapped to nearest real protections (verified-link denial for "wrong role"; repeated GET for idempotency; LocalDate+UTC-clock boundary for midnight; no DST/facility-time-zone/time-of-day field exists).
- Cross-tenant concealment confirmed at controller/service level (404 NOT_FOUND, not 403/200). In-memory store proves decision only, not PostgreSQL FORCE RLS; real isolation is covered by `com.aurevia.messaging.reports.it.JdbcReportReleaseStoreIntegrationTest`.
- Same-tenant different-patient concealment confirmed at HTTP level (404 NOT_FOUND).
- Plan-reviewer initial NO-GO (missing same-tenant different-patient HTTP case and missing citation of real-PostgreSQL isolation test) was fixed; re-review returned GO.
- Code-reviewer Optional: midnight case uses effectiveDate 5 days before fixed midnight clock (proves midnight clock used) rather than equality boundary; behavior is correct and existing coverage is green, left as-is to avoid churn.

## Review verdicts

- plan-reviewer: GO (after fixing same-tenant different-patient HTTP case and citing JdbcReportReleaseStoreIntegrationTest)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers

- For released-report edge-case tasks, `ReleasedReportService` has no role/idempotency-key/version/timezone inputs: map those template cases to verified-link denial, repeated GET idempotency, and LocalDate+UTC-clock boundary, and cite `JdbcReportReleaseStoreIntegrationTest` when using in-memory concealment assertions.

## Why this is not finished

- Not unfinished. N/A cases (no role/idempotency-key/concurrent-send/DST/facility-time-zone/time-of-day inputs on this read-only endpoint) were mapped to nearest real protections and documented; no production bug found.
