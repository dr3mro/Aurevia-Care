# START-155 · API: edge-case tests for `StaffInvitationService`

PR #1983, tested branch tip 7e4c91654ff305bfc16ba0f53d84d1a14fa9d47d.

Task: START-155

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-155 · API: edge-case tests for `StaffInvitationService`

## Summary
- Added new edge-case unit test class `StaffInvitationServiceEdgeCasesTest` for `StaffInvitationService` (IAM-02/ARC-02), covering missing input/Unicode/tenant-concealment/token-boundary cases using existing Mockito + TransactionTemplate + TenantContext + fixed UTC clock fixtures.
- No production code, existing tests, contracts, or migrations changed.

## Affected requirements
- `IAM-02` (invite/deactivate staff, bounded roles, membership/permission enforcement behavior preserved)
- `ARC-02` (tenant-scoped concealment decision preserved; mock tests do not claim RLS proof)

## Risk class
- Routine (test-only, scoped to one new test file).

## Review owner
- Primary agent (orca) with subagent reviews: plan-reviewer, code-reviewer, coverage-auditor, devsecops.

## Data changes
- none

## Authorization boundaries and audit events
- No code changes. Tests assert existing behavior: invalid inputs rejected before writes; list/revoke success/denial outcomes audited as in service; unknown/cross-tenant revoke concealed as 404 NOT_FOUND with NOT_FOUND audit; unusable tokens remain concealed (existing tests).

## Migration and rollout considerations
- none

## Test evidence
Tested revision: 389b387d1af54eadd3b84edc7d8225334940eca2

Command (targeted tests):
```sh
mvn -f apps/api/pom.xml -Dtest='StaffInvitationServiceEdgeCasesTest,StaffInvitationServiceTest' test
```
Final lines:
```
[INFO] Tests run: 35, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  21.086 s
[INFO] Finished at: 2026-12-15T07:24:02Z
```

Command (compile-aware SpotBugs):
```sh
mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile test-compile spotbugs:check
```
Final lines:
```
[INFO] BugInstance size is 0
[INFO] Error size is 0
[INFO] No errors/warnings found
[INFO] BUILD SUCCESS
[INFO] Total time:  42.380 s
[INFO] Finished at: 2026-12-15T07:24:52Z
```

Final targeted rerun after optional comment/assertion tweaks:
```
[INFO] Tests run: 35, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  21.332 s
```

## Coverage
No production code changed (new test file only). New/edge branches/cases exercised by the new test (mapped to `StaffInvitationService` behavior):
- `create` subject validation rejects empty string (`""`) -> 422 `INVALID_SUBJECT`, no store write: `createRejectsEmptySubject`.
- `create` subject validation rejects Arabic script -> 422 `INVALID_SUBJECT`: `createRejectsArabicSubject`.
- `create` subject validation rejects emoji -> 422 `INVALID_SUBJECT`: `createRejectsEmojiSubject`.
- `create` accepts 64-char subject boundary (Subject pattern pass) and completes success path: `createAcceptsMaxLengthSubject` (asserts subject + audit SUCCESS).
- `create` accepts 200-char displayName boundary: `createAcceptsMaxLengthDisplayName` (asserts store.insert called with displayName).
- `create` rejects empty displayName (`""`) -> 422 `INVALID_DISPLAY_NAME`: `createRejectsEmptyDisplayName`.
- `create` accepts Arabic displayName (Unicode pass): `createAcceptsArabicDisplayName`.
- `create` accepts RTL mark displayName (`\u200F`) (Unicode pass): `createAcceptsDisplayNameWithRtlMark` (asserts subject + store.insert).
- `create` accepts emoji displayName (Unicode pass): `createAcceptsDisplayNameWithEmoji` (asserts subject + store.insert).
- `create` accepts min TTL boundary 60s (guard pass) and computes expiry: `createAcceptsMinTtlBoundary`.
- `create` accepts max TTL boundary 86400s (guard pass) and computes expiry: `createAcceptsMaxTtlBoundary`.
- `listPending` success path with tenant-scoped store returning empty list -> returns empty, audits SUCCESS: `listPendingReturnsEmptyWhenTenantScopedStoreReturnsNoRows` (mock proves service decision only; RLS isolation proven by real-DB integration tests).
- `revoke` store returns empty (unknown/cross-tenant id concealed) -> 404 `NOT_FOUND`, audits NOT_FOUND: `revokeConcealsUnknownOrCrossTenantIdentifierAsNotFound` (mock proves concealment decision only; real-DB isolation enforced by store/RLS and proven by real-PostgreSQL integration/store tests).
- `accept` accepts min-length 8-char valid token pattern and consumes: `acceptAcceptsMinLengthToken`.
- `accept` accepts max-length 128-char valid token pattern and consumes: `acceptAcceptsMaxLengthToken`.
- `accept` rejects emoji/non-ASCII token (pattern fail) -> 422 `INVALID_TOKEN`, no store lookup: `acceptRejectsEmojiToken`.

Coverage command result (touched area): targeted service tests above passed (35/35). Full JaCoCo gate not run by worker (per AGENTS.md worker rule); integrator/Delivery runs full gate.

## Clinical and architecture review
- none (test-only; no clinical workflow or architecture change). Tenant concealment/RLS proof caveat recorded.

## Review verdicts
- plan-reviewer: GO (re-review after fixing 3 Required gaps: mock/RLS wording+citation, in-scope N/A rationale, TTL 60/86400 boundaries)
- code-reviewer: GO (1 Optional fixed: tightened revoke cross-tenant RLS citation to not overclaim integration test scope)
- coverage-auditor: GO (optional suggestions noted: return-value assertions added for RTL/emoji displayName tests; opposite-boundary reject cases already covered by existing tests/pattern and not required)
- devsecops: GO
- qa-reviewer: GO

## Findings
- Existing `StaffInvitationServiceTest` already covers: invalid subject null/"Bad", displayName null/blank/too-long, facility/roles/ttl invalid, wrong-role/denied for create/list/revoke, duplicate subject + DuplicateKeyException race, token invalid null/short, unusable token concealed as 409 `INVITATION_UNAVAILABLE`, and success paths.
- Service has no version, idempotency-key, or timezone/date input; those story-list cases are N/A and are not fabricated (recorded in test Javadoc and here).
- Mock-backed empty-store tests prove service concealment/pass-through decisions only, not PostgreSQL FORCE RLS. Real-DB wrong-tenant token acceptance concealment is evidenced by `StaffInvitationIntegrationTest#expiredRevokedReusedAndWrongTenantTokensAreRejected`; store/RLS integration tests provide real-DB isolation evidence for store lookups.
- Applied optional review fixes: tightened revoke Javadoc citation (no overclaim) and added return-subject assertions for RTL/emoji displayName acceptance tests.

## Lessons for workers
- For edge-case stories, inventory the service's actual inputs first: `StaffInvitationService` has no version/idempotency/timezone field, so the nearest real protections (duplicate subject, DB DuplicateKeyException, atomic single-use accept, TTL bounds) are the correct mapping — do not invent inputs.
- When a mock returns empty to model cross-tenant invisibility, say "service concealment decision only; RLS proven by real-DB integration test" to satisfy the physician/security review bar.

## Why this is not finished
- none
