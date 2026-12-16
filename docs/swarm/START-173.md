# START-173 · API: edge-case tests for `PatientFlowPresentationService`

PR #2006, tested branch tip e9bb2a1ad98be7cba6e6f377bf8bd3a2f5d44f1c.

Task: START-173

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added `PatientFlowPresentationServiceEdgeCasesTest` (test-only) to lock in existing fail-closed, tenant-scoped, server-validated behavior for `PatientFlowPresentationService` (MSG-01, ARC-02). No production code, existing tests, contracts, or migrations changed.

## Affected requirements

- MSG-01 (patient flow presentation / generic notice text is server-validated and locale/platform controlled)
- ARC-02 (tenant context derived from context; active membership enforced; no cross-tenant data leakage)

## Risk class

Routine (new unit test only, no production/contract/migration change).

## Review owner

senior-backend / test-engineer (per brief routing).

## Data changes

None.

## Authorization boundaries and audit events

No changes. Tests assert existing boundaries: missing context -> 401 UNAUTHENTICATED (no tenant-scoped audit row, as service documents); no active membership / other-org-only subject -> 403 FORBIDDEN with audited outcome `FORBIDDEN`; invalid input -> 422 INVALID_INPUT with audited `INVALID_INPUT`; success audits `SUCCESS`. Assertions confirm no audit events leak to other organization.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: 8f43a42db76ddc1dd1828beefc0037787c340aba

Commands run (targeted only; no full `mvn verify` / no `scripts/check.sh`):

1. `mvn -f apps/api/pom.xml -Dtest='PatientFlowPresentation*Test' test`
   - Final lines:
     - `[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.239 s -- in com.aurevia.messaging.flows.PatientFlowPresentationControllerHttpTest`
     - `[INFO] Tests run: 17, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.045 s -- in com.aurevia.messaging.flows.PatientFlowPresentationServiceEdgeCasesTest`
     - `[INFO] Tests run: 37, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

2. `mvn -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
   - Final lines:
     - `[INFO] BugInstance size is 0`
     - `[INFO] Error size is 0`
     - `[INFO] No errors/warnings found`
     - `[INFO] BUILD SUCCESS`

Entry point to test trace:
- `PatientFlowPresentationService.presentation(PresentationQuery)` / `notificationText(String,String)` (service entry points) exercised directly by `PatientFlowPresentationServiceEdgeCasesTest` using `InMemoryFlowPolicyStore`, fixed `Clock`, and `TenantContext`.
- Existing HTTP controller path remains covered by unchanged `PatientFlowPresentationControllerHttpTest` (included in same targeted test run).

## Coverage

No production code changed (test-only). New/covered cases in `PatientFlowPresentationServiceEdgeCasesTest` map to existing service branches:

| Case / branch (existing service behavior) | Test |
|---|---|
| `presentation` rejects null/empty/blank/max-length locale (unknown -> INVALID_INPUT, audited) | `presentationRejectsNullEmptyBlankAndMaxLengthLocale` |
| `presentation` rejects null/empty/blank/max-length platform (unknown -> INVALID_INPUT, audited) | `presentationRejectsNullEmptyBlankAndMaxLengthPlatform` |
| `presentation` rejects null/empty/blank/max-length timeZone (null/empty/blank/not-in-IANA -> INVALID_INPUT, audited) | `presentationRejectsNullEmptyBlankAndMaxLengthTimeZone` |
| `presentation` rejects Arabic/RTL-mark/emoji locale as unknown (fail-closed validation) | `presentationRejectsArabicRtlMarkAndEmojiInLocale` |
| `presentation` rejects Arabic/RTL-mark/emoji platform as unknown | `presentationRejectsArabicRtlMarkAndEmojiInPlatform` |
| `presentation` rejects Arabic/RTL-mark/emoji/offset-like timezone (`+02:00`, `UTC+02:00`, `GMT+02:00`, `Mars/Phobos`) as not in IANA set | `presentationRejectsArabicRtlMarkEmojiAndOffsetLikeTimeZone` |
| `presentation` accepts valid IANA zones including DST regions (echoed; fixed clock `issuedAt`; no date math) | `presentationAcceptsValidIanaZonesIncludingDstRegions` |
| `presentation` denies subject with no active membership in current org (403 FORBIDDEN, audited FORBIDDEN) | `presentationDeniesSubjectWithNoActiveMembershipInCurrentOrg` |
| `presentation` denies other-org-only subject and keeps audit tenant-isolated | `presentationDeniesMemberOfOtherOrgOnlyAndKeepsTenantIsolation` |
| `presentation` resolves policy version/notices only for current tenant (server-resolved version, no other-org leakage) | `presentationResolvesPolicyAndNoticesOnlyForCurrentTenant` |
| Identical sequential reads return equal server-resolved result (no idempotency key exists; N/A mapped to deterministic read) | `identicalPresentationRequestsReturnEqualServerResolvedResult` |
| Concurrent reads (2 threads, per-thread TenantContext set/clear, latches) both succeed with same org-scoped result (no idempotency key / no write; N/A mapped to deterministic concurrent read) | `concurrentPresentationRequestsStayTenantScopedAndDeterministic` |
| `notificationText` rejects null/empty/blank/max-length/emoji/RTL locale | `notificationTextRejectsNullEmptyBlankMaxLengthEmojiAndRtlLocale` |
| `notificationText` rejects null/empty/blank/max-length/emoji/RTL kind | `notificationTextRejectsNullEmptyBlankMaxLengthEmojiAndRtlKind` |
| `notificationText` rejects unapproved and unknown kinds (audited INVALID_INPUT) | `notificationTextRejectsUnapprovedAndUnknownKinds` |
| `notificationText` denies other-org-only subject (403 FORBIDDEN, audited, tenant-isolated) | `notificationTextDeniesMemberOfOtherOrgOnly` |
| `notificationText` denies without membership and without context (403/401) | `notificationTextDeniesWithoutMembershipAndWithoutContext` |

Templated-case mapping (AGENTS.md edge-case rule):
- **Wrong role**: no role input exists; nearest real protection is active-membership check in current org (`requireMembership`) -> 403 FORBIDDEN (not 404), audited `FORBIDDEN`.
- **Other-tenant identifier must look like not found**: no resource identifier input exists; nearest real protection is tenant context + org-keyed store lookups; other-org-only subject is denied and other-org policy/notices/audit are never visible.
- **Stale version**: no version/precondition input exists; nearest real protection is server-resolved policy version by `(org, locale, platform)` only (asserted equal to store value, no query/other-org influence).
- **Same idempotency key twice / concurrently**: no idempotency key and endpoint is a read; nearest real protection is deterministic identical sequential result and deterministic concurrent reads with per-thread TenantContext isolation. No write replay asserted.
- **Midnight/DST/facility time zones**: service performs no date/time math; nearest real protection is IANA zone validation (`ZoneId.getAvailableZoneIds()`) and echoing the validated zone with fixed-clock `issuedAt`. DST-region zones (America/New_York, Pacific/Auckland) accepted; offset-like/invalid rejected.
- **Max-length input**: no explicit max-length rule exists; oversized strings are rejected as unknown/invalid locale/platform/timeZone/kind by existing validation (fail-closed), which is the behavior asserted.

## Clinical and architecture review

Not required (test-only change; no signed clinical data, no cross-org sharing, no prescribing, no critical-result workflow change). Security/tenant isolation covered by assertions and devsecops review.

## Findings

- No real bug found in `PatientFlowPresentationService` for the exercised cases. The service fails closed as coded (invalid input -> 422 audited, missing membership -> 403 audited FORBIDDEN, missing context -> 401).
- The service has no version, idempotency-key, role, or date-math inputs; templated cases were mapped to nearest real protections (see Coverage section) and not fabricated.
- Audit outcome for membership denial is `FORBIDDEN` (the deny code), not `DENIED`; tests assert actual behavior.

## Lessons for workers

- For `PatientFlowPresentationService`, membership denial audits the deny code (`FOR
