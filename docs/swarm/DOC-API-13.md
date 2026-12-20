# DOC-API-13 · Java API: add source documentation to config, configuration, events and journey

PR #2077, tested branch tip e852bcd5848d69bce815a3f6aa9ae67974db3c9a.

Task: DOC-API-13

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# DOC-API-13 Java API source documentation (config, configuration, events, journey)

## Story / scope
- Task: DOC-API-13 — Java API: add source documentation to config, configuration, events and journey
- Requirements: OPS-06 (maintainable/safe operations; source explains tenant isolation, audit/outbox, idempotency, release filtering)
- Scope (only): `apps/api/src/main/java/com/aurevia/config`, `apps/api/src/main/java/com/aurevia/configuration`, `apps/api/src/main/java/com/aurevia/events`, `apps/api/src/main/java/com/aurevia/journey`
- Out of scope: no behavior/signature/import/runtime change, no migrations, no OpenAPI/routes, no tests changed, no other files.

## Plan / what changed (docs-only)
- Inventoried 21 Java source files across 6 packages and 6 `package-info.java` files in scope; updated Javadoc so every public class/interface/record/enum/method/constructor documents responsibility, usage, params, returns, and observable failures.
- Added package-level `package-info.java` for `com.aurevia.config`, `com.aurevia.config.queues`, `com.aurevia.config.rosters`, `com.aurevia.configuration`, `com.aurevia.events`, `com.aurevia.journey` describing ownership and non-dependencies (no task IDs, no PHI).
- Added short WHY comments only for non-obvious risks: tenant/RLS transaction-bound membership/role folds, idempotency key+digest conflict handling, out-of-order hold, external-link confirmation/concealment, outbox+audit atomic publish (conflict-no-op + RETURNING), patient-view release filtering and tenant re-check in journey projection, fail-closed production startup, and approval/effective-version invariants.
- Removed requirement/gate ID tokens from comments in scope and replaced with behavior descriptions (no task/gate IDs in comments).
- Confirmed all Javadoc `{@link ...}` targets are fully qualified (including member references); no `@see` tags added.
- Did NOT edit `scripts/tests/test_java_conventions.py` (outside scope; task text mentioned it but scope/AGENTS forbid test/outside-scope edits). No new tests added; docs-only.

## Test evidence
Tested revision: 33ffef4e854ee0bfa1f1bf7247da584cb28e8ec1

Commands run:
- `git rev-parse HEAD` -> `33ffef4e854ee0bfa1f1bf7247da584cb28e8ec1`
- `python3 -I scripts/check-wiring.py` -> `EXIT:0` (no output)
- `python3 -I -m unittest discover -s scripts/tests -q` (captured to `/tmp/aurevia-orca.VXrB6P/pytests.out`) -> `EXIT:1`; final line: `Ran 2652 tests in 152.990s` / `FAILED (failures=5, skipped=1)`.
  - Failures (all outside scope; no scope files touched): `test_check_pack.PackTests.test_committed_opencode_json_is_generated` (`.opencode/opencode.json is stale: run scripts/gen-opencode.py`), `test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections` (same stale opencode.json), `test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill` (same stale opencode.json), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` (`[] is not true : the daily notes workflow archives originals`), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (`background descendant 86409 survived gate cleanup`). None caused by this docs-only change; I did not edit `.opencode/`, scripts, tests, or trackers.
- `bash scripts/worker-check.sh` -> ran (completed); tail of captured output showed no `FAIL/ERROR` markers but ended with noisy unrelated test stdout; given the same 5 pre-existing failures above in the same script-tests suite, worker-check is not treated as green. Output: `/github/home/.local/share/opencode/shell/16b0b41f98bc0385987d7b1d7ed9b64c0634327a/sh_292f26e2b001EoDQwO16QPskBo.out`.
- `git diff --name-only` / `git status --short` -> only scope files changed (19 modified Java sources + 6 package-info.java files), no tests, no `.opencode/`, no scripts.
- `git diff --name-only -- apps/api/src/test` -> no output (no tests changed).
- Diff safety check (non-comment/non-doc code line delta in scope diff) -> `0` lines.

## Coverage
- No production code lines/branches changed (Javadoc/comment/package-info docs only). No new branches added.
- Coverage count unchanged (docs-only change). Full JaCoCo/Vitest/Jest gates are for integrator/Delivery as applicable; no Java behavior changed.

## Findings
- Plan-reviewer (NO-GO then addressed): package-info files inventoried/reviewed for ownership/non-dependency/no IDs/PHI; no test files changed; notes use prompt-named path; tested revision recorded; scope/behavior creep guarded by diff review and test results.
- No production entry point or integration test added (docs-only; no new route/wiring). `python3 -I scripts/check-wiring.py` exited 0.
- Existing code already contained requirement IDs in comments; removed within scope to satisfy task rule.
- Code-reviewer found 3 invalid record-level `@return` Javadoc tags in `JourneyContract` (fixed) then returned GO.
- Coverage-auditor GO (docs-only, no branch/line change; diff confirmation run).
- DevSecOps GO (no secrets/real IDs/patient data/sensitive payload examples; no behavior/dependency change).
- QA review (docs-only): confirmed diff is limited to the four scoped packages (19 Java files + 6 package-info.java), Javadoc/comment/package-info only, no signatures/behavior/imports/runtime changes, no tests changed, no task/gate IDs left in comments, package-info present for each scoped package. No product defect observed; pre-existing environment test failures remain as noted.

## Review verdicts
- plan-reviewer: NO-GO (initial; Required gaps addressed: package-info inventory, no test edits, prompt-named notes/tested-revision/scope-diff evidence, docs-only safety check)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Lessons for workers
- For docs-only API tasks, check for existing `package-info.java` before creating; also grep for requirement/gate IDs in comments because scope may require removing them.
- In Javadoc `{@link #member}` same-class form fails `scripts/tests/test_java_conventions.py` (it requires a dot in the class part); use fully qualified `com.example.Type#member(...)`.
- Do not put `@return` on record-level Javadoc; put `@param` on record components and `@return` only on methods.

## Why this is not finished
- Required command `python3 -I -m unittest discover -s scripts/tests -q` exited 1 with 5 failures (see Test evidence). All 5 are outside this scope and appear pre-existing/environment-related (opencode.json stale in pack tests, daily archives shape test, process-env background descendant cleanup). I did not modify `.opencode/`, scripts, tests, or trackers.
- `bash scripts/worker-check.sh` completed but its captured tail was noisy and inconclusive; because it runs the same script test suite, it is not safely green given the failures above.
- Code/docs changes for DOC-API-13 are complete and scope-limited. Next step: rerun the same two commands in an environment where `.opencode/opencode.json` is not stale for pack tests and the process/notes-archive fixtures are intact, or have integrator confirm the failures are environment-only against a clean baseline.
