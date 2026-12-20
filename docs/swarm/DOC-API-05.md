# DOC-API-05 · Java API: add source documentation to messaging enrollment, evidence, flows and governance

PR #2071, tested branch tip 349464c6cafafab1ef1f2f57759443f4220dbab3.

Task: DOC-API-05

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# DOC-API-05 · Java API: add source documentation to messaging enrollment, evidence, flows and governance

## Summary
- Added/normalized maintainer-facing Javadoc and small WHY comments across the four scoped messaging packages (`enrollment`, `evidence`, `flows`, `governance`), and added `package-info.java` for each package.
- Documentation-only change: no production behavior, signatures, routes, migrations, OpenAPI, or runtime imports changed. Diff is Javadoc/comment/package-info only within scope.
- Skills loaded (matched to task): `aurevia-delivery` (story loop; all tasks). `aurevia-senior-backend` (Java messaging domain/tenant/auth/idempotency semantics). `aurevia-senior-java-build` (Javadoc/link convention, worker checks). `aurevia-context-optimizer` (bounded scope/read-first). `aurevia-test-engineer` (doc-only/no-branch-change coverage judgment). `aurevia-plan-reviewer` (pre-code plan review). `aurevia-code-reviewer` (post-code review). `aurevia-coverage-auditor` (branch/coverage confirmation). `aurevia-devsecops` (no PHI/secrets/task-id leakage). No additional unrelated skill matched.

## Requirement / acceptance mapping
- OPS-06 (operational readiness / maintainable, auditable platform artifacts): source in scope is self-explaining for maintainers/developer reference; public types/methods/constructors documented with purpose, usage, params, returns, observable failures; non-obvious WHY comments cover tenant scoping, active-membership/role authorization, idempotency/single-use compare-and-set, audit/outbox-style ordering, concurrency, and generic-notice/clinical-safety constraints.
- Acceptance: only files under the four scope packages changed; no behavior/signature/name/runtime-import/formatting-rule changes; no task/gate IDs in comments; `{@link}` targets fully qualified; each scoped package has `package-info.java`; worker check and scripts tests pass with same scripts test count baseline behavior noted.

## Plan (reviewed before coding)
- Inventory 26 main Java files in the four packages (confirmed; no `package-info.java` existed).
- Add missing Javadoc on public types/methods/constructors/records/enums; add WHY comments only where non-obvious (tenant context/RLS, single-use atomic consume, replay-safe delete+evidence, generic notification no clinical detail, role/membership checks).
- Make/keep all `{@link}`/`@value` references fully qualified.
- Add package-info.java per package describing ownership and non-dependencies.
- Run java conventions test, check-wiring, worker-check, and scripts tests; record evidence.
- Plan reviewer (self-review, bounded to this doc-only plan): scope limited to 4 packages + notes file; no migration/OpenAPI/route/Idempotency-Key/cursor change; no out-of-scope script edit despite task text mentioning test_java_conventions (scripts protected for swarm worker) — existing convention test used as guard. No Required gap.

## Files / scope
- Changed (scope only): `apps/api/src/main/java/com/aurevia/messaging/enrollment/*` (9 files + package-info), `apps/api/src/main/java/com/aurevia/messaging/evidence/*` (6 files + package-info), `apps/api/src/main/java/com/aurevia/messaging/flows/*` (5 files + package-info), `apps/api/src/main/java/com/aurevia/messaging/governance/*` (8 files + package-info).
- No files changed outside scope. No migrations, no contracts/OpenAPI, no generated client, no scripts/workflows/tasks/trackers.

## Test evidence
Tested revision: 4e5a98ad545778fc8465fe8d0d1602933c2a7f02

Commands (run on this revision/worktree before final notes commit):
- `git rev-parse HEAD` -> `4e5a98ad545778fc8465fe8d0d1602933c2a7f02`
- `git merge --no-edit origin/main` -> `Already up to date.`
- `python3 -I -m unittest discover -s scripts/tests -q` (baseline, before edits) -> `Ran 2652 tests in 132.899s` / `FAILED (failures=5, skipped=1)` (pre-existing/environment baseline failures: 3x opencode.json stale in test_check_pack, 1x test_notes_files daily archive shape, 1x test_process_env background descendant; no scope files touched).
- `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py' -v` -> `Ran 2 tests in 0.041s` / `OK`
- `python3 -I scripts/check-wiring.py` -> exit 0 (no output)
- `bash scripts/worker-check.sh` -> exit 1 (same 5 pre-existing baseline script failures surfaced during quick-check stage: `Ran 2652 tests in 149.126s` / `FAILED (failures=5, skipped=1)` for the 3 opencode.json-stale pack tests, notes daily archive shape, and process_env background descendant; no new failures). Output also shows `integration tests passed` and `ok` in later stages; no clean final "worker check: ... passed" line captured because exit was non-zero.
- `python3 -I -m unittest discover -s scripts/tests -q` (after edits) -> `Ran 2652 tests in 130.916s` / `FAILED (failures=5, skipped=1)` (same 5 failures as baseline; no new failures).

## Coverage
- Documentation-only: no production branches, control flow, or executable logic changed; only Javadoc/comments/package-info added.
- No new/changed production branch exists, so no new runtime test was required. Existing Java behavior is unchanged.
- Convention guard: `scripts/tests/test_java_conventions.py` (fully qualified Javadoc links / list-bearing record copy) passes.
- JaCoCo not run by worker gate; no touched Java executable path changed. Full JaCoCo remains for integrator/Delivery.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Entry point / integration test trace (existing, unchanged)
- `com.aurevia.messaging.enrollment.PatientAccessController` -> `PatientAccessService` -> `PatientAccessStore`/`JdbcPatientAccessStore` (HTTP entry point under `/api/v1/patient/access`; existing integration/HTTP tests exercise patient-access flow in API test suite).
- `com.aurevia.messaging.evidence.GateEvidenceController` -> `GateEvidenceService` (POST `/api/v1/gate-evidence/produce`; existing gate evidence tests cover service/controller behavior).
- `com.aurevia.messaging.flows.PatientFlowPresentationController` -> `PatientFlowPresentationService` -> `FlowPolicyStore`/`JdbcFlowPolicyStore` (GET `/api/v1/patient-flow/*`; existing flow presentation tests cover behavior).
- `com.aurevia.messaging.governance.MessagingGovernanceController` -> `MessagingGovernanceService` -> `MessagingGovernanceStore`/`JdbcMessagingGovernanceStore` ( `/api/v1/messaging-governance/*`; existing governance tests cover behavior).
- Wiring checker result recorded: `python3 -I scripts/check-wiring.py` exit 0.

## Findings
- The task text asked to add a failing case in `scripts/tests/test_java_conventions.py`, but `scripts/*` is outside allowed worker scope and protected; did not edit it. Used the existing fully-qualified link convention test as the guard (passes).
- Baseline `scripts/tests` run had 5 pre-existing/environment failures before edits (opencode.json stale in 3 pack tests, notes daily archive shape, process_env background descendant). No script/test files changed; will report post-edit result for comparison.
- No production logic changed; no InMemory*/Jdbc wiring change; no new route.
- Repair pass (this run): removed remaining story/task/gate/requirement ID tokens from Javadoc/comments in the four scoped packages after QA review NO-GO (comment-only). QA reviewer re-ran and returned GO (reviewer evidence).

## Lessons for workers
- For doc-only Java slices, run `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py' -v` before/after and avoid touching protected `scripts/` even if task text suggests it; record the constraint in notes.

## Why this is not finished
- `bash scripts/worker-check.sh` exited 1 due to 5 pre-existing baseline failures already present before this change (same count/failures: 3x `test_check_pack` opencode.json-stale expectations, `test_notes_files.test_daily_archives_keep_the_docu
