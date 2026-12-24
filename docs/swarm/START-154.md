# START-154 · API: edge-case tests for `ServiceProfileService`

PR #1984, tested branch tip df18d63da0f4a7d025079e24a608b5dcf841ef91.

Task: START-154

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `ServiceProfileServiceEdgeCasesTest` (test-only) covering missing validation, role-denial, tenant-concealment, version-precondition and timezone edge cases for `ServiceProfileService` (MSG-06 service profiles). No production code, contract, migration, or existing test changed.

## Affected requirements
- MSG-01
- ARC-02

## Risk class
Routine (new test class only; no production behavior change).

## Review owner
orca (swarm worker)

## Data changes
None.

## Authorization boundaries and audit events
No production changes. Tests assert existing behavior: authenticated tenant context required, role checks before unit/data access, cross-tenant/unit identifiers concealed as 404, and DENIED/NOT_FOUND audit outcomes on service-denial paths.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 389b387d1af54eadd3b84edc7d8225334940eca2

Commands run (from repo root; outputs captured under /tmp):

1. `git merge --no-edit origin/main`
   - final line: `Already up to date.`

2. `mvn -f apps/api/pom.xml -Dtest='com.aurevia.messaging.service.ServiceProfileService*Test' test`
   - final lines:
     - `[INFO] Tests run: 27, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.181 s -- in com.aurevia.messaging.service.ServiceProfileServiceTest`
     - `[INFO] Tests run: 15, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.106 s -- in com.aurevia.messaging.service.ServiceProfileServiceEdgeCasesTest`
     - `[INFO] Tests run: 42, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

3. `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`
   - final lines:
     - `[INFO] BugInstance size is 0`
     - `[INFO] Error size is 0`
     - `[INFO] No errors/warnings found`
     - `[INFO] BUILD SUCCESS`

## Coverage
No production code changed (new test class only), so no new production line/branch was added. Targeted service package tests above pass (42/42).

New test cases / branches exercised (all in `ServiceProfileServiceEdgeCasesTest`):
- `readMethodsRejectNullBlankAndInvalidUnitId`: null/blank/invalid UUID on `viewProfile`, `availability`, `history`, `supervisorSnapshot` -> 422 `INVALID_UNITID` (MessagingInputs.uuid validation branch for each method).
- `publishRejectsInvalidTimezone`: fixed offsets `+02:00`/`Z` (ZoneOffset), invalid IANA, null, blank -> 422 `INVALID_ZONE`.
- `publishRejectsInvalidResponseTargetMinutes`: null/0/-1/1441 -> 422 `INVALID_RESPONSETARGETMINUTES`.
- `publishRejectsInvalidInstructions`: empty list, missing `ar`, missing `en` -> 422 `INVALID_URGENTINSTRUCTIONS`.
- `publishRejectsInvalidQueueOwner`: null/blank/129-char/PHI-shaped (`12345678` run) -> 422 `INVALID_QUEUEOWNER`.
- `publishRejectsInvalidTopic`: empty list, blank element, 65-char, PHI-shaped -> 422 `INVALID_TOPICS`.
- `publishRejectsInvalidEffectiveFrom`: null/blank/malformed/non-instant -> 422 `INVALID_EFFECTIVEFROM`.
- `publishRejectsNegativeExpectedVersion`: -1 -> 422 `INVALID_EXPECTEDVERSION`.
- `publishAcceptsMaxLengthSafeTextAndUnicodeFields`: 128-char queueOwner and 64-char topic accepted/persisted; Arabic + RTL mark + emoji in queueOwner/topic accepted/persisted.
- `approveAcceptsUnicodeApprovalNote`: Arabic + RTL mark + emoji approval note accepted/persisted.
- `wrongRoleReceptionIsDeniedAndAudited`: reception role denied on availability/history/supervisorSnapshot/publish (403 FORBIDDEN) and DENIED audit recorded for each action.
- `crossTenantIdentifiersAreConcealedAsNotFound`: OTHER_ORG patient (no local connection) -> availability 404; OTHER_ORG admin (absent unit in caller org) -> history 404; OTHER_ORG supervisor (unit absent in caller org) -> supervisorSnapshot 404; OTHER_ORG admin -> approve ORG-owned profile 404; OTHER_ORG admin publish to unit absent in caller org -> 404.
- `secondPublishWithSameExpectedVersionIsRejectedAsStale`: publish succeeds (v2) then same expectedVersion=1 -> 412 `STALE_VERSION` (version-precondition protection; no idempotency key exists).
- `availabilityUsesFacilityTimeZoneAcrossMidnightAndDstTransitions`: America/New_York midnight boundary open; spring-forward gap (02:30 local nonexistent, shifted start) closed then open at shifted window; fall-back overlap uses earlier-offset window (first occurrence open, second closed with nextHandlingAt).
- `publishAcceptsMidnightEffectiveFrom`: `2026-11-19T00:00:00Z` accepted/persisted.

## Clinical and architecture review
Not required (test-only; no clinical/architecture behavior change).

## Review verdicts
- plan-reviewer: GO (after fixing Required gaps: cross-tenant fixtures seed membership/role in OTHER_ORG before concealment assertions; comment names real concealment mechanism)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- `ServiceProfileService` has no idempotency-key input. The real duplicate-publish protection is the `expectedVersion` precondition (412 STALE_VERSION on replay with same expected version); test asserts this and does not claim concurrency atomicity.
- Applied optional code-reviewer cleanups: removed unused imports and tightened two comments (no behavior change); tests rerun green.
- Null list fields for `PublishProfileRequest` record (`urgentInstructions`/`topics`/`windows`/`backupCoverage`) cannot be constructed because the record defensively copies lists (`List.copyOf` NPE). Service-level "null list" 422 branches exist in validators but are unreachable through a constructed record; empty-list and invalid-element cases were tested instead.
- `ServiceProfileInputs.zone()` rejects fixed `ZoneOffset` instances (`+02:00`, `Z`) but accepts zone IDs that parse as `ZoneRegion` (e.g. `UTC`, `GMT+02:00`); tests assert actual current behavior.
- Cross-tenant history concealment is 404 only when the unit is absent in the caller org (`unitExists` check). For a same-local-id unit that exists in both orgs, an authorized OTHER_ORG admin would see that org's own history (correct isolation), so the test uses a unit absent in caller org.

## Lessons for workers
- For ServiceProfileService publish validation ordering: auth/role -> unitId UUID -> unit exists -> expectedVersion parse/stale -> approved-channel checks -> zone/windows/topics/instructions/minutes/safeText/effectiveFrom. Put bad-channel cases before field-format cases that come after channel checks.
- `PublishProfileRequest` is a record with `List.copyOf` in its compact constructor; null lists/elements throw NPE at construction, so "null list" service validation is not reachable through a normal record instance.
