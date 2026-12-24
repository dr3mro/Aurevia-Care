# START-156 · API: edge-case tests for `ConfigurationService`

PR #1982, tested branch tip 1d43e460bd43cd3944366d5af2bc38147170768f.

Task: START-156

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-156 · API: edge-case tests for `ConfigurationService`

## Summary

- Task: API: edge-case tests for `ConfigurationService` (ADM-01, ARC-02)
- Scope (only): `apps/api/src/test/java/com/aurevia/configuration/ConfigurationServiceEdgeCasesTest.java` (new test class)
- Production code / existing tests / contracts / migrations: unchanged.
- Swarm worker mode: one task only; no tracker/policy/workflow/script/.opencode edits.

## Affected requirements

- ADM-01
- ARC-02

## Risk class

Routine (test-only; no production behavior, contract, migration, or security boundary change).

## Review owner

- Primary: aurevia-code-reviewer / aurevia-coverage-auditor / aurevia-devsecops (see Review verdicts)

## Data changes

None (no migrations, no schema, no runtime data changes).

## Authorization boundaries and audit events

None changed. Tests exercise existing service behavior only: empty key rejected before tx/repo access; max-length/Unicode/UTC-normalized create and Unicode-note approve succeed through existing authorized tenant-admin path and append existing audit events. Wrong-role/cross-tenant deny/not-found paths were already covered by existing tests; no new audit event or boundary was added.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: 389b387d1af54eadd3b84edc7d8225334940eca2

Commands run (from repo root; no full `mvn verify` / no `scripts/check.sh`):

1. `git merge --no-edit origin/main 2>&1 | tail -5`
   - final line: `Already up to date.`

2. `git rev-parse HEAD`
   - final line: `389b387d1af54eadd3b84edc7d8225334940eca2`

3. Baseline: `mvn -f apps/api/pom.xml -Dtest=ConfigurationServiceTest,ConfigurationNegativePathsTest test` (output captured to /tmp/aurevia-orca/config-edge-tests.out)
   - final lines:
     - `[INFO] Tests run: 28, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

4. Targeted tests with new class: `mvn -f apps/api/pom.xml -Dtest=ConfigurationServiceTest,ConfigurationNegativePathsTest,ConfigurationServiceEdgeCasesTest test` (captured to /tmp/aurevia-orca/config-edge-tests2.out)
   - final lines:
     - `[INFO] Running com.aurevia.configuration.ConfigurationServiceEdgeCasesTest`
     - `[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.070 s -- in com.aurevia.configuration.ConfigurationServiceEdgeCasesTest`
     - `[INFO] Tests run: 34, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`
     - `[INFO] Total time:  17.901 s`

5. SpotBugs (after compile, not bare on clean target): `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` (captured to /tmp/aurevia-orca/config-spotbugs.out)
   - final lines: `EXIT:0` (no SpotBugs findings; command exited clean)

6. Re-run after optional code-review fixes (removed unused import, asserted approvedBy): `mvn -f apps/api/pom.xml -Dtest=ConfigurationServiceTest,ConfigurationNegativePathsTest,ConfigurationServiceEdgeCasesTest test` (captured to /tmp/aurevia-orca/config-edge-tests3.out)
   - final lines:
     - `[INFO] Tests run: 34, Failures: 0, Errors: 0, Skipped: 0`
     - `[INFO] BUILD SUCCESS`

Entry-point/test trace: `ConfigurationService.create/approve` (service entry point) -> validation/authorization/repo boundary as in existing tests -> new `ConfigurationServiceEdgeCasesTest` asserts real accepted/rejected outcomes and audit/repo side effects.

## Coverage

New production code: none (test-only change). New/changed source file is test class only.

Coverage command/result (touched configuration service tests): `mvn -f apps/api/pom.xml -Dtest=ConfigurationServiceTest,ConfigurationNegativePathsTest,ConfigurationServiceEdgeCasesTest test` => `Tests run: 34, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`. Worker did not run full JaCoCo `mvn verify` (swarm rule); integrator/Delivery runs full gate.

New test class branches/paths and assertions:

| New test | Input / path exercised | Assertion (fails if wrong) |
|---|---|---|
| `createRejectsEmptyKey` | `validateKey("")` -> pattern mismatch/invalid key branch (before tx) | status 422, code `INVALID_KEY`, `verifyNoInteractions(repository)` (no tx/repo side effects) |
| `createAcceptsMaxLengthValueAndMaxLengthKey` | key length 64 accepted by pattern; value length 4000 accepted (`>4000` guard false); happy create path (authorize, nextVersion, insertEntry, audit) | returned entry key/version/value/status asserted; `appendAudit(..., CONFIG_CREATE, maxKey, SUCCESS)` verified |
| `createAcceptsUnicodeValueWithArabicRtlMarkAndEmoji` | value blank/length checks pass for Arabic+RTL mark+emoji; happy create path | returned value preserved; `insertEntry` called with exact Unicode value; audit SUCCESS verified |
| `approveAcceptsUnicodeNote` | approve happy path with note passed through unchanged | status `approved`, `approvedBy` actor-id, note equals exact Unicode note; `insertApproval(ORG, "entry-id", unicodeNote)` and audit SUCCESS verified |
| `createNormalizesOffsetEffectiveFromToUtcInstant` | `normalizeEffectiveFrom` non-null parse/normalize branch (`Instant.parse(offset).toString()`) | returned effectiveFrom is normalized UTC; `insertEntry` called with normalized UTC; audit SUCCESS verified |
| `createAcceptsMidnightUtcEffectiveFrom` | `normalizeEffectiveFrom` midnight UTC instant accepted/normalized | returned effectiveFrom is midnight UTC; `insertEntry` called with midnight UTC; audit SUCCESS verified |

## Review verdicts

- code-reviewer: GO (1 Optional: verify insertEntry args in max-length test; no Critical/Required)
- coverage-auditor: GO (Optional only: tx non-interaction assertion could be explicit, max-length insertEntry verify symmetry, minor N/A wording; no missing coverage/branch gap)
- devsecops: GO (Optional: tested-revision binding already validated by swarm gate; no PHI/secrets/suppression/isolation issue)
- qa-reviewer: GO (acceptance criteria met; N/A cases honestly documented with exact missing inputs; evidence recorded)

## Clinical and architecture review

Not required (no signed data, cross-organization sharing, patient association, prescribing, or critical-results behavior change; test-only).

## Plan (pre-code, reviewed by plan-reviewer)

1. Inventory existing coverage in `ConfigurationServiceTest` and `ConfigurationNegativePathsTest` against requested cases.
2. Add only missing, real-behavior assertions in new `ConfigurationServiceEdgeCasesTest` using same Mockito + inline `TransactionTemplate` + `TenantContext.set/clear` + real `ActionPolicy` pattern.
3. Record N/A cases where service has no input (idempotency key, stale-version precondition, facility timezone field) with exact missing input name.
4. Run targeted Maven tests + SpotBugs after compile; capture evidence.

### Case inventory (requested -> real input/branch -> status)

| Requested case | Real input/branch in ConfigurationService | Status |
|---|---|---|
| empty input | `validateKey("")` fails pattern (length < 3) -> 422 INVALID_KEY before tx/repo access | Added: `createRejectsEmptyKey` |
| null input | null key/value/effectiveFrom handling already tested (create null key/value; malformed keys null for approve/get/history) | Already covered; no duplicate |
| maximum-length input | value `length()==4000` accepted (guard rejects only >4000); key 64 chars accepted by pattern `[a-z][A-Za-z0-9._:-]{2,63}` | Added: `createAcceptsMaxLengthValueAndMaxLengthKey` |
| Arabic text, RTL marks, emoji in text fields | `value` is only blank/length-checked (Unicode accepted); `note` is passed through unchanged; key is ASCII-patterned identifier (not a text field) | Added: `createAcceptsUnicodeValueWithArabicRtlMarkAndEmoji`, `approveAcceptsUnicodeNote` |
| caller with wrong role | create denies reception; approve/get/history deny reception/privacy_auditor | Already covered in existing tests; no duplicate |
| identifier from another tenant 
