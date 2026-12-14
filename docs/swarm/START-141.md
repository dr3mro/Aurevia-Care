# START-141 · API: edge-case tests for `LabResultService`

PR #1970, tested branch tip e7727c1d0b50e1346db1add6011cc1a5db61be2c.

Task: START-141

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-141 - API: edge-case tests for `LabResultService`

## Summary
Added `LabResultServiceEdgeCasesTest` (test-only) to pin real edge-case behavior of `LabResultService` (LAB-02, ARC-02). No production code, contracts, migrations, or existing tests changed.

## Requirements
- LAB-01
- ARC-02

## Acceptance mapping
- Read `LabResultService` and neighboring lab result classes/tests; identified already-covered cases (blank inputs, wrong-role deny, other-tenant 404/events empty, stale 412, duplicate report 409, issued/corrected/error flows) and added only missing edge assertions.
- New test class `apps/api/src/test/java/com/aurevia/lab/result/LabResultServiceEdgeCasesTest.java` uses same synthetic-fixture style (JUnit 5, fixed clock, package `com.aurevia.lab.result`).
- Cases covered (real current behavior only):
  - null-input missing branches (null side of `requireText`): capture null subject/reportId/patientId/specimenId/orderId -> 422 `INVALID_ACTOR/INVALID_REPORT/INVALID_PATIENT/INVALID_SPECIMEN/INVALID_ORDER`; verify null verifier/org/subject/reportId/patientId/specimenId/orderId/owner/queue -> 422 respective codes; enterInError null reason/org/subject/reportId -> 422 respective codes.
  - maximum-length input: no max-length validation exists in `LabResultService`; asserted 4096-char IDs/actor/verifier/owner/queue values are accepted and preserved on capture+verify (acceptance/preservation behavior, not a rejection rule).
  - Arabic/RTL/emoji: Arabic text, U+200F RTL mark, and emoji in report/patient/specimen/order/actor/verifier/owner/queue and TEXT observation value are accepted and preserved (including display/value).
  - wrong role: unrelated role (`reception`) on capture -> 403 `FORBIDDEN`.
  - other-tenant identifier looks not found (ARC-02 concealment): read/revisions/comparable on unknown org throw 404 `NOT_FOUND`; `events(OTHER_ORG)` is empty.
  - midnight/DST clock handling: no date/timezone command fields; service uses absolute `Instant` clock. Fixed clock at midnight UTC (`2026-03-29T00:00:00Z`) and DST spring-forward UTC instant (`2026-03-29T01:00:00Z`) are accepted and `effectiveAt` is preserved.
- No production code/contract/migration changed. Tests and SpotBugs run recorded below.

## N/A mapping (exact missing inputs)
- same idempotency key sent twice / at the same time: NOT APPLICABLE. `LabResultService` has no idempotency-key input and no transactional/concurrent dedupe mechanism; "at the same time" is not deterministically testable here. Nearest real protection is duplicate capture same tenant+reportId -> 409 `DUPLICATE_REPORT`, already covered by existing `apps/api/src/test/java/com/aurevia/it/lab/LabResultServiceTest.java` (captureCreatesAPreliminaryRevisionAndDeniesUnauthorizedOrInvalidCommands, duplicate assertion). No duplicate-concurrency test added.
- facility time zones / DST local timezone: NOT APPLICABLE. No facility-timezone or local-date/time command field exists; service stores/evaluates absolute `Instant` from injected `Clock`. Nearest real behavior pinned: absolute instants (midnight UTC and DST-transition UTC instant) flow through unchanged.
- maximum-length rejection: NOT APPLICABLE. No max-length validation exists; nearest real behavior pinned is acceptance/preservation of 4096-char values.

## Test evidence
Tested revision: 1d094d8a149fa6f5e7fa6d8ce017e582b7a68e65

Commands run (exact):
1. `mvn -f apps/api/pom.xml -pl . -o -Dtest='com.aurevia.lab.result.LabResultServiceEdgeCasesTest' test`
Result (final lines):
```
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0 -- in com.aurevia.lab.result.LabResultServiceEdgeCasesTest
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  24.575 s
[INFO] Finished at: 2026-12-14T19:14:54Z
```

2. `mvn -f apps/api/pom.xml -pl . -o -Dtest='com.aurevia.lab.result.*Test,com.aurevia.lab.clauses.*Test,com.aurevia.it.lab.LabResultServiceTest' test`
Result (final lines):
```
[INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0 -- in com.aurevia.lab.clauses.VerificationChecksSpecimenPatientObservationsTest
[INFO] Tests run: 112, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  45.940 s
[INFO] Finished at: 2026-12-14T19:15:50Z
```

3. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
Result (final lines):
```
EXIT:0
```
(quiet success; command compiles before SpotBugs)

4. Post-fix rerun (after adding status assertions per coverage-auditor optional finding): `mvn -f apps/api/pom.xml -pl . -o -Dtest='com.aurevia.lab.result.LabResultServiceEdgeCasesTest' test`
Result (final lines):
```
[INFO] BUILD SUCCESS
[INFO] Total time:  30.238 s
[INFO] Finished at: 2026-12-14T19:22:11Z
```

## Coverage
- Production code changed: none (test-only change). No new production branches.
- New/changed test cases and what they pin:
  - `nullCaptureInputsAreRejectedWithStableCodes` -> null subject/reportId/patientId/specimenId/orderId on capture hit `requireText` null side -> 422 codes.
  - `nullVerifyAndErrorReasonInputsAreRejectedWithStableCodes` -> null verifier/reason hit null side -> 422 VERIFIER_REQUIRED/REASON_REQUIRED.
  - `nullVerifyAndEnterInErrorRequiredInputsAreRejectedWithStableCodes` -> null org/subject/reportId/patientId/specimenId/orderId/owner/queue on verify and null org/subject/reportId on enterInError hit null side -> 422 codes.
  - `maximumLengthTextInputsAreAcceptedAndPreserved` -> 4096-char values accepted/preserved (no max-length validation path).
  - `arabicRightToLeftAndEmojiTextAreAcceptedAndPreserved` -> Arabic/RTL-mark/emoji accepted and preserved in IDs/actor/verifier/owner/queue/TEXT observation value and display.
  - `unrelatedRoleIsDeniedCapture` -> unrelated role denied with 403 FORBIDDEN.
  - `otherTenantIdentifierIsConcealedAsNotFoundAndEventsStayEmpty` -> read/revisions/comparable unknown org 404 NOT_FOUND; events(other org) empty.
  - `midnightUtcAndDstTransitionInstantsAreHandledAsAbsoluteClockValues` -> absolute midnight UTC and DST-transition UTC instant preserved as effectiveAt.
- Existing coverage already present (not duplicated): blank input validation, stale version 412, duplicate report 409, other-tenant 404 on read/revisions/mutations, wrong lab-role cases. See `apps/api/src/test/java/com/aurevia/it/lab/LabResultServiceTest.java` and `apps/api/src/test/java/com/aurevia/lab/clauses/SupportPreliminaryFinalCorrectedEnteredErrorReportsTest.java`.

## Review verdicts
- plan-reviewer: GO (re-review after fixes; initial NO-GO resolved: null inventory expanded, duplicate/idempotency test removed, N/A mapping/commands recorded)
- aurevia-code-reviewer: GO
- aurevia-coverage-auditor: GO
- aurevia-devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- `LabResultService` has no max-length validation, no idempotency-key input, and no facility/local-timezone input; edge-case list items mapped to nearest real observable behavior per AGENTS.
- Duplicate-capture 409 already exists as nearest real protection for repeated same-report capture; no concurrency mechanism exists in service.
- `requireText` uses `value == null || value.isBlank()`; existing tests covered blank side heavily but not null side for many fields; new tests pin null side.

## Lessons for workers
- For `requireText` guards (`null || isBlank()`), blank-string tests do not cover the null branch side; add explicit null cases when edge-case coverage is requested.
- Before claiming idempotency/timezone/max-length edge cases, confirm the service actually has those inputs; otherwise document N/A with the exact missing input and assert the nearest real behavior.

## Why this is not finished
Finished within scope. All required reviewers returned GO; targeted tests and SpotBugs passed. Full `mvn verify` / integration suite / worker-check.sh not run (per prompt: worker must not run full verify or a
