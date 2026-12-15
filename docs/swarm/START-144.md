# START-144 · API: edge-case tests for `InstructionService`

PR #1972, tested branch tip 9ee6788f5978c76af5990634593ac58ddd1d2403.

Task: START-144

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `InstructionServiceEdgeCasesTest` (test-only) for `InstructionService` (MSG-01, ARC-02) covering missing edge cases with synthetic fixtures, matching existing instruction test style.
- No production code, existing test, contract, or migration changed.

## Requirements
- MSG-01: verified patient/unit connection validated server-side; wrong-role/cross-tenant access denied (looks like not found for cross-tenant thread).
- ARC-02: tenant derived from context/membership; fail-closed on missing context/role; no cross-tenant leakage.

## Acceptance mapping
- Empty/null/whitespace/max-length inputs: service-level tests assert 422 `INVALID_*` for null/blank/whitespace title/body/reason/patientId/connectionId/unitId/templateId and overlong title/body/reason; max-length title (120), body (2000), reason (500), and 64-char keys accepted.
- Arabic text, RTL mark, emoji: send/replace/withdraw preserve Arabic + `\u200F` + emoji in title/body/reason and language.
- Wrong role: finance denied 403 on define/send/replace/withdraw/get/listForPatient.
- Identifier from another tenant looks like not found: get/replace/withdraw on org A thread from org B returns 404 `NOT_FOUND`.
- Stale version: replace with wrong expectedVersion returns 412 `STALE_VERSION` (withdraw stale already covered by existing test).
- Same idempotency key twice/concurrently: N/A — no idempotency-key input exists on any instruction request/store API; `InstructionInputs.newId()` generates a random thread id per send. Nearest real behavior asserted: two identical sends create distinct threads (no dedupe), both stored.
- Midnight/DST/facility time zones: midnight UTC (`2026-11-20T00:00:00Z`) accepted; offset instant (`2026-11-20T01:00:00+02:00`) normalized to parsed Instant (`2026-11-19T23:00:00Z`) and accepted. No facility-timezone field exists on instruction requests/store, so "different facility time zones" is N/A; DST is not a service concept (Instant offset normalization is the real boundary). actionDueAt equal to NOW rejected (must be after now).

## Tested revision
Tested revision: 2838f4bba8db99b318e069fc0d7ef26ddbab289e

## Test evidence
Commands run (from /__w/Aurevia-Care/Aurevia-Care):
- `mvn -f apps/api/pom.xml -Pno-security -Dtest='com.aurevia.messaging.instructions.InstructionServiceEdgeCasesTest' test`
  Final lines:
  ```
  [INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.244 s -- in com.aurevia.messaging.instructions.InstructionServiceEdgeCasesTest
  [INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
  [INFO] BUILD SUCCESS
  [INFO] Total time:  26.019 s
  ```
- `mvn -f apps/api/pom.xml -Pno-security -Dtest='com.aurevia.messaging.instructions.*Test' test`
  Final lines:
  ```
  [INFO] Tests run: 60, Failures: 0, Errors: 0, Skipped: 0
  [INFO] BUILD SUCCESS
  [INFO] Total time:  26.080 s
  ```
- `mvn -f apps/api/pom.xml -Pno-security -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
  Final lines:
  ```
  [INFO] BugInstance size is 0
  [INFO] Error size is 0
  [INFO] No errors/warnings found
  [INFO] BUILD SUCCESS
  [INFO] Total time:  37.671 s
  ```

## Coverage
- Test-only change; no production code changed (no new production branches). New test class covers real service/input behavior:
  - `nullEmptyWhitespaceAndMaxLengthTitleAreValidatedByService`: null/empty/whitespace/overlong title rejected (INVALID_TITLE) + 120-char max accepted.
  - `nullEmptyWhitespaceAndMaxLengthBodyAreValidatedByService`: null/empty/whitespace/overlong body rejected (INVALID_TEXT) + 2000-char max accepted.
  - `nullEmptyWhitespaceAndMaxLengthReasonAreValidatedOnReplaceAndWithdraw`: replace null/blank title/text/reason + overlong reason rejected; withdraw null/empty/whitespace/overlong reason rejected; 500-char reason accepted on replace and withdraw.
  - `nullEmptyAndWhitespaceIdentifiersAreRejectedByService`: null/blank patientId, blank connectionId, whitespace unitId, blank templateId rejected with expected INVALID_* codes.
  - `arabicRtlMarkAndEmojiArePreservedInTextFields`: Arabic/RTL mark/emoji preserved on send, replace, withdraw.
  - `financeRoleIsDeniedForDefineSendReplaceWithdrawAndRead`: finance role gets 403 for define/send/replace/withdraw/get/listForPatient.
  - `crossTenantReplaceWithdrawAndReadLookLikeNotFound`: org B gets 404 NOT_FOUND for get/replace/withdraw on org A thread, and listForPatient returns empty (tenant concealment).
  - `replaceWithStaleVersionFailsWithPreconditionError`: replace wrong expectedVersion -> 412 STALE_VERSION.
  - `repeatedIdenticalSendCreatesDistinctThreadsBecauseNoIdempotencyKeyExists`: two identical sends create distinct thread IDs (no idempotency key exists). "Same time"/concurrent send: N/A — no idempotency-key input exists on SendRequest/store and no dedupe mechanism exists; sequential duplicate proves real behavior (distinct IDs). No threaded fake test added.
  - `actionDueAtAcceptsMidnightUtcAndNormalizesOffsetInstant`: midnight UTC accepted; +02:00 offset normalized to UTC Instant. DST/facility time zones: N/A — no facility-timezone field exists on instruction requests/store; `Instant.parse` offset normalization is the only real time boundary.
  - `emptyInvalidPastAndNowActionDueAtAreRejectedButNullIsAllowed`: null allowed; empty/whitespace/invalid/past/equal-to-NOW rejected as INVALID_ACTIONDUEAT.
  - `maxLengthKeysAreAcceptedByService`: 64-char unitId/templateId accepted by defineTemplate.
  - `defineTemplateRejectsNullEmptyAndOverlongInputs`: null unitId, blank templateId, empty title, blank/overlong body, invalid language rejected.
- No JaCoCo run by worker (per AGENTS). Full gate is for integrator/Delivery.

## Review verdicts
- plan-reviewer: GO (re-reviewed after fixing required gaps: concrete cases, templateId null-vs-blank, finance role, no attachment-null case, honest no-idempotency/concurrency mapping)
- code-reviewer: GO
- coverage-auditor: GO (test-only, no production branches changed; mappings verified against InstructionService/InstructionInputs; N/A cases explicitly documented; notes/commands recorded)
- devsecops: GO (test-only, synthetic fixtures, no PHI/secrets/deps; asserts tenant isolation 404 and role denial 403)
- aurevia-qa-reviewer: GO (independent review: real InstructionService+InMemory tests, negative role/tenant/stale cases present, N/A idempotency-key/facility-timezone mappings confirmed honest, evidence/notes sections complete; no blocking findings)

## Findings
- Plan reviewer (initial NO-GO) required concrete cases, explicit templateId null-vs-blank handling, concrete wrong-role (finance), and honest idempotency/twice-only handling. Addressed in tests/notes: explicit per-field cases, templateId blank rejected as INVALID_TEMPLATEID, finance role used for all named operations, no concurrent/idempotency-key claim; no null attachmentIds case added (request compact constructors NPE before service). Added defineTemplate input edges and actionDueAt==NOW boundary.
- Coverage auditor (initial NO-GO) noted notes/evidence not verifiable in its workspace and asked to make N/A mappings explicit. Addressed: notes exist at `.agents/notes/START-144-20261214-201705.md` with `## Coverage` and command/result evidence; added explicit "no production code changed (no new production branches)"; documented "same time"/concurrent and DST/facility-timezone as N/A with missing input names; added cross-tenant listForPatient empty assertion. Package tests rerun: 60/60 pass.
- No production bug found. No idempotency-key input or facility-timezone field exists in InstructionService/InstructionInputs/requests; recorded as N/A with nearest real behavior.

## Lessons for workers
- For instruction edge-case tests, keep "idempotency key twice/concurrently" and "facility time zones" mapped to real behavior (no key/no timezone field) to avoid fake tests; assert distinct thread IDs for repeated se
