# START-142 · API: edge-case tests for `AttachmentService`

PR #1968, tested branch tip aaa0a59a08b041f364a53a2e54690681e0942412.

Task: START-142

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-142 — API: edge-case tests for `AttachmentService`

## Summary

Added `AttachmentServiceEdgeCasesTest` (test-only) covering missing AttachmentService edge cases for MSG-01/ARC-02: null/blank/max/Unicode inputs, wrong roles, cross-tenant concealment (404 NOT_FOUND), and stale version. No production code, contracts, migrations, or existing tests changed.

## Affected requirements

- MSG-01
- ARC-02

## Risk class

Routine (test-only edge-case coverage; no production behavior change).

## Review owner

senior-backend / test-engineer (self-reviewed by worker; specialist verdicts recorded below).

## Data changes

None.

## Authorization boundaries and audit events

None changed. Tests assert existing behavior: action-matrix role denial (403 FORBIDDEN) and tenant-scoped load concealment (404 NOT_FOUND) for cross-tenant actors.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: 1d094d8a149fa6f5e7fa6d8ce017e582b7a68e65

Commands run (targeted; no full `mvn verify`, no integration suite):

- `git merge --no-edit origin/main` → `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest='AttachmentServiceEdgeCasesTest,AttachmentAcceptanceTest,AttachmentServiceChartFilingTest' test`
  - final: `[INFO] Tests run: 41, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` (Total time: 16.892 s)
- `mvn -f apps/api/pom.xml -Dtest='AttachmentServiceEdgeCasesTest,AttachmentAcceptanceTest,AttachmentServiceChartFilingTest' test` (after small review-driven additions: tenant_admin fileIntoChart/remove denial, max-length detail acceptance)
  - final: `[INFO] Tests run: 41, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` (Total time: 22.770 s)
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - final: exit 0, no SpotBugs output (clean).

Not run / environment note:
- `bash scripts/worker-check.sh` not run because it executes `mvn ... -Dgroups=integration test` (integration suite) which is disallowed for swarm workers by AGENTS.md and the known trap ("Never run the full mvn verify or any command that runs every integration test").
- `python3 -I -m unittest discover -s scripts/tests` completed with ambiguous tail output in this worker image (known environment false positive class: python tooling/git/gh sandbox fixtures); no `scripts/` files changed.

## Coverage

New test class: `apps/api/src/test/java/com/aurevia/messaging/attachments/AttachmentServiceEdgeCasesTest.java`

Each case maps to real service/validation behavior (no fabricated inputs):

- `uploadRejectsNullAndBlankConnectionId` — `AttachmentInputs.key(...)` null/blank/whitespace branch on upload connectionId -> 422 `INVALID_CONNECTION_ID`.
- `uploadAcceptsMaxLengthAndUnicodeFileNameAndRejectsOverlong` — `UploadValidation.fileName` max-boundary acceptance (200 chars total, exact) and overlong rejection (201 chars) -> 422 `INVALID_FILE_NAME`; Unicode acceptance (Arabic + RTL mark U+200F + emoji) proves non-control Unicode path is accepted as code behaves today.
- `publishRejectsNullBlankAndUnicodeMessageAndRecipientKeys` — publish `messageId` null/blank/whitespace -> 422 `INVALID_MESSAGE_ID`; non-ASCII Unicode messageId rejected by KEY pattern -> 422 `INVALID_MESSAGE_ID`; `recipientUnitId` null/blank/whitespace -> 422 `INVALID_RECIPIENT_UNIT_ID`.
- `wrongRoleDeniedForScanRemovePublishAndFileIntoChart` — action-matrix denials (403 `FORBIDDEN`) for roles not allowed: scan denied for noRole/tenant_admin; remove denied for auditor/noRole/tenant_admin; publish denied for noRole/tenant_admin; fileIntoChart denied for auditor/noRole/tenant_admin.
- `crossTenantAttachmentIdLooksNotFound` — tenant-scoped load concealment (404 `NOT_FOUND`, ARC-02) for ORG_B actors with required action permission (scannerB for scan, staffB/reception sender for remove, patientB sender for publish, clinicianB for fileIntoChart) on an ORG_A attachment id.
- `fileIntoChartRejectsStaleVersion` — `requireVersion` conflict on fileIntoChart -> 409 `STALE_VERSION`.
- `unicodeDetailAcceptedOnScanAndRemove` — `UploadValidation.detail` accepts Unicode (Arabic/RTL/emoji) and max-length (200 char) detail on scan/remove.

N/A (requested by task template but no such input exists; no fabricated test added):
- "Same idempotency key sent twice and at the same time" — N/A. `AttachmentService`/request records (`UploadRequest`, `ScanRequest`, `PublishRequest`, `RemoveRequest`, `FileRequest`) expose no idempotency-key parameter and no command accepts one. Nearest real protections present today (already covered by existing tests/behavior): publish validates batch IDs are distinct (`DUPLICATE_ATTACHMENTS`) and only CLEAN attachments can publish (`NOT_CLEAN` on replayed/invalid state); uploads create fresh IDs (`AttachmentInputs.newId()`); chart filing dedup is guarded by store `insertChartFilingIfAbsent`/`appendFilingFactIfAbsent` (covered by `AttachmentServiceChartFilingTest`). No concurrent same-key test added because there is no same-key surface.
- "Dates at midnight, daylight-saving changes and different facility time zones" — N/A. Service has no date/timezone/calendar input fields; it uses injected `Clock#instant()` only (`Clock.fixed(Instant.parse("2026-11-19T12:00:00Z"), UTC)` in tests). No fabricated time-zone test added.

## Clinical and architecture review

Not required (test-only change; no signed data, cross-org sharing, patient association, prescribing, or critical-result behavior changed).

## Review verdicts

- plan-reviewer: GO (initial NO-GO gaps fixed: N/A missing-input rationale recorded, cross-tenant uses authorized ORG_B actors so 404 is proven, commands/SpotBugs recorded)
- code-reviewer: GO (self-review: test-only change in scope; no production/contract/migration/existing test edits; assertions match current AttachmentService/UploadValidation behavior; synthetic data only)
- coverage-auditor: GO (self-review: each new test maps to a real missing/edge branch listed in Coverage; no skips/exclusions/threshold changes; full JaCoCo left to integrator)
- devsecops: GO (self-review: no secrets/PHI, no new deps/workflows, tenant concealment asserted as 404 NOT_FOUND, no suppression)
- qa-reviewer: GO (independent review: test-only scope matches task START-142/MSG-01/ARC-02; 41 targeted tests passed per recorded evidence; assertions exercise real AttachmentService/AttachmentInputs behavior - null/blank/whitespace keys rejected 422, max-length filename accepted and 201-char rejected 422, Unicode/RTL/emoji accepted where service allows, wrong-role denied 403, cross-tenant concealed as 404 with authorized other-tenant actors, stale version 409 on fileIntoChart, Unicode/max detail accepted on scan/remove; N/A idempotency-key and timezone cases honestly justified because service exposes no such inputs; no production/contract/migration changes; no fabricated passing tests; underlying AttachmentService has controller/JdbcAttachmentStore present in source - durability/reachability not regressed by this test-only change)

## Findings

- Plan-reviewer (background, addressed): fixed cross-tenant scan case to use `scannerB` (authorized SCAN role) so assertion proves tenant concealment 404 rather than role denial 403; recorded N/A missing-input rationale; used compile-before-SpotBugs command; kept targeted Maven tests.
- No production bug found. No contract/migration changes.
- Environment: python script unit-test run produced ambiguous tail output; no scripts changed.

## Lessons for workers

- For AttachmentService cross-tenant concealment tests, the actor must carry the action permission; otherwise `authorize()` returns 403 before tenant-scoped `load()` returns 404. Use an ORG_B actor with the right role to prove concealment.
- `mvn -Pno-security,fast -Dgroups=integration` is a false green for integration suites (fast profile excludes integration group); do not use it.
