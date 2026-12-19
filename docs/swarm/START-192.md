# START-192 · API: edge-case tests for `DiagnosisCatalogService`

PR #2024, tested branch tip 241944312609637a190d5d2e551c092a2a30dee1.

Task: START-192

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Add `DiagnosisCatalogServiceEdgeCasesTest` covering real edge-case behavior of `DiagnosisCatalogService` (ADM-01, ARC-02). No production code changed. Cases with no service input (role, tenant, idempotency key, version-precondition token, timezone-aware datetime) are mapped to nearest real protections or recorded as N/A.

## Affected requirements
- ADM-01 (clinical/market policy versioning/catalog governance surface exercised through diagnosis catalog version/approval behavior)
- ARC-02 (tenant isolation noted as N/A at in-memory service layer; DB/RLS/ConfigurationService owns isolation)

## Risk class
Routine (test-only, single new test file, no production behavior change).

## Review owner
plan-reviewer (plan), code-reviewer, coverage-auditor, devsecops.

## Data changes
None. No migration, no backfill, no schema/lock/volume impact.

## Authorization boundaries and audit events
None changed. The in-memory `DiagnosisCatalogService`/`VersionStore` has no role, tenant, or audit inputs; authorization/tenant isolation/audit are enforced by controller/policy/DB layers (outside this test scope).

## Migration and rollout considerations
None.

## Test evidence
Tested revision: f6620ce627bfdca73c8f18214e83d822de8fd8f8

Commands run (from repo root):
- `git merge --no-edit origin/main` -> `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest=DiagnosisCatalogServiceEdgeCasesTest,CatalogCodeValidationTest -Dsurefire.failIfNoSpecifiedTests=false test` -> `Tests run: 10, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  20.305 s`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.catalog.dictionary.*Test' -Dsurefire.failIfNoSpecifiedTests=false test` -> `Tests run: 10, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / `Total time:  30.752 s`
- `mvn -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile test-compile spotbugs:check` -> `BugInstance size is 0` / `Error size is 0` / `No errors/warnings found` / `BUILD SUCCESS` / `Total time:  52.925 s`
- `python3 -I -m unittest discover -s scripts/tests -q` -> `Ran 2652 tests in 121.082s` / `FAILED (failures=5, skipped=1)`. Failures are unrelated to this test-only change (no scripts/.opencode/workflows touched): `test_committed_opencode_json_is_generated` (opencode.json stale vs generator - forbidden for worker to edit), `test_simulated_user_skills_need_no_process_sections` and `test_system_namespace_skill_is_not_a_project_skill` (same stale opencode.json), `test_daily_archives_keep_the_documented_dated_shape` (archive shape in this checkout), `test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup; environment/process flake). None caused by the new test file.

Entry point to test trace:
- `DiagnosisCatalogService` public API (`define/approve/effective/search/history`) exercised directly via in-memory constructor in `DiagnosisCatalogServiceEdgeCasesTest`.

No full `mvn verify` / `scripts/check.sh` run (worker rule).

## Coverage
No production code changed (test-only). No new production branches.

New test assertions (all in `DiagnosisCatalogServiceEdgeCasesTest`):
- `maxLengthKeyAcceptedAndInvalidKeysRejected`: max-length key (32 chars) accepted through define/effective/search; null key rejected (`IllegalArgumentException`, "invalid catalogue key"); empty key rejected; 33-char key rejected; `effective(null)` and `search(null, "R51")` rejected.
- `arabicRtlMarkAndEmojiPreservedAndSearchable`: Arabic + RTL mark (U+200F) + emoji preserved exactly in stored `LocalizedText`; search by Arabic fragment and by emoji returns expected entry.
- `repeatedDefineAllocatesNewVersionWithoutIdempotencyKey`: repeated define allocates versions 1 then 2 (non-idempotent, no idempotency key input); history size 2; effective remains null.
- `approvalTimestampIsOpaqueAndPreservesMidnightDstAndFacilityOffset`: midnight UTC, DST offset (+03:00), facility-local offset (-04:00) `approvedAt` strings accepted and preserved as-is; effective version points at latest preserved timestamp.

Existing coverage referenced for omitted null/empty/invalid cases (not duplicated): `DiagnosisCatalogTest.defineApproveAndEffectiveFollowTheSameVersionRules`, `DiagnosisCatalogTest.searchOnlyReadsTheEffectiveApprovedVersion`, `CatalogCodeValidationTest`.

## Clinical and architecture review
Not required (no signed data, no cross-org sharing, no patient association, no prescribing, no critical results). Architecture note: ARC-02 tenant isolation is not implemented in the in-memory service kernel; see N/A mapping.

## Review verdicts
- plan-reviewer: GO (after fixing required gaps: explicit null-key rejection; max-length key exercised through define/effective/search)
- code-reviewer: GO
- coverage-auditor: GO (optional unused import removed after review; targeted test rerun passed)
- devsecops: GO
- qa-reviewer: GO (test-only change; edge cases exercise real DiagnosisCatalogService public API; N/A cases mapped to nearest real protections with no fabricated behavior; pre-existing reachability gap of service noted in AUD-20261121-16 is out of scope and not claimed done)

## Findings
- Service inputs inventoried (no production change): `DiagnosisCatalogService` exposes `define(key,codes,author)`, `approve(key,version,approval)`, `effective(key)`, `history(key)`, `search(key,query)`. No role parameter, no tenant identifier, no idempotency key, no version precondition token, no date/time field, no concurrency contract.
- Requested case mapping (AGENTS templated edge-case rule):
  - Empty/null/maximum-length input: REAL for key boundaries. Added max-length (32) accepted through define/effective/search; null/empty/overlong key rejected. Other null/empty cases already covered by `DiagnosisCatalogTest` and `CatalogCodeValidationTest` (named above).
  - Arabic text, RTL marks, emoji in text fields: REAL. Asserted preservation and searchability; stored code points unchanged.
  - Caller with wrong role: N/A (no role parameter/auth check in service; role is controller/policy layer). No test fabricated.
  - Identifier from another tenant (must look like not found): N/A (no tenant parameter in in-memory kernel; ARC-02 isolation is DB/RLS/ConfigurationService layer). Nearest real behavior: unknown key returns null/empty (`effective`/`search`) already covered by `DiagnosisCatalogTest.searchOnlyReadsTheEffectiveApprovedVersion` and `defineApproveAndEffectiveFollowTheSameVersionRules`.
  - Stale version: N/A as concurrency/version-precondition token (no such input). Nearest real protections: unknown version IAE and already-approved ISE already covered by `DiagnosisCatalogTest.defineApproveAndEffectiveFollowTheSameVersionRules`.
  - Same idempotency key twice and at the same time: N/A (no idempotency key; no thread-safety contract). Nearest real behaviors: duplicate entry code rejected (covered by existing tests), repeated define allocates next version (asserted here as non-idempotent real behavior). Concurrent same-time call not asserted (would be nondeterministic/fabricated).
  - Midnight/DST/facility time zones: N/A as timezone-aware logic (no date/time field). Nearest real behavior: `Approval.approvedAt` is opaque non-blank string; midnight UTC, DST offset, and facility-local offset strings accepted and preserved as-is (asserted).
- No bugs found; no production code changed.

## Lessons for workers
- For templated edge-case stories on domain services, inventory the real inputs first: if role/tenant/idempotency/version-token/timezone are absent, map each to the nearest real protection and record N/A explicitly rather than fabricating a green test.

## Why this is not finished
Not applicable. Task completed within scope (test-only). No production bug found.
