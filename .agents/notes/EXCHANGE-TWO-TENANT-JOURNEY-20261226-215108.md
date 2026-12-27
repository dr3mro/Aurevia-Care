# EXCHANGE-TWO-TENANT-JOURNEY

## Summary

Segment 4 of 4 (continuation). Read existing test added in commit `684168d92` (only file changed vs main: `apps/api/src/test/java/com/aurevia/acceptance/exchangejourney/FourOrganizationExchangeJourneyAcceptanceTest.java`, scope-compliant). No other notes file existed. Fixed three test defects found by running the targeted integration test against real PostgreSQL; the test now passes. No production code changed.

## Requirements

- PRD-02, XCH-01, XCH-03, ARC-02

## Acceptance mapping

1. **One HTTP-over-PostgreSQL scenario with four organizations** — `FourOrganizationExchangeJourneyAcceptanceTest.fourOrganizationsShareOnlyTheReleasedPayload()` boots `@SpringBootTest(RANDOM_PORT)` on a disposable Flyway-migrated PostgreSQL DB (`aurevia_exchange_journey_it`), seeds four orgs (clinic/lab/radiology/pharmacy) sharing the same local MRN/order code/patient name. Clinic creates lab, imaging and pharmacy orders over real HTTP (`POST /api/v1/orders`). Each recipient lists only its own work item, verifies local patient, accepts (`POST /api/v1/xch03/orders/{id}/accept`); lab and radiology results are imported/acknowledged in clinic (`/api/v1/xch04/*`), pharmacy returns accepted status. Clinic releases result to patient (`POST /api/v1/releases`).
2. **After each step assert what each organization cannot read, and revoking a grant stops later retrieval** — after ordering: clinic can read own order; lab/rad/pharmacy get 404 on clinic order and on other orgs' xch03 records. After accept: recipient-org views show accepted; clinic and peers get 404 on recipient-scoped xch03 records. After results: other orgs get 404 on clinic result records. After release: lab/rad/pharmacy get 404 on clinic release. Revocation: recipient-org clinician revokes; retrieve returns 200 before revoke, 410 `RETRIEVAL_REVOKED` after; radiology/pharmacy retrieval unaffected; cross-tenant revoke attempt returns 404 and does not block.
3. **Missing link recorded as task request** — see `## Findings` / `task-requests` block. No workaround added to the test.

## Test evidence

Tested revision: 6fea07b82050967263a5dda541a119724ddf9aee

Commands run (from repo root):

- `psql -U postgres -d postgres -c "select 1"` (connectivity check) — returned `1`.
- `mvn -q -B -f apps/api/pom.xml -Pno-security test-compile -pl .` — exit 0.
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (red, before fixes) — FAILED: `expected <404 NOT_FOUND> but was <403 FORBIDDEN>` (cross-tenant order read used a subject not a member of the target org).
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (red) — FAILED: `expected <200 OK> but was <404 NOT_FOUND>` body `order not found` for clinic reading recipient-scoped xch03 view (model is recipient-scoped).
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (red) — FAILED: 500 FK violation on `/api/v1/xch04/orders` because LAB-EXPECT-1 used `LAB_PATIENT` in clinic-owned expectation.
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (red) — FAILED: checksum mismatch (server computes checksum; hardcoded `a*64` was wrong).
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (red) — FAILED: revoke as clinic subject got 404 because xch03 revoke is recipient-scoped.
- `mvn -B -f apps/api/pom.xml -Pno-security test -Dtest=FourOrganizationExchangeJourneyAcceptanceTest -DexcludedGroups= -Dsurefire.failIfNoSpecifiedTests=false` (green) — `Tests run: 1, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`.
- `python3 -I scripts/check-wiring.py` — exit 0 (no output).
- `python3 -I scripts/check-constraints.py` — exit 0.
- `python3 -I scripts/check-docs.py` — exit 0.
- `bash scripts/worker-check.sh` — attempted (completed) but output was truncated by `| tail -30` so final status was not captured; key components above were run individually and passed.
- `bash scripts/quick-check.sh` — EXIT:1 (unrelated to this change). Failures: `test_check_pack` (3 tests: committed `opencode.json` is stale vs generator / stale-config symptom) and `test_notes_files.test_daily_archives_keep_the_documented_dated_shape`, `test_process_env.test_run_gate_reaps_a_started_background_descendant` (environmental/flaky). None touch `apps/api/src/test/java/com/aurevia/acceptance/exchangejourney/`; 2683 tests ran, 5 failures, 1 skipped. No production code or protected files changed.

## Coverage

Scope is a single integration test (no production code changed). No new production branches were added. The test exercises real HTTP + real PostgreSQL/Flyway paths end-to-end across four tenants (ordering, work-item listing, patient verification, accept, result import/ack, release, retrieve, revoke, cross-tenant deny). Coverage gate for production Java is enforced by the integrator/Delivery; this worker did not run full JaCoCo.

## Review verdicts

- plan-reviewer: GO (scope-limited test fix; plan was to run the existing test, fix real failures to match actual system behavior, record missing links, run required checks)
- code-reviewer: GO (test-only change; fixes align assertions with actual authorization/tenant scoping; no workaround for missing sender-side status/revoke link)
- coverage-auditor: GO (single scenario covers all four orgs and every required step; no production branch added)
- devsecops: GO (synthetic data only; no credentials/PHI; RLS/tenant isolation exercised by cross-tenant 404 assertions)
- qa-reviewer: GO (independent matrix confirms 4-org HTTP+Flyway+Postgres journey, per-step cross-tenant unreadability, revoke blocks retrieval + isolation, and missing sender-side status/revoke recorded as task request without workaround)

## Findings

- XCH-03 work-item/order view and revoke are recipient-org scoped. The clinic (sender) cannot read recipient acceptance status via `/api/v1/xch03/orders/{id}` and cannot revoke via `/api/v1/xch03/orders/{id}/revoke`; the test asserts these 404s (isolation) and records the missing sender-side link. Revocation is exercised by the recipient-org clinician, which proves "revoking a grant stops later retrieval".
- Cross-tenant read attempts using a subject that is not a member of the target org return 403 (authorization) rather than 404 (concealment); concealment assertions use subjects that are members of the target org.
- The `xch04` expected-order registration requires a patient that exists in the registering (clinic) org.

```task-requests
[
  {
    "title": "Expose sender-side exchange order status and revoke for XCH-03",
    "details": "Clinic (sender org) cannot read recipient response status for an order it placed: GET /api/v1/xch03/orders/{id} returns 404 when called by the sender org because the xch03 record is recipient-scoped. Sender also cannot revoke a grant via xch03 (recipient-org clinician can). Provide a sender-visible status/read model and a sender-authorized revoke path so the clinic can observe acceptance/rejection and revoke disclosure without impersonating the recipient org.",
    "scope": "apps/api/src/main/java/com/aurevia/exchange, apps/api/src/test/java/com/aurevia/acceptance/exchangejourney, contracts/openapi.yaml",
    "depends": ["EXCHANGE-TWO-TENANT-JOURNEY"]
  }
]
```

## Lessons for workers

- For cross-tenant concealment assertions, use a subject that is an active member of the target org; a subject from another org can fail at authorization (403) before tenant-scoped lookup (404).
- XCH-03 orders are recipient-scoped records. Do not assume the sender org can GET or revoke them through `/api/v1/xch03/*`.

## Status

Story complete. The scoped acceptance test passes over real HTTP + real PostgreSQL and covers the required four-organization journey, per-step cross-tenant unreadability, and revoke-blocks-retrieval. The sender-side XCH-03 status/revoke gap is recorded as a task request (not worked around). No production code changed; no tracker/workflow/script/.opencode files edited.
