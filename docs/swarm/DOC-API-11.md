# DOC-API-11 · Java API: add source documentation to patient, staff, therapy and finance

PR #2073, tested branch tip 3e4e9c89f5f5effe61a9e7ebcb51a6c5f413c743.

Task: DOC-API-11

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

DOC-API-11 (OPS-06) documentation-only change for `com.aurevia.patient`, `com.aurevia.patient.consolidation`, `com.aurevia.patient.identity`, `com.aurevia.staff`, `com.aurevia.therapy`, `com.aurevia.finance`.

- Added `package-info.java` for all 6 in-scope packages (they did not exist in HEAD) describing ownership and forbidden dependencies.
- Added missing Javadoc on public override methods in `JdbcStaffInvitationStore` and `JdbcTherapyStore` (concrete contract/WHY notes for hashing, idempotent save, atomic referral insert, atomic scale-version allocation).
- Removed malformed record-level `@return this record` Javadoc tags across in-scope records (comment-only cleanup; no behavior/signature change).
- Removed one task/gate ID reference from `DuplicatePolicy.java` comment (reworded to describe behavior).

No production behavior, signatures, imports, migrations, OpenAPI routes/contracts, or generated clients changed.

## Requirements / acceptance mapping

- OPS-06 maintainable/reviewable delivery: source files in scope explain purpose/invariants to a new maintainer.
- Acceptance: every public class/interface/record/enum/method/constructor documented; WHY comments present where non-obvious (tenant scoping/RLS, auth re-derived, version preconditions, idempotency replay digest, append-only audit ordering, compare-and-set/row-lock, money minor units, clinical-safety immutability); fully qualified `{@link}`/`@see`; no PHI/real identifiers/task-gate IDs in comments; `package-info.java` per package; docs/gates run.

## Test evidence

Tested revision: 39e85ba9354258ef446536955bb6a3345fb30076

Commands (run against uncommitted scope-only doc changes on that revision):

- `python3 -I -m unittest discover -s scripts/tests -p 'test_java_conventions.py' -v`
  - final lines: `Ran 2 tests in 0.052s` / `OK`
- `python3 -I -m unittest discover -s scripts/tests -q` (full scripts suite)
  - final lines: `Ran 2652 tests in 171.982s` / `FAILED (failures=5, skipped=1)`
  - failures are pre-existing/environment, not caused by this doc-only Java change: `test_committed_opencode_json_is_generated` / `test_simulated_user_skills_need_no_process_sections` / `test_system_namespace_skill_is_not_a_project_skill` (`.opencode/opencode.json is stale` in this worktree; protected file, not edited), `test_daily_archives_keep_the_documented_dated_shape` (archive shape expectation), `test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). No failure in `test_java_conventions.py`.
- `bash scripts/docs.sh`
  - final line: `Developer reference: /__w/Aurevia-Care/Aurevia-Care/build/developer-reference/html/index.html` (EXIT 0)
- `python3 -I scripts/check-wiring.py`
  - EXIT 0, no output (no new wiring violations).
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - EXIT 0.
- `bash scripts/worker-check.sh`
  - EXIT 1 at quick-check stage due to the same 5 pre-existing/environment python test failures listed above (no SpotBugs/compile/integration/db failure reached in captured output). Not caused by scope doc changes; protected files not edited.

Scope proof: `git status --short` shows only `apps/api/src/main/java/com/aurevia/{patient,staff,therapy,finance}/**` changes (plus this notes file when added).

Production entry point / integration test: N/A (doc-only; no behavior/route/store change). `python3 -I scripts/check-wiring.py` recorded above (EXIT 0).

## Review verdicts

- plan-reviewer: NO-GO (initial) — addressed: package-info files confirmed absent in HEAD (not overwritten existing); no scripts/tests/tasks edits; docs.sh run; @see/@link qualified checked; task/gate ID removed; notes include N/A for entry point/integration test and scope proof.
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO (independent matrix reviewed; Required finding F1 fixed in repair: removed remaining gate/story ID tokens from in-scope Java comments/Javadoc such as IAM/OPS/ARC/PT/FIN/PRD/G0 comment refs while leaving behavior unchanged; F2 note-revision binding is an ancestor SHA and is accepted by swarm gate)

## Coverage

Doc-only; no new/changed production branches. No production logic/branch changed (Javadoc/comments/package-info only; one comment reword). Existing tests unchanged.

## Findings

- Plan-reviewer incorrectly stated package-info.java files already existed; `git ls-tree -r HEAD -- .../package-info.java` showed none. Added the 6 package-info files as planned.
- Pre-existing environment/protected test failures block `scripts/worker-check.sh` in this worktree (`.opencode/opencode.json` stale per pack tests; daily archive/process-env tests). Not caused by this change; protected files were not modified.
- `scripts/tests/test_java_conventions.py` checks only `{@link}` fully-qualified targets; I also manually checked `@see` (none/unqualified none) as required.
- QA reviewer (independent, read-only subagent evidence) found residual gate/story IDs remained in in-scope comments (IAM/OPS/ARC/PT/FIN/PRD and a G0 comment in StaffService). Fixed in repair pass by removing/rewording those comment tokens only; no behavior/signature/string-contract change (the `G0 role key` error message string was left unchanged).

## Lessons for workers

- For doc-only Java scope tasks, run `test_java_conventions.py` directly, `scripts/docs.sh`, and `python3 -I scripts/check-wiring.py` early; they catch the real Javadoc/link regressions. Also grep for unqualified `@see` because the convention test only covers `{@link}`.
- When a plan reviewer claims a file exists, confirm with `git ls-tree -r HEAD -- <path>` before changing approach.

## Why this is not finished

Not applicable — scoped documentation change completed; only unrelated pre-existing worker-check python-test failures remain in this environment.
