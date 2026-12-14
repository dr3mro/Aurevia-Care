# START-122 · API: edge-case tests for `ImagingService`

PR #1909, tested branch tip 3d35bc2d16ed94034e49142b35986f8ccfd05b86.

Task: START-122

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add `ImagingServiceEdgeCasesTest` (RAD-01, ARC-02) to document existing `ImagingService` boundary behavior with executable service-level tests. Test-only change; no production, contract, migration, or OpenAPI changes.

## Affected requirements

- RAD-01
- ARC-02

## Risk class

Routine (test-only, single new file in radiology test scope).

## Review owner

orca (worker), with read-only specialist review by plan-reviewer, senior-backend, test-engineer, code-reviewer, coverage-auditor, devsecops.

## Data changes

none

## Authorization boundaries and audit events

none (tests exercise existing role and tenant concealment behavior in ImagingService with synthetic data; no new audit events).

## Migration and rollout considerations

none

## Test evidence

Tested revision: 1f9c6801db6326c9f5f7dd13f0675b1a86b8cd9f

Commands run and final lines:

1. `mvn -B -f apps/api/pom.xml -Djacoco.skip=true -Dtest='com.aurevia.radiology.ImagingServiceEdgeCasesTest' test`
   - `[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.086 s -- in com.aurevia.radiology.ImagingServiceEdgeCasesTest`
   - `[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0`
   - `[INFO] BUILD SUCCESS`

2. `mvn -B -f apps/api/pom.xml -Djacoco.skip=true -Dtest='com.aurevia.radiology.*Test,com.aurevia.radiology.clauses.*Test' test`
   - `[INFO] Tests run: 10, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.140 s -- in com.aurevia.radiology.RadiologyNegativePathsTest`
   - `[INFO] Tests run: 63, Failures: 0, Errors: 0, Skipped: 0`
   - `[INFO] BUILD SUCCESS`

3. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Exit 0, no output (clean SpotBugs).

No full `mvn verify` run (swarm worker rule).

## Coverage

Test-only change; no production code lines/branches added or modified. New test file: `apps/api/src/test/java/com/aurevia/radiology/ImagingServiceEdgeCasesTest.java` (8 tests).

Test-to-case mapping (service-level, existing ImagingService behavior only):

| Case | Test | Assertion |
|------|------|-----------|
| Intake null/blank required text | `intakeRejectsNullOrBlankRequiredText` | 422 with INVALID_ORGANIZATION/ACTOR/ORDER/PATIENT/ORDER_CODE/NO_CLINICAL_QUESTION/SOURCE/DESTINATION/QUEUE/REFERRER/URGENCY |
| Schedule/accession/associate null/blank required text | `scheduleAccessionAndAssociationRejectNullOrBlankRequiredText` | 422 with INVALID_ORGANIZATION/ACTOR/ORDER/SCHEDULE, INVALID_ORGANIZATION/ACTOR/ORDER/ACCESSION/ISSUER, INVALID_ORGANIZATION/ACTOR/ORDER/STUDY/WORKSTATION/PATIENT/ACCESSION |
| Sign/addendum/critical/review null/blank required text | `signAddendumCriticalAndReviewRejectNullOrBlankRequiredText` | 422 with specific codes per command including TECHNIQUE/COMPARISON/FINDINGS/IMPRESSION/FOLLOW_UP/TEMPLATE/ATTESTATION/REASON/FINDING/RECIPIENT/READ_BACK/RESOLUTION_REQUIRED |
| Unicode/RTL/emoji accepted and preserved | `unicodeTextFieldsAreAcceptedAndPreserved` | Intake and sign store Arabic/RTL mark/emoji text unchanged |
| Wrong role at service layer | `wrongRolesAreRejectedAtServiceLayer` | 403 FORBIDDEN for intake/schedule/accession/associate/sign/addendum/recordCriticalCommunication/resolveStudyLinkReview with unauthorized roles |
| Cross-tenant concealment | `crossTenantReadsAreConcealed` | read/history/interpretation/interpretations throw 404 NOT_FOUND; events/studyLinkReviews for other org empty |
| Stale expectedVersion | `staleVersionsAreRejected` | 412 STALE_VERSION for schedule/accession/associate/sign/addendum/recordCriticalCommunication; order state/version unchanged |
| Duplicate accession same tenant/issuer | `duplicateAccessionIsRejected` | 409 DUPLICATE_ACCESSION; second order remains SCHEDULED, accession null |

## Clinical and architecture review

none (test-only; no signed data, cross-org sharing, patient association, prescribing, or critical-results production behavior changed).

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- plan-reviewer: initial NO-GO (missing gate commands/explicit case list/stale preconditions/specific codes/duplicate-accession decision), re-review NO-GO (accession/associate missing org/actor/order validation in plan) - addressed; final GO.
- senior-backend: GO - confirmed no HTTP idempotency/TZ/DST in ImagingService; no max-length enforcement; unicode accepted by requireText/isBlank; cross-tenant 404 for read/history/interpretation/interpretations, events(otherOrg) empty; sign/addendum privilege needs InterpreterPrivilege effective at fixed clock; recordCriticalCommunication checks requireVersion before study-not-associated (412 applicable).
- test-engineer: GO - stale 412 applicable to recordCriticalCommunication (ImagingService.java:406); resolveStudyLinkReview has no expectedVersion (non-applicable). Checklist N/A: max-length (no enforcement), HTTP idempotency-key replay/concurrency (not in service), DST/facility TZ (not in service).
- code-reviewer: GO - assertions match ImagingService behavior; no fabricated behavior; test-only; synthetic data; no skips/suppressions/secrets/PHI.
- coverage-auditor: initial NO-GO (missing stale schedule and intake/addendum/resolveStudyLinkReview forbidden cases) - added; final GO.
- devsecops: GO - no secrets/PHI; no suppressed checks; tenant concealment assertions present.
- qa-reviewer: GO - evidence plausible (8 tests, 0 failures, 0 skipped); assertions match service behavior; stale recordCriticalCommunication 412 correct per ImagingService.java:406; no fabricated coverage. Noted imaging HTTP/durable wiring remains tracked by AUD-20261121-05 (out of scope).
- Non-applicable task checklist items (documented, not fabricated): HTTP idempotency-key sent twice/concurrently - ImagingService has no idempotency key/store; HTTP filter concern. DST/midnight/facility timezone - no facility TZ/local-date logic in ImagingService; only Clock/Instant used. Maximum-length input - no max-length validation exists in ImagingService/commands/records; null/blank covered.
- No production bug found; no production code changed.

## Lessons for workers

- For ImagingService edge-case tests, check `requireVersion` placement per method: `recordCriticalCommunication` enforces 412 before study-association checks, while `resolveStudyLinkReview` has no expectedVersion. Capture reassigned locals into effectively-final variables before lambda use. When a reviewer flags a case as missing, add it even if another test class already covers it at a different level - the edge-case suite should be self-documenting.
