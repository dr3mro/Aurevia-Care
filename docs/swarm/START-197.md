# START-197 · API: edge-case tests for `ClinicalDictionaryService`

PR #2031, tested branch tip 6fd9d07a2abafbd46d27cef68280d876e8297012.

Task: START-197

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Added edge-case tests for `ClinicalDictionaryService` (ADM-01/ARC-02) in a new scoped test class. No production code, existing tests, contracts, or migrations changed.

## Affected requirements

- ADM-01
- ARC-02

## Risk class

Routine (test-only, single class, no production behavior change).

## Review owner

senior-backend / test-engineer (per brief).

## Data changes

none

## Authorization boundaries and audit events

none (no production code changed). The test documents that role/tenant isolation are not service inputs for `ClinicalDictionaryService`; enforcement is at controller/DurableVersionStore/config layers.

## Migration and rollout considerations

none

## Test evidence

Tested revision: 3952586cee94019b6dcef1eed3927111190b34a6

Commands run (from /__w/Aurevia-Care/Aurevia-Care):

1. `git merge --no-edit origin/main`
   Final line: `Already up to date.`

2. `mvn -f apps/api/pom.xml -Dtest='ClinicalDictionaryServiceEdgeCasesTest,ClinicalDictionaryTest,CatalogCodeValidationTest' test`
   Final lines:
   `[INFO] Tests run: 21, Failures: 0, Errors: 0, Skipped: 0`
   `[INFO] BUILD SUCCESS`
   `[INFO] Total time:  28.904 s`

3. `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` (compile-first per backend skill)
   Final line: `EXIT:0` (no SpotBugs findings; command exited 0)

4. After plan-reviewer-required fix (added `assertNull` for draft effective on max-length key), reran:
   `mvn -f apps/api/pom.xml -Dtest='ClinicalDictionaryServiceEdgeCasesTest,ClinicalDictionaryTest,CatalogCodeValidationTest' test`
   Final lines:
   `[INFO] Tests run: 21, Failures: 0, Errors: 0, Skipped: 0`
   `[INFO] BUILD SUCCESS`
   `[INFO] Total time:  24.714 s`

## Coverage

Scope is test-only (no production lines/branches changed). New test class: `apps/api/src/test/java/com/aurevia/catalog/dictionary/ClinicalDictionaryServiceEdgeCasesTest.java`.

New test cases and the real behavior/input they cover:
- `defineRejectsEmptyKey` -> covers empty-string key branch in `VersionStore.requireKey` (`key == null || !KEY.matcher(key).matches()`; empty string fails pattern) via `ClinicalDictionaryService.define`; asserts IAE "invalid catalogue key".
- `defineAcceptsMaxLengthKey` -> covers max-length key boundary accepted by key pattern (32 chars = `[a-z][a-z0-9_]{1,31}` upper bound); asserts version allocated, history recorded, draft not effective.
- `defineRejectsNullEntry` -> covers null-element branch in `VersionStore.requireEntries` (`entry == null`) via `ClinicalDictionaryService.define`; asserts IAE "entry must not be null".
- `defineRejectsEmptyAuthor` -> covers empty-string author blank guard in `VersionStore.requireEntries`; asserts IAE "author is required".
- `definePreservesUnicodeArabicRtlAndEmoji` -> covers real pass-through/preservation behavior (no normalization/transliteration) for Unicode Arabic text, RTL mark (`\u200F`), and emoji in `LocalizedText.text/languageTag`, author, approver, and approval note through define/approve/history.
- `approveRejectsEmptyApprover` -> covers empty-string approver branch in `Approval` constructor validation; asserts IAE "approver is required".
- `approveRejectsEmptyApprovedAt` -> covers empty-string approvedAt branch in `Approval` constructor validation; asserts IAE "approvedAt is required".
- `approvePreservesDstOffsetAndMidnightApprovedAtVerbatim` -> covers opaque-string preservation for approvedAt (no timezone parsing/manipulation) with DST-offset `2026-03-29T01:30:00+02:00` and midnight UTC `2026-11-20T00:00:00Z`; asserts values preserved on returned version and history.

No JaCoCo run for this test-only change (worker rule: do not run full verify; full gate run by integrator/Delivery). No production branches added.

## Review verdicts

- plan-reviewer: GO (after fixing Required gaps: concrete max-key assertions including draft-not-effective; explicit DST+midnight assertions; SpotBugs compile-first command recorded; existing-file handling noted)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Skill loading evidence

- `aurevia-delivery` — matched: task workflow/loop for START-197.
- `aurevia-senior-backend` — matched: Java service/domain edge-case behavior in `ClinicalDictionaryService`.
- `aurevia-senior-java-build` — matched: targeted Maven test + SpotBugs gate commands.
- `aurevia-context-optimizer` — matched: bounded read of service/tests/spec IDs.
- `aurevia-test-engineer` — matched: edge-case test selection and coverage mapping.
- `aurevia-plan-reviewer` — matched: pre-code plan review requested by brief/AGENTS.
- `aurevia-code-reviewer` — matched: post-code review requested by brief/AGENTS.
- `aurevia-coverage-auditor` — matched: coverage/branch-mapping review requested by brief/AGENTS.
- `aurevia-devsecops` — matched: security review requested by brief/AGENTS.

## Findings

- Confirmed `apps/api/src/test/java/com/aurevia/catalog/dictionary/ClinicalDictionaryServiceEdgeCasesTest.java` did not exist before this change (only `CatalogCodeValidationTest.java` present in that package); created it.
- Real service inputs inspected (`ClinicalDictionaryService`/`VersionStore`/`Approval`/`LocalizedText`/`DictionaryField`): key, entries, author, version number, approval (approver/approvedAt/note). No role, tenant id, idempotency key, version-precondition token, or date/timezone parsing exists in this kernel.
- Existing tests already covered: null/bad key, null/blank-space author, null/empty entries, duplicate codes, null approval, unknown version, already-approved, approver==author, bad key on approve/effective/history, null/blank localized text, Arabic label history preservation (IT), catalog code validation boundaries.
- Template case mapping (not fabricated as tests; no real service input):
  - Wrong role / other-tenant identifier: N/A — `ClinicalDictionaryService` has no role/tenant/patient identity input. Tenant/RLS/actor enforcement is in controller + DurableVersionStore/configuration boundary (outside service scope). No "looks like not found" contract exists at this layer.
  - Stale version: N/A as precondition token — no If-Match/version token input. Nearest real protections already tested: unknown version -> IAE "unknown version"; already approved -> ISE "version already approved".
  - Same idempotency key sent twice / concurrently: N/A — no idempotency key input. `define` intentionally allocates a new version per call (existing monotonic test proves distinct versions). In-memory `VersionStore` is not thread-safe, so a concurrent test would be artificial.
  - Dates at midnight / DST changes / different facility time zones: no date parsing/timezone field; `approvedAt` is an opaque string. Mapped to real behavior by asserting DST-offset and midnight strings are preserved verbatim (test 8).
  - Empty/null/max-length: covered where real (empty key/author/approver/approvedAt, null entry, max-length key). Null key/author/approval/entries already covered by existing tests; no max-length constraint exists for text/author/approvedAt/note, so no max-length test was fabricated for them.

## Lessons for workers

- For `ClinicalDictionaryService` edge-case tasks, inventory real inputs first: it has no tenant/role/idempotency/timezone parsing. Map templated cases to existing guards (blank/pattern, unknown version, already approved) or mark N/A with the exact missing input instead of writing fake tests.
- When adding a max-length key test for `VersionStore`, also assert the draft is not effective (`assertNull(svc.effective(key))`) to prove no accidental approval side effect.

## Why this is not finished

No blocking production bug found. The templated cases listed as N/A above are not implemented in `ClinicalDictionaryService` by design (no such inputs exist); they are not missing behavior of this class. If product requires tenant/role/idempote
