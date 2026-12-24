# START-178 · API: edge-case tests for `FollowUpCommandService`

PR #2009, tested branch tip 4dfe33a06abe610d99c7b307171170e1cf696178.

Task: START-178

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-178 - API: edge-case tests for `FollowUpCommandService`

## Scope
- `apps/api/src/test/java/com/aurevia/scheduling/followup/FollowUpCommandServiceEdgeCasesTest.java` (new test only; no production code, no contract, no migration)

## Requirements
- CLN-01, ARC-02

## Plan (pre-code)
- Reviewed `FollowUpCommandService` (thin transaction boundary, delegates 6 commands, catches `ApiException` to commit+rethrow, handles `UnexpectedRollbackException`) and `FollowUpService` (validates inputs; has no idempotency-key parameter).
- Existing coverage: `FollowUpCommandServiceTest` covers happy delegation (all 6), 403 FORBIDDEN denial rethrow (confirm), non-domain rollback, nested rollback surfacing MIN_NOTICE_NOT_MET, unexpected rollback without denial. `FollowUpServiceEdgeCasesTest` covers domain validation/unicode/timezone/role denial at service layer. `apps/api/src/test/java/com/aurevia/it/schedulingfollowup/FollowUpServiceTest.java` covers integration flows.
- Gaps covered at command boundary (this task): null/empty input propagation (422 ApiException rethrown unchanged as-is from service), max-length + Arabic/RTL/emoji pass-through, wrong role 403 propagation (on createTask, distinct from existing confirm denial test), cross-tenant 404 NOT_FOUND concealment propagation, stale version 412 STALE_VERSION propagation, midnight/DST-representative instant strings and DST-boundary date string passed through unchanged.
- N/A (no fake test): "same idempotency key sent twice and at the same time" — neither `FollowUpCommandService` nor `FollowUpService` accepts an idempotency key / `Idempotency-Key` input (no parameter, no header, no command-level idempotency mechanism; `confirm` takes only `suggestionId + expectedVersion`). Both "sent twice" and "at the same time" are N/A for that exact missing input.
- N/A at command boundary (documented, not counted as satisfied by pass-through): "different facility time zones" — `FollowUpCommandService` has no timezone field/logic and only forwards `facilityCode`, `encounterAt`, and date strings; facility-zone civil-date resolution is domain behavior already covered by `FollowUpServiceEdgeCasesTest.suggestUsesDifferentFacilityZoneForCivilDate` and the IT. No command-timezone input exists to test.

## Test evidence
Tested revision: b87aed28ff026875462c6906c385eaae640b3e0d

Commands run (targeted; no full `mvn verify` per worker rules):

1. `mvn -f apps/api/pom.xml -Dtest='FollowUpCommandServiceTest,FollowUpCommandServiceEdgeCasesTest' test`
   Final lines:
   ```
   [INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.079 s -- in com.aurevia.scheduling.followup.FollowUpCommandServiceEdgeCasesTest
   [INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.040 s -- in com.aurevia.scheduling.followup.FollowUpCommandServiceTest
   [INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
   [INFO] BUILD SUCCESS
   [INFO] Total time:  21.707 s
   ```

2. `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
   Final lines:
   ```
   [INFO] BugInstance size is 0
   [INFO] Error size is 0
   [INFO] No errors/warnings found
   [INFO] BUILD SUCCESS
   [INFO] Total time:  24.503 s
   ```

3. Post-review optional fix (removed unused import, renamed test for clarity) rerun: `mvn -f apps/api/pom.xml -Dtest='FollowUpCommandServiceTest,FollowUpCommandServiceEdgeCasesTest' test`
   Final lines:
   ```
   [INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
   [INFO] BUILD SUCCESS
   [INFO] Total time:  19.614 s
   ```

4. Removed `@SuppressWarnings("unchecked")` added in the new test (constraint gate caught it) and replaced with a wildcard cast; reran targeted tests:
   `mvn -f apps/api/pom.xml -Dtest='FollowUpCommandServiceTest,FollowUpCommandServiceEdgeCasesTest' test`
   Final lines:
   ```
   [INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
   [INFO] BUILD SUCCESS
   [INFO] Total time:  18.841 s
   ```

## Coverage
- No production code changed (test-only). No new production branch was added.
- New test class: `FollowUpCommandServiceEdgeCasesTest` (8 tests) — each maps to a requested edge case at the command boundary:
  - `suggestPassesMidnightAndDstEncounterInstantsThrough` — midnight UTC (`2026-03-02T00:00:00Z`) and DST fall-back instant (`2026-11-01T05:30:00Z`) encounter strings passed through unchanged; verifies exact delegation args and returned value (command has no timezone logic; pass-through only).
  - `overridePassesUnicodeRtlEmojiAndMaxLengthReasonThrough` — Arabic+RTL+emoji reason (`"مراجعة\u200F🙂 reason"`) and max-length 200-char reason passed through unchanged.
  - `createTaskPassesUnicodeRtlEmojiAndMaxLengthFieldsThrough` — Arabic/RTL/emoji owner+instruction and max-length owner(64)/instruction(500) passed through; DST-boundary date `2026-11-01` passed through.
  - `completeTaskPassesUnicodeRtlEmojiAndMaxLengthOutcomeThrough` — Arabic/RTL/emoji outcome and max-length 200-char outcome passed through unchanged.
  - `nullAndEmptyInputsPropagateServiceInvalidInputAsIs` — null/empty inputs across suggest/override/createTask/completeTask propagate service `ApiException` (422, INVALID_*) unchanged (`assertSame`) with exact args verified.
  - `wrongRoleDenialPropagatesAsForbidden` — wrong-role denial (403 FORBIDDEN) from service on createTask rethrown unchanged (`assertSame`, status/code asserted).
  - `crossTenantIdentifierPropagatesAsNotFound` — cross-tenant identifier concealed as 404 NOT_FOUND on override and tasks; asserts not-found concealment (no leak) and exact propagation.
  - `staleVersionPropagatesAsPreconditionFailed` — stale version (412 STALE_VERSION) on confirm rethrown unchanged.
- Listed case not applicable (no fabricated test): same idempotency key twice/concurrent — no idempotency-key input exists on `FollowUpCommandService`/`FollowUpService` (see Plan).

## Review verdicts
- plan-reviewer: GO (re-review after gaps addressed: wrong-role on createTask not confirm, facility-timezone N/A documented, idempotency N/A documented with exact missing input, pass-through/propagation assertions match real command behavior).
- code-reviewer: GO (after fixing optional unused import and renaming misleading test name; targeted tests re-run, BUILD SUCCESS)
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- `FollowUpCommandService` has no validation, no idempotency key, and no timezone logic; it is a transaction/delegation boundary only. Edge-case assertions are therefore pass-through/propagation assertions, which match real behavior.
- Cross-tenant concealment is correctly represented as 404 `NOT_FOUND` (same as service contract); test asserts 404/NOT_FOUND, not tenant data.
- "Different facility time zones" cannot be exercised at command layer because no facility-timezone input exists there; domain coverage exists in `FollowUpServiceEdgeCasesTest` and IT.
- No production bug found; no existing test changed.

## Lessons for workers
- For thin command/transaction wrappers, edge-case tests should assert pass-through and exception propagation (same instance/code/status) rather than inventing validation the wrapper does not own.
- When a listed case names an input the service does not have (idempotency key, timezone parameter), record N/A with the exact missing input instead of fabricating a green test.
