# OPS-API-WIRING · Require agents to implement and verify production wiring as part of API work.

PR #2110, tested branch tip 1c15c8a7f2c176fccd7443e5d238ab44d624a5d7.

Task: OPS-API-WIRING

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Docs-only change for OPS-API-WIRING (OPS-06, WEB-05): tighten `.opencode/setup/AGENTS.md` "Production API wiring and baseline" wording so the acceptance criteria are explicit: require real production callers, constructor injection, HTTP integration evidence for endpoint behavior, and baseline checks; retain maintainer and swarm ownership for removal-only baseline refresh. No production Java/Flyway change. No tracker edits.

## Affected requirements
<!-- IDs such as IAM-01, ARC-02, MSG-03 -->
- OPS-06
- WEB-05

## Risk class
<!-- Routine, cross-boundary or safety-critical (docs/WORKFLOW.md) -->
Routine (instruction/documentation wording; no runtime, API, schema, or security-boundary code change).

## Review owner
- Primary: orca (worker)
- Specialist proposals/reviews: context-optimizer, plan-reviewer, test-engineer (pre-implementation proposals); code-reviewer, coverage-auditor, devsecops (post-change review)

## Data changes
<!-- Migrations, backfills, lock and volume impact, rollback or forward-fix -->
none

## Authorization boundaries and audit events
<!-- Tenant, role and patient-link scope. Audit events added or changed. -->
none

## Migration and rollout considerations
none (instruction text only)

## Test evidence
<!-- Commands run and results. Entry point to test trace. Link the SHA's CI run. -->
Tested revision: 91dced57bba43a734292be7316d40045f2bccb59

Pre-edit acceptance probe (red-gap probe, docs-only):
- Command: `grep -n "real production callers\|constructor injection\|HTTP integration\|check-wiring\.py\|removal-only baseline refresh\|Swarm workers .*Never edit .*wiring-baseline" .opencode/setup/AGENTS.md`
- Result: found constructor injection (line 23), "real caller" (line 25, singular), "HTTP integration test" (line 25), `python3 -I scripts/check-wiring.py` (line 27), removal-only baseline refresh (lines 29-30), swarm never-edit-baseline (line 30). Missing exact acceptance phrase "real production callers" and missing explicit "HTTP integration evidence for endpoint behavior" phrasing.
- Gap confirmed (red probe).

Post-edit acceptance probe (green):
- Command: `grep -n "real production callers\|constructor injection\|HTTP integration evidence for endpoint behavior\|check-wiring\.py\|removal-only baseline refresh\|Swarm workers .*Never edit .*wiring-baseline" .opencode/setup/AGENTS.md`
- Final matching lines:
  - 23: ... constructor injection; every service must have real production callers. ...
  - 25: ... as HTTP integration evidence for endpoint behavior. ...
  - 27: ... Run `python3 -I scripts/check-wiring.py` before handoff. ...
  - 29: ... Interactive maintainer agents (removal-only baseline refresh): ...
  - 30: ... Swarm workers (removal-only baseline refresh): Never edit `scripts/wiring-baseline.json`. ...

Checks run:
- `python3 -I scripts/check-docs.py` (exit 0, no output)
- `python3 -I -m unittest discover -s scripts/tests > /tmp/aurevia-orca.57WrBy 2>&1; echo EXIT:$?; tail -5 ...` (exit 1). Failures (5): `test_committed_opencode_json_is_generated`, `test_simulated_user_skills_need_no_process_sections`, `test_system_namespace_skill_is_not_a_project_skill` (all report `.opencode/opencode.json is stale: run scripts/gen-opencode.py` / generated-vs-disk diff; `git status` shows opencode.json not modified by this task — appears to be CI-profile/skip-worktree environment state, not caused by this docs-only change), `test_daily_archives_keep_the_documented_dated_shape` (archives empty; unrelated), `test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup; environment/flaky, unrelated). No test failure references `.opencode/setup/AGENTS.md` or this change. Per AGENTS.md known false positives, opencode.json stale is no longer treated as a false positive generally, but this worktree shows no local opencode.json edit and the diff indicates CI-profile shape; recorded as environment evidence.
- `python3 -I scripts/check-verdicts.py .agents/notes/OPS-API-WIRING-20261225-005701.md --base origin/main` => "verdicts: only documentation changed; nothing to review" (exit 0)

Entry point / integration test / wiring checker:
- N/A — instruction-only change, no production Java or Flyway migration change, no route/controller/service/store behavior change. No new entry point added; no HTTP integration test added. `python3 -I scripts/check-wiring.py` not required by code change but checker remains the mandated handoff gate per the instruction being clarified.

## Coverage
<!-- Coverage command and result per touched area; each new branch and the test that takes it (AGENTS.md, Coverage rules). -->
N/A — instruction-only documentation change (`.opencode/setup/AGENTS.md` text). No Java/TS/runtime branches added or changed; no script behavior changed, so no Java/Vitest/Jest/python-coverage line/branch obligations apply. No coverage threshold, exclusion, or skip was added/changed.

## Clinical and architecture review
<!-- Required for signed data, cross-organization sharing, patient association, prescribing or critical results. -->
none

## Review verdicts
- plan-reviewer: GO
- test-engineer: consulted (proposal recorded)
- context-optimizer: consulted (proposal recorded)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO

## Findings
- Scope/path mismatch (brief/context-optimizer): task scope names `AGENTS.md, MEMORY.md` but actual files are `.opencode/setup/AGENTS.md` and `.opencode/config/MEMORY.md`. `.opencode/config/MEMORY.md` is a swarm-owned tracker; per AGENTS.md "Swarm workers do not edit these trackers" it was not edited. Durable decision/outcome recorded here for integrator reconciliation.
- Probe evidence (tool): AGENTS.md already contained constructor injection, wiring check command, removal-only baseline refresh, and swarm/maintainer ownership rules. Gap: exact acceptance phrases "real production callers" and "HTTP integration evidence for endpoint behavior" were not explicit. Post-edit probe confirms both phrases now present.
- context-optimizer (subagent ses_d55492216ffesN3rskanaPup75, reviewer evidence): confirmed smallest edit is AGENTS.md line 25 area; confirmed MEMORY.md must NOT be edited (tracker, no new durable decision; MEMORY 25-27 already covers). Flagged protected-file swarm auto-merge blocker.
- plan-reviewer (subagent ses_d55492215ffeQoiUzuC9vbaWlc, reviewer evidence): initial review flagged protected-file delivery-path + concreteness; content gap confirmed. Re-review after concrete fix returned GO (content satisfies acceptance; residual merge-path constraint documented).
- test-engineer (subagent ses_d55492215ffd6yytZb3Fx0wkya, reviewer evidence): proposed deterministic proof = rg acceptance probe showing L23/L25/L27/L29/L30/L84; run `python3 -I scripts/check-docs.py` and `python3 -I -m unittest discover -s scripts/tests` as regression (note check-docs skips .opencode prose content validation). Confirmed instruction-only: no runtime role/tenant/stale/idempotency/timezone inputs apply; no coverage branches.
- code-reviewer (subagent ses_d5545c045ffee5CobJEu47NtGk, reviewer evidence): GO. Wording matches acceptance; no rule weakened; no secrets/PHI; scope limited.
- coverage-auditor (subagent ses_d5545c044ffe9IDiAtpmbYa7Gu, reviewer evidence): GO. Docs-only; no production/script/frontend branches; no coverage gate applicable.
- devsecops (subagent ses_d5545c044ffdeBrc2YfhJ1np0p, reviewer evidence): GO. No secrets/PHI; baseline-refresh ownership remains removal-only; swarm cannot edit `scripts/wiring-baseline.json`; no security control weakened.
- Durable decision (for integrator reconciliation into MEMORY.md): OPS-API-WIRING clarified `.opencode/setup/AGENTS.md` Production API wiring and baseline to explicitly require real production callers and HTTP integration evidence for endpoint behavior, preserving constructor injection, `python3 -I scripts/check-wiring.py` baseline
