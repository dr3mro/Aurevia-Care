# START-59 · API: negative-path and tenant-isolation tests for the package `prescription`

PR #1873, tested branch tip c13af4abaca9d312cd1ab2c62e51c3680dd274ce.

Task: START-59

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-59 — API negative-path and tenant-isolation tests for `prescription`

Tested revision: 46c5aff47d16905e9bd2b17cb448855f1c2a8eaa

## Summary

Test-first coverage of the prescription-draft API's refusal paths at the HTTP boundary: bad input, wrong role, foreign-tenant identifier and stale write. One new test-only file; no production code, existing test, contract, migration or dependency change.

## Affected requirements

RX-01, ARC-02.

## Risk class

Cross-boundary/safety-critical: authorization and tenant isolation at the prescribing boundary. Synthetic fixtures only.

## Skills loaded

- aurevia-delivery — every story.
- aurevia-context-optimizer — compact source/evidence map for a cross-boundary test.
- aurevia-senior-backend — Java/Spring HTTP harness and SpotBugs.
- aurevia-senior-java-build — targeted Maven invocation and coverage tooling.
- aurevia-test-engineer — red tests and branch map.
- aurevia-plan-reviewer — pre-code plan gate.
- aurevia-code-reviewer — post-code review gate.
- aurevia-coverage-auditor — post-code branch/coverage gate.
- aurevia-devsecops — defensive security review gate.

No additional skill matched beyond those named in the brief.

## Data changes

None. The test drops and recreates its own synthetic PostgreSQL database and uses the existing forced-RLS tables; no migration, backfill, lock or volume change.

## Authorization boundaries and audit events

Existing boundaries only: role matrix `PrescriptionActions.allows`, database membership/role fold in `PrescriptionService.authorize`, forced RLS on `prescription_draft`, and the committed DENIED audit append in `PrescriptionService.execute`.

## Migration and rollout considerations

None. No route, contract, OpenAPI, client, migration or configuration change.

## Test evidence

Tool evidence: exact commands run from the repository root on branch `swarm/START-59-1801`. Captured logs are under `/tmp/aurevia-orca-start59/` only; no scratch file was written into the worktree.

- `git merge --no-edit origin/main` → `Already up to date.`; working tree had no tracked modification before the new test file.
- First targeted run (red, assertion-scope defect in the new test): `AUREVIA_PG_ADMIN=postgres mvn -B -f apps/api/pom.xml -Pno-security -Dgroups=integration -Dtest=PrescriptionNegativePathsTest test` → exit 1, `Tests run: 8, Failures: 1, Errors: 0, Skipped: 0`, `PrescriptionNegativePathsTest.staleVersionReplayIsRefusedWithoutASecondMutation:503 expected: <true> but was: <false>`. Cause: the assertion looked for `/override` inside the nested `/draft` projection instead of the `DraftView`. Fixed in the test only; no production code changed.
- Green: same command → exit 0, `[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0`, `[INFO] BUILD SUCCESS`. Surefire report `TEST-com.aurevia.prescription.PrescriptionNegativePathsTest.xml`: `tests="8" errors="0" skipped="0" failures="0" flakes="0"` (non-vacuous: one class, eight methods).
- Final rerun after the reviewers' Optional hardening (structural 404-envelope assertion and reuse of the `send` helper for keyed POSTs): same command → exit 0, `[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 10.66 s`, `[INFO] BUILD SUCCESS`. Primary-agent read of the XML: `<testsuite ... name="com.aurevia.prescription.PrescriptionNegativePathsTest" time="10.66" tests="8" errors="0" skipped="0" failures="0" flakes="0">`.
- Sensitivity proof (no production mutation): temporarily replaced the `{}` expected code with `RED_PROOF_NOT_THE_REAL_CODE` and reran → exit 1, `expected: <RED_PROOF_NOT_THE_REAL_CODE> but was: <INVALID_PATIENTID>` at `PrescriptionNegativePathsTest.java:368`. Restored the exact expectation and reran → exit 0, `Tests run: 8, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`.
- `mvn -q -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check` → exit 0, no findings (0). Compiled first, so not vacuously green.
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests test-compile spotbugs:check` → exit 0, no findings (0), twice (before and after the Optional hardening). Compiles the new test source too; the explicit `-Dspotbugs.skip=false` overrides the `no-security` profile's skip.
- OWASP Dependency-Check is integrator-owned: it is bound to `verify` with `failBuildOnCVSS >= 7`; this change adds no dependency, so no scan result is claimed here. SpotBugs tool version was not printed by the quiet invocation; the command and zero finding count are the recorded evidence.
- `python3 -I scripts/check-{constraints,secrets,names,wiring,docs}.py` → exit 0 each, no output. `python3 -I scripts/check-migrations.py --require-baseline` → exit 0. `python3 -I scripts/gen-opencode.py --check` → exit 0. `python3 -I scripts/check-pack.py` → exit 0, `Delivery tooling validated: 39 agents, 39 skills`. `python3 -I scripts/swarm_gate.py validate-tasks --dir tasks` → exit 0, `Swarm gate: task validation valid: 1412 task files`.
- `bash scripts/quick-check.sh` → exit 1 at the Python tooling stage: `Ran 2644 tests in 188.418s`, `FAILED (failures=5, skipped=1)`, with four failures from the cloud-worker environment (`test_check_pack` x3: the skip-worktree CI `opencode.json` differs from the interactive render, while both authoritative direct checks above pass; `test_process_env`: `background descendant 46567 survived gate cleanup`) and one batch-only failure (`test_notes_files`). Individual reruns: `test_check_pack.py` → `Ran 36 tests ... FAILED (failures=3)`; `test_notes_files.py` → `Ran 6 tests ... OK`; `test_process_env.py` → `Ran 18 tests ... FAILED (failures=1)`. No protected file was edited and no suppression added. This matches the START-48 worker-image record.
- `bash scripts/frontend-check.sh` → exit 0, `frontend standards: policy and tool commands passed`.
- `bash db/check.sh` → exit 0, `db: migrations, forced RLS, role separation, isolation, audit, append-only staff history, versioned config and durable reply keys verified`.
- `python3 -I scripts/swarm_gate.py validate-note --note-path .agents/notes/START-59-20261130-101540.md` → exit 0, `Swarm gate: note revision valid: 46c5aff47d16905e9bd2b17cb448855f1c2a8eaa`.
- `bash scripts/quality-gate.sh 46c5aff47d16905e9bd2b17cb448855f1c2a8eaa .agents/notes/START-59-20261130-101540.md` → exit 0, `Swarm gate: note revision valid: 46c5aff47d16905e9bd2b17cb448855f1c2a8eaa` (constraint, verdict and revision checks all passed).
- `scripts/worker-check.sh` was NOT run: line 51 runs every integration suite (`mvn ... -Dgroups=integration test`), which this worker prompt forbids (over ten minutes), and its setup deletes shared Surefire XML that proves this run. Individual stages above plus the targeted integration test substitute for it (plan-reviewer approved this substitution).
- `scripts/coverage-check.sh`, `apps/api/check.sh` and full `mvn verify` remain integrator/Delivery-owned.

Entry point to test trace: `POST /api/v1/prescription-drafts` → `PrescriptionController.create` → `PrescriptionService.createDraft` → `PrescriptionInputs` validation → `PrescriptionRepository` INSERT (forced RLS) → HTTP `ApiErrorHandler.ErrorBody`; `POST /{id}/select-medication` → `IfMatch.parse` → `PrescriptionService.selectMedication` → `authorize`/`requireVersion`/`notFound` → committed DENIED audit; `GET /{id}` → `PrescriptionService.get` → RLS empty fold → 404. Keyed POST → `IdempotencyBodyCaptureFilter` → `IdempotencyFilter` → `JdbcIdempotencyLedger`/`DurableReplayAuthorization`.

Evidence sources: executed tool commands (tool evidence) and read-only specialist reports (reviewer evidence). No simulated-user walkthrough or authorized human feedback was available or claimed.

## Coverage

No production line, branch, method or class changed: the only source file added is a `src/test` class, outside JaCoCo's `target/classes` scope, so coverage canno
