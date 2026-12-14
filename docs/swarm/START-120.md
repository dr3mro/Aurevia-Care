# START-120 · API: edge-case tests for `TherapyService`

PR #1908, tested branch tip 2ee50bcca2b48579f34abb32a219715d9c877952.

Task: START-120

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-120 - API: edge-case tests for `TherapyService`

## Summary
- Added `apps/api/src/test/java/com/aurevia/therapy/TherapyServiceEdgeCasesTest.java` (test-only) covering missing PT-01/ARC-02 edge cases for `TherapyService` behavior as it exists today.
- No production code, existing tests, contracts, migrations, OpenAPI, or generated clients changed.

## Requirements / acceptance mapping
- PT-01, ARC-02: exercises TherapyService validation, role authorization, tenant invisibility, stale optimistic versioning, idempotent referral handling, and opaque clinical date/time text handling through service commands.
- Covered requested cases: empty/null/maximum-length input (representative validated text fields), Arabic/RTL marks/emoji in text fields, wrong-role callers (403 FORBIDDEN), other-tenant episode identifiers (404 NOT_FOUND), stale expectedVersion (412 STALE_VERSION), duplicate referral idempotency key sent twice sequentially (409 CONFLICT), same idempotency key at the same time (deterministic coordinating-store test asserting current observed behavior), and opaque date strings at midnight/DST/different facility time zones accepted.

## Test evidence
Tested revision: 1f9c6801db6326c9f5f7dd13f0675b1a86b8cd9f

Commands run (from repo root):
- `git merge --no-edit origin/main`
  - Final line: `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.therapy.TherapyServiceEdgeCasesTest,com.aurevia.therapy.TherapyNegativePathsTest' -DfailIfNoSpecifiedTests=false test`
  - Final lines:
    - `Tests run: 37, Failures: 0, Errors: 0, Skipped: 0`
    - `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.therapy.*Test' -DfailIfNoSpecifiedTests=false test`
  - Final lines:
    - `Tests run: 62, Failures: 0, Errors: 0, Skipped: 0`
    - `BUILD SUCCESS`
- `mvn -q -B -f apps/api/pom.xml -Pno-security -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check > /tmp/opencode-start120/spotbugs.out 2>&1; echo "---exit:$?---"; tail -10 /tmp/opencode-start120/spotbugs.out`
  - Final line: `---exit:0---`

## Coverage
- No production code changed; this task adds test coverage only. JaCoCo full gate not run by worker (per AGENTS). Targeted therapy tests pass.
- New test cases and branches/assertions exercised:
  - `acceptReferral_acceptsMaximumLengthTextInputs`: text() max-length acceptance for referralId/referrerOrg/referrerSubject (128), receivedAt (64), clinicalQuestion (500).
  - `acceptReferral_rejectsNullAndEmptyRequiredTextFields`: null referrerOrg -> 422 INVALID_REFERRERORG; blank clinicalQuestion -> 422 INVALID_CLINICALQUESTION.
  - `acceptReferral_acceptsUnicodeRtlAndEmojiText`: Arabic/RTL mark/emoji accepted and preserved in text fields.
  - `acceptReferral_acceptsOpaqueDateStringsIncludingDstAndTimeZones`: midnight/DST spring/DST fall/facility TZ offset strings accepted as opaque receivedAt.
  - `protectedClinicalCommands_rejectWrongRole`: coordinator denied 403 FORBIDDEN on recordNote, recordIntervention, recordOutcome.
  - `administrativeAndSummaryCommands_rejectWrongRole`: wrong role 403 on sendSummary, acknowledgeReturn, defineOutcomeScale, approveOutcomeScale, versions, auditTrail.
  - `otherTenantEpisodeId_looksLikeNotFound`: other-tenant actor gets 404 NOT_FOUND for get, recordEvaluation, recordNote, recordIntervention.
  - `otherTenantEpisodeId_looksLikeNotFoundForAdvancedCommands`: other-tenant 404 for recordOutcome, signNote, sendSummary, acknowledgeReturn.
  - `approveOutcomeScale_otherTenantScaleLooksLikeNotFound`: scale defined in ORG_A is invisible to ORG_B governance actor; approveOutcomeScale returns 404 NOT_FOUND.
  - `mutableCommands_rejectStaleExpectedVersion`: stale expectedVersion 412 STALE_VERSION for recordNote, recordIntervention, signNote.
  - `advancedCommands_rejectStaleExpectedVersion`: stale expectedVersion 412 STALE_VERSION for recordOutcome, sendSummary, acknowledgeReturn.
  - `acceptReferral_duplicateReferralIdSequentialIsConflict`: sequential duplicate referral idempotency key -> 409 CONFLICT.
  - `acceptReferral_sameIdempotencyKeyAtSameTime_exposesCurrentRaceBehavior`: deterministic coordinating test-local `TherapyStore` forces two concurrent acceptReferral calls to observe hasReferral=false before either save; current observed behavior is both accepts succeed and 2 episodes saved (documents non-atomic check-then-save race).
  - `recordNote_acceptsMaximumLengthContentAndOpaqueDates`: note content 5000 and opaque DST date accepted.
  - `commandFields_acceptMaximumLengthsForValidatedText`: max-length intervention description/performedAt, session note content/effectiveAt, sign attestation 1000, discharge note/sign path, summary content/referrerOrg/referrerSubject/approved, ack receivedAt/receivedBy/note boundaries accepted with returned-object assertions.
  - `signNote_rejectsWrongRoleAndStaleVersion`: coordinator 403 and stale 412 on signNote.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- Plan-reviewer initial NO-GO (addressed): added explicit wrong-role/other-tenant/stale coverage for missing commands, added max-length representative cases, recorded exact commands, and covered the concurrent same-key case deterministically.
- Coverage-auditor NO-GO (addressed): strengthened max-length assertions on returned intervention/session note/summary/ack objects; added cross-tenant scale approval 404 NOT_FOUND case.
- Real bug/race observed (kept PR green): concurrent same idempotency key acceptReferral can be accepted twice with current non-atomic check-then-save. See "Why this is not finished".

## Lessons for workers
- For TherapyService edge-case tests, use `InMemoryTherapyStore`, fixed `Clock`, and build discharged/summary states through real service commands so stale-version and role checks hit the intended guard.

## Why this is not finished
- Real bug observed (not fixed; test-only scope, PR kept green): `TherapyService.acceptReferral` performs non-atomic `store.hasReferral(...)` then `store.save(...)`, so two concurrent accepts with the same `organizationId` and same `referralId` can both succeed when both observe no existing referral before either save. Deterministic reproduction is covered by `acceptReferral_sameIdempotencyKeyAtSameTime_exposesCurrentRaceBehavior` using a test-local coordinating `TherapyStore`; current observed behavior: both calls return episodes and 2 episodes are saved. Exact input: two concurrent `acceptReferral` calls with `ReferralRequest("ref-concurrent", PATIENT, "ref-org", "ref-subject", "2026-11-20T09:00:00Z", "edge-case question")` in ORG_A before either save is visible.
- Task constraint prevented fix: scope allows only `apps/api/src/test/java/com/aurevia/therapy/TherapyServiceEdgeCasesTest.java`; fixing requires production/store contract or DB uniqueness/atomic guard. No failing test added.
- Next step: owner/architect decides desired concurrent idempotency contract; implement atomic check-and-save (store/DB unique constraint on org+referral or transactional guard), then update test to assert single acceptance/409 conflict as appropriate.
