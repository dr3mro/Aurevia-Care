# START-168 · API: edge-case tests for `AttachmentController`

PR #2000, tested branch tip 4f80a6450e3e69cadca05a814e31d79c3dcb5f88.

Task: START-168

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Add controller-level edge-case HTTP tests for `AttachmentController` (MSG-01, ARC-02). New test class only; no production code, contract, or migration changes.

## Affected requirements
- MSG-01
- ARC-02

## Risk class
Routine (test-only, no behavior/contract/data change).

## Review owner
- code-reviewer (pending)
- coverage-auditor (pending)
- devsecops (pending)

## Data changes
None.

## Authorization boundaries and audit events
None changed. Tests assert existing boundaries at HTTP adapter: wrong-role upload/scan/download -> 403 FORBIDDEN; cross-tenant connection/attachment identifiers concealed as 404 NOT_FOUND (ARC-02).

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 6db11fc011de59343ac5be3eb78677b535f7f04a

Commands (run from repo root):
- `mvn -q -B -f apps/api/pom.xml -Dtest=AttachmentControllerEdgeCasesTest test`
  - EXIT:0
  - Surefire: `TEST-com.aurevia.messaging.attachments.AttachmentControllerEdgeCasesTest.xml tests=13 failures=0 errors=0 skipped=0`
- `mvn -q -B -f apps/api/pom.xml -Dtest='AttachmentControllerEdgeCasesTest,AttachmentControllerHttpTest' test`
  - EXIT:0
  - Surefire: `AttachmentControllerEdgeCasesTest.xml tests=13 failures=0 errors=0 skipped=0`
  - Surefire: `AttachmentControllerHttpTest.xml tests=23 failures=0 errors=0 skipped=0`
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - EXIT:0
- Post-fix rerun (removed unused import flagged by reviewers): `mvn -q -B -f apps/api/pom.xml -Dtest=AttachmentControllerEdgeCasesTest test`
  - EXIT:0
  - Surefire: `AttachmentControllerEdgeCasesTest.xml tests=13 failures=0 errors=0 skipped=0`

## Coverage
No production code changed (test-only). No new/changed production branches. Coverage command for touched area (targeted tests) passed as above; full JaCoCo gate is left to integrator/Delivery per swarm instructions.

New test cases (each asserts behavior, status + code/body/value):
- `uploadBlankOrWhitespaceConnectionIdLooksNotFound` — blank/whitespace connectionId -> 404 NOT_FOUND (controller grant lookup before service key validation).
- `uploadAcceptsUnicodeFileName` — Unicode filename (Arabic + RTL mark + emoji) accepted, stored unchanged (201 + body/assertion).
- `uploadAcceptsMaximumLengthFileName` — 200-char filename accepted (201).
- `uploadWrongRoleIsForbidden` — scanner role cannot upload -> 403 FORBIDDEN.
- `uploadCrossTenantConnectionLooksNotFound` — connection from other tenant concealed -> 404 NOT_FOUND.
- `scanWrongRoleIsForbidden` — patient role cannot scan -> 403 FORBIDDEN.
- `scanCrossTenantAttachmentLooksNotFound` — cross-tenant attachment id concealed -> 404 NOT_FOUND.
- `scanStaleIfMatchIsConflict` — stale If-Match -> 409 STALE_VERSION.
- `scanMissingOrMalformedIfMatchIsRejected` — missing If-Match -> 428 PRECONDITION_REQUIRED; malformed -> 422 INVALID_IF_MATCH.
- `scanDetailAcceptsUnicodeAndMaxLengthButRejectsOverlong` — Unicode detail accepted; max 200 accepted; 201-char -> 422 INVALID_DETAIL.
- `downloadCrossTenantAttachmentLooksNotFound` — cross-tenant attachment id concealed -> 404 NOT_FOUND.
- `downloadWrongRoleIsForbidden` — scanner role cannot download -> 403 FORBIDDEN.
- `downloadRejectsStaleMissingOrMalformedIfMatch` — stale -> 409 STALE_VERSION; missing -> 428; malformed -> 422 INVALID_IF_MATCH.

## Clinical and architecture review
Not required (test-only edge-case coverage, no clinical workflow/contract/data change).

## Review verdicts
- aurevia-code-reviewer: GO (Optional unused import assertNotNull removed; test rerun EXIT:0)
- aurevia-coverage-auditor: GO (recheck after unused-import fix; notes/coverage confirmed)
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Blank/whitespace connectionId at controller level returns 404 NOT_FOUND (grant lookup occurs before service key validation), not 422 INVALID_CONNECTION_ID. Test asserts actual controller behavior; service-level 422 is already covered by `AttachmentServiceEdgeCasesTest.uploadRejectsNullAndBlankConnectionId`.
- Not applicable (no such input on AttachmentController upload/scan/download): idempotency-key input (no idempotency key accepted); date/timezone field (no date/time input; no midnight/DST/facility-timezone behavior to exercise). "Same idempotency key twice/concurrently" and midnight/DST/timezone cases are therefore not fabricated.
- "Null connectionId" as a missing multipart request param is framework-level 400 (missing parameter), not a domain 422; not asserted to avoid pinning framework noise. Empty/whitespace covered.

## Lessons for workers
- For AttachmentController edge cases, check controller lookup order before assuming service validation codes bubble up (connection grant lookup happens before upload service validation).
- When a templated edge case names an input the endpoint does not have (idempotency key / timezone), record N/A with the exact missing input instead of fabricating a test.

## Why this is not finished
n/a (complete within scope)
