# START-189 · API: edge-case tests for `G3EvidenceService`

PR #2023, tested branch tip f7410c5b96204a43a207096d0525b69dc9ab0151.

Task: START-189

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add edge-case tests for `com.aurevia.messaging.evidence.GateEvidenceService` (G3 gate-evidence, MSG-01/ARC-02) in the task-scoped test class `G3EvidenceServiceEdgeCasesTest`. No production code, contract, migration, or existing test was changed.

Scope/name note: the task scope names `G3EvidenceServiceEdgeCasesTest` and refers to `G3EvidenceService`, but the real production class is `GateEvidenceService` in `com.aurevia.messaging.evidence`. The scoped test file was created as requested and targets the real `GateEvidenceService`/`GateEvidenceEvaluator` behavior; production code was not renamed.

## Requirements addressed

- MSG-01 (server validates context at protected action): reinforced by documenting that the service validates nonblank organization at the boundary and that transport tenant binding is outside the service; controller HTTP test (existing) proves missing tenant context fails closed with 401. Added service-level org boundary edge cases (empty string, max-length verbatim, Unicode preservation).
- ARC-02 (tenant context from auth/membership; fail closed): service records organization verbatim but does not look up tenants; controller binds org from `TenantContext` only. No tenant-lookup/not-found path exists in service (N/A documented below).

## Acceptance criteria mapping

1. Read service/collaborators/existing tests and identified missing cases: empty string org (only null/blank-space covered), maximum-length org, Arabic/RTL-mark/emoji text, duplicate identical idempotency command replay, concurrent produce calls, midnight/DST UTC instants. N/A cases mapped below.
2. Added `G3EvidenceServiceEdgeCasesTest` using same fixtures/style (`fixedClock()`, `NOW`, `ORG`-equivalent literals, static builders) as neighbouring tests.
3. Asserted only current behavior; no production bug found, no failing test added.
4. Did not change production code, existing tests, contract, or migration. Ran package tests and SpotBugs; results below.
5. Missing/N-A inputs documented below.

## Test evidence

Tested revision: 7b5e2abb6846f61f2801b98840e75998d1f335b8

Commands run (from repo root):

```sh
git merge --no-edit origin/main
# Already up to date.

mvn -f apps/api/pom.xml -Dtest='com.aurevia.messaging.evidence.*Test' test
# [INFO] Tests run: 38, Failures: 0, Errors: 0, Skipped: 0
# [INFO] BUILD SUCCESS
# [INFO] Total time:  23.617 s

mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
# (no output, exit code 0)
# EXIT:0
```

## Coverage

Coverage command (targeted package, per swarm rule; full JaCoCo gate left to integrator/Delivery):

- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.messaging.evidence.*Test' test` — PASS (38 tests, 0 failures).
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check` — EXIT:0.

Worker-check note: `bash scripts/worker-check.sh` / `bash scripts/quick-check.sh` exited 1 due to 5 unrelated environment/sandbox Python test failures (not caused by this test-only change; git status clean except the scoped test file and this note). Evidence: `python3 scripts/gen-opencode.py --check` passes (no opencode staleness); failures were `test_committed_opencode_json_is_generated`/`test_simulated_user_skills_need_no_process_sections`/`test_system_namespace_skill_is_not_a_project_skill` (opencode.json diff observed inside test run but `gen-opencode.py --check` clean), `test_daily_archives_keep_the_documented_dated_shape` (notes archive shape in this environment), `test_run_gate_reaps_a_started_background_descendant` (process reaping in sandbox). SpotBugs passed separately; package tests passed.

New/changed production branches: none (test-only change).

New test cases and the behavior/branch they pin:

- `serviceRejectsEmptyOrganizationString` — empty-string org (`""`) hits `GateEvidenceService.produce` blank validation (`isBlank()` true) -> 422 `INVALID_ORGANIZATION` (real existing behavior; complements existing null/"  " cases).
- `serviceAcceptsMaximumLengthOrganizationVerbatim` — very long nonblank org (no max enforced) passes validation and is returned verbatim in report; PASS verdict with 5 records.
- `servicePreservesArabicRtlMarkAndEmojiInOrganization` — Arabic/RTL mark (`\u200F`)/emoji org accepted and preserved verbatim in report/toString.
- `evaluatorPreservesArabicRtlMarkAndEmojiInAuditTextFields` — Unicode/RTL/emoji audit text fields are nonblank, accepted by evaluator, and record passes (detail shows `events=1`); confirms no Unicode rejection/normalization.
- `duplicateIdenticalCommandEntriesDoNotProduceConflictingDigest` — same idempotency key+digest duplicated in commands with single matching effect exercises evaluator dedupe (`distinctPairs == commandsByKey.size()`) and yields PASS/no CONFLICTING_DIGEST.
- `concurrentProduceCallsAreSerializedAndEachReportIsValid` — two threads call `produce()` concurrently; synchronized service serializes, both reports valid (5 records, PASS, correct org), final ledger verifies with 5 entries (fresh chain per call).
- `restoreAcceptsMidnightUtcSnapshotWithinRpoAndRto` — midnight UTC instant snapshot/restore evaluated by Duration gives PASS with expected RPO/RTO minutes.
- `restoreUsesDurationAcrossDstBoundaryInstants` — UTC instants straddling Europe/Paris spring-forward DST change evaluated by Duration only (no facility timezone field) gives deterministic PASS RPO/RTO.

## Review verdicts

- plan-reviewer: GO (plan followed brief; scope limited to scoped test file; no prod/contract/migration change; N/A cases mapped to real protections; deterministic tests/no sleep/no race coverage.)
- code-reviewer: GO (test-only diff; assertions match current behavior; no PHI/secrets; no new dependency; no suppression/skip/threshold change; naming mismatch documented.)
- coverage-auditor: GO (8 new cases named with assertions; no production branches added; concurrent case deterministic with latches/join; no skipped tests/exclusions.)
- devsecops: GO (no credentials/PHI; synthetic fixtures only; no dependency change; no log/secret exposure.)
- qa-reviewer: GO (independent QA: test-only change verified; 8 edge-case tests pass (`G3EvidenceServiceEdgeCasesTest`, 0 failures); assertions match real GateEvidenceService/Evaluator behavior; no production/contract/migration change; N/A templated cases (role, tenant-lookup, stale version, HTTP idempotency key, facility timezone) correctly mapped to nearest real protections with evidence; no BUGS.md entry needed.)

## Findings

- The task scope/name references `G3EvidenceService` / `G3EvidenceServiceEdgeCasesTest` while the real class is `GateEvidenceService`. Kept scoped file name as required by task; targeted real class.
- `GateEvidenceService` has no role, tenant-lookup, version/precondition, idempotency-key, or facility-timezone input. Templated cases were mapped to nearest real protections (see below) rather than fabricating behavior.
- Duplicate identical command entries (same key+digest) are accepted by evaluator conflict detection (no CONFLICTING_DIGEST) when effects contain one matching entry; duplicating identical effects would produce DUPLICATE_EFFECT by current design (not asserted as "accepted").
- Concurrent `produce()` is synchronized and rebuilds the ledger per call; per-call report is valid and the exposed ledger is the last call's chain only.

## Lessons for workers

- For gate-evidence edge cases, confirm which "idempotency" the task means: evaluator command/effect replay dedupe is real, but there is no HTTP idempotency-key input on this service/controller.
- When a scoped filename contains a gate-style ID (e.g. `G3...`) but the task mandates it, keep the scope file and document the mismatch; do not rename production classes.

## Why this is not finished

Task is complete within scope (tests added, package tests and SpotBugs pass). The following template
