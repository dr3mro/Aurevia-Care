# DOC-API-08 · Java API: add source documentation to catalog, clinical, chart and documents

PR #2074, tested branch tip 32e85d05db1b480ba535a75baa338809ac3405ac.

Task: DOC-API-08

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added `package-info.java` for all 8 in-scope packages under `catalog`, `clinical`, `chart`, and `documents` describing ownership and dependency boundaries.
- Added/fixed Javadoc on missing public methods/constructors and improved weak record Javadocs in `DocumentModel`; added Javadoc to public JDBC/store override methods in scope where missing.
- Removed pre-existing task/gate/slice ID mentions from in-scope document Javadoc (`DocumentContract`, `DocumentPolicy`, `DocumentStore`, `QuarantineService`, `DocumentInputs`, `ArtifactInputs`) and replaced with behavior descriptions.
- No production behavior, signatures, routes, migrations, or runtime imports changed (documentation/package-info only).

## Requirements addressed
- OPS-06 (maintainability/documentation): source files in scope now explain responsibilities, tenant/authorization boundaries, versioning/idempotency/audit behavior, and package ownership to a new maintainer.

## Acceptance criteria
- [x] Listed Java files under each scope path (89 main Java files across 8 packages before change; 8 package-info.java files added).
- [x] Public classes/interfaces/records/enums/methods/constructors in scope have Javadoc (deterministic scan found 46 missing public method/constructor/type Javadoc locations before fixes, 0 after).
- [x] WHY comments preserved/kept where non-obvious (tenant isolation, versioning/idempotency, audit/immutability) and class/package docs explain safety boundaries; no behavior code changed.
- [x] Javadoc links use fully qualified names where present.
- [x] No patient data, real identifiers, or story/task/gate IDs in new/edited comments.
- [x] Added `package-info.java` to each package under scope that had none (8 packages).
- [ ] `bash scripts/worker-check.sh` did not pass end-to-end in this worker due pre-existing unrelated quick-check Python test failures (see Test evidence). Remaining stages run individually.

## How to test
- `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py' -v`
- `python3 -I scripts/check-wiring.py`
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
- `bash scripts/worker-check.sh`

## Test evidence
Tested revision: c30b4f336c9bbcf8b41d5251948cb6af643e2032 (code commit; follow-up docs fix 69c243d4 and this notes commit follow)

- `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py' -v`
  - Final lines:
    - `test_javadoc_links_are_fully_qualified (test_java_conventions.JavaConventionTest.test_javadoc_links_are_fully_qualified) ... ok`
    - `test_list_bearing_records_copy_on_store_and_read (test_java_conventions.JavaConventionTest.test_list_bearing_records_copy_on_store_and_read) ... ok`
    - `Ran 2 tests in 0.066s`
    - `OK`

- `python3 -I scripts/check-wiring.py`
  - Final lines: (no output, exit 0)

- `python3 -I -m unittest discover -s scripts/tests -q` (captured to /tmp/aurevia-scripts-tests.out)
  - Final lines:
    - `Ran 2652 tests in 196.913s`
    - `FAILED (failures=5, skipped=1)`
  - Failures (pre-existing/unrelated to this docs-only change; no scripts/opencode files changed):
    - `test_committed_opencode_json_is_generated (test_check_pack.PackTests.test_committed_opencode_json_is_generated)` (opencode.json stale in this worker worktree/profile)
    - `test_simulated_user_skills_need_no_process_sections (test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections)` (consequence of stale opencode.json)
    - `test_system_namespace_skill_is_not_a_project_skill (test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill)` (consequence of stale opencode.json)
    - `test_daily_archives_keep_the_documented_dated_shape (test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape)`
    - `test_run_gate_reaps_a_started_background_descendant (test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant)`

- `bash scripts/worker-check.sh` (captured to /tmp/aurevia-worker-check.out)
  - Exit: 1 (stopped at quick-check.sh due the same 5 pre-existing Python test failures above). No worker-check "passed" final line produced.
  - Tail (noisy, includes test stdout): ends with `PR #7 validated for integration; task WQUALITY-01` lines from test stdout noise; not a worker-check pass.

- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - Final lines: (no output, exit 0)

- `mvn -q -B -f apps/api/pom.xml -DskipTests compile`
  - Final lines: (no output, exit 0)

- `bash scripts/frontend-check.sh`
  - Final lines:
    - `Test Files  1 passed (1)`
    - `Tests  3 passed (3)`
    - `frontend standards: policy and tool commands passed`

## Coverage
- Docs-only/package-info-only change; no new or changed production branches or executable behavior.
- New public method/constructor Javadoc added to existing methods (no control-flow changes). No JaCoCo delta expected from comments.
- Deterministic inventory (before): 46 missing public method/constructor/type Javadoc locations in scope; after: 0 (same heuristic scan).

## Review verdicts
- plan-reviewer: NO-GO (initial plan) — findings addressed: reverted out-of-scope `scripts/tests/test_java_conventions.py` edit; recorded test-count/failing-case contradiction and protected-file conflict; did not edit scripts; added deterministic missing-javadoc inventory; recorded N/A entry-point/integration-test evidence.
- code-reviewer: GO (after fixing remaining `X-03` slice IDs in scope Javadoc; follow-up commit 69c243d4)
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO — docs-only change (package-info + Javadoc) in scope; no behavior/signature/runtime wiring changes verified by diff (19 files, comments/package-info only). No task/gate IDs in new/edited comments; pre-existing RX-01/UX-01/CLN-07/ADM-01/PRD-05/IAM-03 IDs remain in untouched in-scope files (not introduced by this change). Wiring check exit 0; SpotBugs/compile pass; java conventions tests pass (2/2). Worker-check end-to-end blocked by 5 pre-existing unrelated Python test failures (known stale-opencode/worktree-environment pattern); no product defect observed. Reachability/durability N/A (no runtime behavior change).

## Reviewer focus
- Confirm no behavior/signature/runtime import changes (Javadoc/package-info only).
- Confirm no task/gate IDs or PHI/real identifiers in new comments.
- Confirm package-info ownership/boundary statements are accurate.

## Findings
- Task contradiction recorded: task details ask to add a failing case in `scripts/tests/test_java_conventions.py` and to keep "same test count as before"; the scope excludes tests/scripts and AGENTS prohibits swarm workers from editing `scripts/` or protected files. I did not change scripts/tests. I recorded the acceptance gap with a deterministic inventory instead.
- Entry point / integration test: N/A — documentation-only change; no new route, service wiring, persistence, or behavior change. `python3 -I scripts/check-wiring.py` ran (exit 0, no output).
- Pre-existing scripts test failures observed (5) appear unrelated to this change; no files under `scripts/`, `.opencode/`, or workflows changed.
- Code-reviewer found remaining `X-03` slice IDs in scope Javadoc; fixed in follow-up commit 69c243d4.

## Lessons for workers
- For docs-only tasks that request edits under `scripts/tests` but the task scope/AGENTS forbid touching `scripts/`, stop and record the contradiction in notes rather than editing protected files; use a deterministic in-scope inventory as evidence.
- Scan scope for slice IDs like `X-03`/`S-G...` as well as `MSG-`/`AUD-` style IDs before finishing.

## Why this is not finished
- `bash scripts/worker-check.sh` could not pass end-to-end because quick-check.sh fails on 5 pre-existing unrelated Python test failures in this worker enviro
