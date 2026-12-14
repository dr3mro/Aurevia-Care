# START-146 · API: edge-case tests for `TemplateService`

PR #1971, tested branch tip 6590a217c23a40fd74ac1d0c194ffff9c899c3f6.

Task: START-146

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-146 - API: edge-case tests for `TemplateService`

## Scope
- `apps/api/src/test/java/com/aurevia/clinical/templates/TemplateServiceEdgeCasesTest.java` (new, test-only; no production code, no contract, no migration)

## Requirements
- CLN-06 (task requirement; follow-up/clinical workflow safety depends on trustworthy template foundations)
- ARC-02 (tenant isolation / fail closed; cross-tenant identifiers concealed as not found)
- CLN-04 domain behavior under test: TemplateService validation/approval/save semantics (test-only).

## Plan
- Read `TemplateService` + template types + existing template tests to inventory gaps.
- Added `TemplateServiceEdgeCasesTest` (JUnit 5, InMemoryTemplateStore, same fixture style as existing tests).
- Asserted only current behavior. No production code changed.
- Mapped requested cases to real inputs/behavior; N/A inputs named explicitly.

## Test evidence
Tested revision: 2838f4bba8db99b318e069fc0d7ef26ddbab289e

Commands run (this worktree, based on tested revision):
- `git merge --no-edit origin/main` (already up to date)
- `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.clinical.templates.*Test' test`
  Final lines:
  ```
  [INFO] Tests run: 48, Failures: 0, Errors: 0, Skipped: 0 (re-run after comment/assertion fix: same result)
  [INFO] BUILD SUCCESS
  ```
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  Final line: `EXIT:0` (no SpotBugs findings; compile completed then spotbugs:check passed)
- `python3 -I -m unittest discover -s scripts/tests`
  Final lines:
  ```
  Ran 2652 tests in 163.082s
  FAILED (failures=5, skipped=1)
  ```
  Failures are unrelated to this test-only Java change and match worker-environment/pre-existing issues: 3x `test_check_pack` opencode.json stale assertions fail in this worktree because `.opencode/opencode.json` is skip-worktree (`S`) while `python3 -I scripts/gen-opencode.py --check` and `python3 -I scripts/check-pack.py` both pass (EXIT:0, "Delivery tooling validated: 39 agents, 39 skills"); 1x `test_daily_archives_keep_the_documented_dated_shape` (unrelated notes/archive expectation); 1x `test_run_gate_reaps_a_started_background_descendant` (environment process-reap flake). No script files changed.

## Coverage
No production code changed (test-only). New test class exercises existing TemplateService branches/guards; each requested edge case is mapped to a named test.

| Requested case | Real behavior / mapping | Test |
|---|---|---|
| Empty/null/maximum-length input (dictionary key) | null/empty/blank/"a"/bad regex/65-char -> 422 INVALID_DICTIONARY_KEY; 63-char accepted boundary; 64-char rejected by regex | `defineDictionaryRejectsNullEmptyBlankAndInvalidKeys`, `dictionaryKeyBoundaryAndNullFieldPropertiesAreRejected` |
| Empty/null input (entries) | null/empty/blank element/null element/duplicate -> 422 INVALID_ENTRIES | `defineDictionaryRejectsNullEmptyBlankAndDuplicateEntries` |
| Empty/null input (defineVersion fields/props) | null kind -> 422 INVALID_KIND; null/empty fields -> 422 INVALID_FIELDS; blank/null key/label/null type -> 422 INVALID_FIELD_*/; duplicate key -> 422 DUPLICATE_FIELD; blank/unknown dictionary ref -> 422 INVALID_DICTIONARY_REF/UNKNOWN_DICTIONARY | `defineVersionRejectsMissingKindFieldsAndInvalidFieldDefinitions`, `dictionaryKeyBoundaryAndNullFieldPropertiesAreRejected` |
| Empty/null note | validate(null) -> 422 INVALID_NOTE; saveNote null/blank noteId and null note already covered by existing `TemplatePersistenceTest.saveNoteRejectsInvalidInputsAndUnauthorizedCallers` (not duplicated) | `validateRejectsNullNoteAndReportsUnknownFields` |
| Arabic/RTL mark/emoji in text fields | Accepted in FREE_TEXT values (Arabic/RTL \u200F/emoji) and saved as-is (real behavior) | `unicodeArabicRtlMarkAndEmojiAreAcceptedInTextValues` |
| Arabic/emoji in dictionary entries | Accepted (entries only non-blank/unique) | `unicodeIsAcceptedInDictionaryEntriesButArabicDictionaryKeyIsRejected` |
| Arabic dictionary key | Rejected by ASCII regex -> 422 INVALID_DICTIONARY_KEY (real behavior) | `unicodeIsAcceptedInDictionaryEntriesButArabicDictionaryKeyIsRejected` |
| Wrong role | clinician cannot define/approve; admin cannot approve; clinician cannot auditTrail -> 403 FORBIDDEN | `wrongRoleIsDeniedButActiveNonPrivilegedRoleMayRead` |
| No active membership | empty roles -> 403 FORBIDDEN "no active membership" for define/approve/defineVersion/approveVersion/save/audit/read (fail closed) | `noActiveMembershipIsDeniedAcrossProtectedActions` |
| Read allowed for active non-privileged role | clinician (active, non-governance/admin) can read dictionary/effective/history/savedNote | `wrongRoleIsDeniedButActiveNonPrivilegedRoleMayRead` |
| Cross-tenant identifier looks not found (ARC-02) | org B reads org A dictionary/approve/version/history/effective/savedNote/validate/save -> 404 NOT_FOUND (concealed) | `crossTenantIdentifiersLookNotFound` |
| Stale version (N/A) | No version precondition/If-Match token exists. Nearest real conflicts: approve already-approved dictionary -> 409 CONFLICT; approve already-approved version covered by existing test; unknown version on validate/approve -> 404 NOT_FOUND | `staleVersionAndIdempotencyInputsAreNotApplicableButRealConflictsAreEnforced` |
| Same idempotency key twice (N/A) | No idempotency-key parameter exists. Nearest real protections: duplicate dictionary key -> 409 CONFLICT; same noteId saved twice overwrites (last write wins, current behavior) | `staleVersionAndIdempotencyInputsAreNotApplicableButRealConflictsAreEnforced`, `sameNoteIdSavedTwiceOverwritesCurrentBehavior` |
| Same idempotency key at the same time (N/A) | No idempotency-key parameter exists. Nearest real atomic protection: concurrent defineVersion allocates distinct versions (InMemoryTemplateStore.compute atomic). Dictionary define is not atomic (check-then-act) so no concurrent-dictionary assertion made. | `concurrentDefineVersionAllocatesDistinctVersions` |
| Midnight/DST/facility time zones (N/A) | No timezone/Instant field; DATE uses LocalDate.parse only. DST calendar date 2026-03-29 accepted; midnight/offset/Z datetime strings rejected as format:lmp; leap day 2024-02-29 accepted, 2023-02-29 rejected | `dateValidationUsesIsoLocalDateOnlyWithoutTimezoneSupport`, `dateBoundaryAcceptsLeapDayAndRejectsInvalidCalendarDate` |
| Unapproved dictionary blocks approval | approveVersion with unapproved CODE dictionary -> 422 DICTIONARY_NOT_APPROVED | `approveVersionRequiresApprovedDictionaryAndMissingFamilyIsNotFound` |
| Missing family/history/effective | empty family -> 404 NOT_FOUND | `approveVersionRequiresApprovedDictionaryAndMissingFamilyIsNotFound` |

Coverage command/result: `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.clinical.templates.*Test' test` -> BUILD SUCCESS, 48 tests, 0 failures. (Worker cannot run full JaCoCo gate; full verify is integrator/Delivery.)

## Review verdicts
- plan-reviewer: GO (re-review after gaps addressed: no concurrent dictionary atomicity claim; boundary/null cases added; evidence/doubts recorded).
- code-reviewer: GO (optional: clarified requirement traceability in notes; kept concurrency caveat as in-memory-only)
- coverage-auditor: GO (re-review after adding explicit active wrong-role saveNote denial; notes ## Coverage present).
- devsecops: GO
- qa-reviewer: GO (independent review: real TemplateService entry points exercised; assertions match current behavior; N/A stale-version/idempotency/timezone inputs not fabricated and mapped to real protections; cross-tenant in-memory check noted as concealment-only, not PostgreSQL FORCE RLS).

## Findings
- Plan-reviewer (NO-GO, addressed): (1) did not assert concurrent dictionary definition atomicity because TemplateService.defineDictionary is check-then-act while addVersion is atomic; concurrent test limited to defineVersion with latches. (2) adde
