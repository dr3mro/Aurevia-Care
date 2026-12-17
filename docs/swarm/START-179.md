# START-179 · API: edge-case tests for `LabAccessionController`

PR #2012, tested branch tip 8be5a3d4b09bee36c33300f389f7e1d58d3a586c.

Task: START-179

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Task: START-179 — API: edge-case tests for `LabAccessionController` (LAB-01, ARC-02).

Added one new test class only: `apps/api/src/test/java/com/aurevia/lab/accession/LabAccessionControllerEdgeCasesTest.java`.
No production code, no existing tests, no contracts, no migrations, no generated clients changed.

Acceptance mapping:
- Read `LabAccessionController` and accession classes/tests; identified missing controller-level edge cases (existing controller tests only covered GET list). Covered missing cases at HTTP adapter with mocked `LabAccessionService`.
- Empty/null/max-length input: blank accessionNo and null patientId on POST accession map service 422 validation (`INVALID_ACCESSION`/`INVALID_PATIENT`); max-length Arabic collector (200 chars) passes through collect and is forwarded to service.
- Arabic / RTL mark / emoji: Arabic reason/notification on reject passes through (200); RTL mark and emoji in collector map to 422 `INVALID_COLLECTOR`; emoji in reject reason maps to 422 `INVALID_REASON` (service validation mapping; controller does not validate these fields itself).
- Wrong role: service policy denial maps to 403 `FORBIDDEN` for accession and collect (ARC-02 action policy surface).
- Cross-tenant identifier looks not found: GET by id maps concealed service 404 `NOT_FOUND` to 404 (HTTP mapping only; this test does not prove PostgreSQL FORCE RLS).
- Stale version: collect/reject stale version maps to 412 `STALE_VERSION`.
- Same idempotency key twice / at same time: N/A — no idempotency-key input exists on `LabAccessionController`/`LabAccessionService`. Real protection mapped: repeated duplicate accession (same issuer+accession number) returns 409 `CONFLICT` on both attempts (natural-key conflict; concurrent race yields same 409 outcome via service duplicate handling). No `Idempotency-Key` header test added.
- Dates midnight / DST / different facility time zones: no facility-timezone field exists. Midnight UTC (`2026-11-20T00:00:00Z`) passes through collect; DST offset instant (`2026-03-29T01:30:00+02:00`) passes through receive and response shows canonicalized instant. Offset normalization is `Instant.parse` behavior, not facility TZ conversion.

## Test evidence

Tested revision: c512edd69d4b9b0251c3078883d1b80cd21c16e4

Commands run (from repo root):

1. `mvn -B -f apps/api/pom.xml -Dtest=LabAccessionControllerEdgeCasesTest test`
Final lines:
```
[INFO] Tests run: 15, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 2.406 s -- in com.aurevia.lab.accession.LabAccessionControllerEdgeCasesTest
[INFO] Tests run: 15, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  21.788 s
```

2. `mvn -B -f apps/api/pom.xml -Dtest='AccessionListControllerTest,AccessionListServiceTest,IssuerCodeBoundaryTest,LabAccessionServiceEdgeCasesTest,LabAccessionControllerEdgeCasesTest' test`
Final lines:
```
[INFO] Tests run: 15, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.303 s -- in com.aurevia.lab.accession.LabAccessionControllerEdgeCasesTest
[INFO] Running com.aurevia.lab.accession.AccessionListServiceTest
[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.030 s -- in com.aurevia.lab.accession.AccessionListServiceTest
[INFO] Tests run: 72, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  22.093 s
```

3. `mvn -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
Final lines:
```
[INFO] BugInstance size is 0
[INFO] Error size is 0
[INFO] No errors/warnings found
[INFO] BUILD SUCCESS
[INFO] Total time:  27.393 s
```

## Coverage

No production code changed (test-only change). New test class: `LabAccessionControllerEdgeCasesTest` (15 tests), all passing.
Branch/case mapping (each requested edge case -> test):
- blank accessionNo -> 422 mapping: `accessionWithBlankAccessionNoMapsServiceValidationTo422`
- null patientId -> 422 mapping: `accessionWithNullPatientIdMapsServiceValidationTo422`
- max-length Arabic collector passthrough (200 chars): `collectWithMaxLengthArabicCollectorPassesThroughAndReturns200`
- Arabic text passthrough (reject reason/notification): `rejectWithArabicReasonAndNotificationPassesThrough`
- RTL mark in collector -> 422: `collectWithRtlMarkInCollectorMapsServiceValidationTo422`
- emoji in collector -> 422: `collectWithEmojiInCollectorMapsServiceValidationTo422`
- emoji in reject reason -> 422: `rejectWithEmojiReasonMapsServiceValidationTo422`
- wrong role (accession) -> 403: `accessionDeniedByPolicyMapsTo403Forbidden`
- wrong role (collect) -> 403: `collectDeniedByPolicyMapsTo403Forbidden`
- cross-tenant id concealed as not found -> 404 (HTTP mapping only): `getForCrossTenantIdentifierMapsConcealedNotFoundTo404`
- stale version (reject) -> 412: `rejectWithStaleVersionMapsTo412`
- stale version (collect) -> 412: `collectWithStaleVersionMapsTo412`
- duplicate accession twice / concurrent race same outcome -> 409 (no idempotency key exists; N/A mapped to natural-key conflict): `duplicateAccessionSubmissionMapsTo409OnBothAttempts`
- midnight UTC instant passthrough: `collectAcceptsMidnightUtcInstantAndPassesThrough`
- DST offset instant passthrough/canonicalized response: `receiveAcceptsDstOffsetInstantAndPassesThrough`

## Review verdicts

- plan-reviewer: GO (optional: noted sequential-vs-concurrent duplicate mapping; notes now cite service race test; unused local removed)
- code-reviewer: GO (optional: removed unused `accessioned()` helper and unused `rtlCollector` local)
- coverage-auditor: GO (optional: added real-Postgres isolation citation for lab accession list integration test; tightened duplicate-race comment to name service-level race test)
- devsecops: GO (optional: 403/409 cases are HTTP mapping only, not live policy/DB enforcement; already stated in test/comments)
- qa-reviewer: GO (test-only; 15 MockMvc cases map requested edge cases: blank/null/422, max-length Arabic passthrough, Arabic/RTL/emoji, wrong-role 403, cross-tenant GET concealed as 404 mapping only with real-Postgres list isolation cited, stale version 412, duplicate natural-key 409 twice with service-race citation, midnight UTC and DST-offset instant passthrough; no idempotency-key or facility-timezone input exists so N/A mapped to real protection. No production code changed. Evidence: 15/15 and 72/72 tests pass, SpotBugs clean.)

## Findings

- `LabAccessionController` has no controller-level validation; it forwards to `LabAccessionService`. The 422/404/409/412/403 cases are therefore service-originated `ApiException` mappings at the HTTP adapter layer, which these tests pin.
- No idempotency-key input exists on accession commands/controller (ARC-03 command records have no idempotency field; no header read). Real duplicate protection is issuer-scoped accession number uniqueness (409 CONFLICT) and DB unique constraint race handled by service. Concurrent duplicate race evidence exists at service level: `LabAccessionServiceEdgeCasesTest.concurrentDuplicateInsertRaceIsConflictAndAudited`; this controller test proves repeated HTTP 409 mapping only.
- No facility-timezone field exists; timestamps are `Instant.parse` ISO-8601 instants. Offset inputs are accepted by parse semantics; controller passes strings through unchanged.
- Cross-tenant concealment is asserted only as HTTP mapping (service throws 404). PostgreSQL FORCE RLS is not proven by this MockMvc test. Real-PostgreSQL isolation for lab accessions is covered by `com.aurevia.it.lab.AccessionListIntegrationTest` (cross-tenant list rows not visible); GET-path concealment is not asserted by a real-Postgres HTTP test in this change.
- Optional review cleanups applied: removed unused `accessioned()` helper and unused `rtlCollector` local; tightened duplicate/cross-tenant comments with citations. Tests reran after cleanup: `LabAccessionControllerEdgeCasesTest` 15/15 PASS, BUILD SUCCESS.

## Lessons
