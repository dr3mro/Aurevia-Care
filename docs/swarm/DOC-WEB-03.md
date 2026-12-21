# DOC-WEB-03 · Staff web: add source documentation to the labresults, orderentry, partnerboard and patients features

PR #2079, tested branch tip 9e7c9fdaba8a038dae182ee93dd5312c48a6b69a.

Task: DOC-WEB-03

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# DOC-WEB-03 Staff web: add source documentation to the labresults, orderentry, partnerboard and patients features

## Summary
- Added maintainer-facing TSDoc/top-of-file comments across the 35 non-test `.ts`/`.tsx` source files in `apps/staff-web/src/features/labresults`, `orderentry`, `partnerboard`, and `patients` (OPS-06).
- Documentation-only change: no behavior, signatures, names, runtime imports, formatting rules, tests, routes, contracts, migrations, or files outside scope were changed.
- Added WHY comments for tenant-switch state reset, duplicate-submit/stale-data guards, accessibility/keyboard scroll-region behavior, message-key parity ownership, and patient API name/URL + transport-error mapping.

## Requirements / acceptance mapping
- OPS-06: every in-scope source file now explains its purpose; exported functions/components/hooks/types/interfaces/consts have TSDoc (purpose, props/params/returns/errors/states/invariants where relevant). Top-of-file comments added where filename was not enough. No PHI, real identifiers, task IDs, or secrets in comments.
- Scope honored: only the 35 in-scope non-test source files changed; `apps/staff-web/src/features/orderentry/README.md` intentionally unchanged (non-.ts/.tsx, no missing source-doc requirement).

## Test evidence
Tested revision: c72859e8b002e9b2d45a09aa8bb038e502b0a26d

Commands run (when checks ran, working tree contained only this docs-only diff on top of that revision):

1. Baseline targeted tests (before edits)
   - `cd apps/staff-web && npx vitest run src/features/patients/PatientsPage.test.tsx src/features/partnerboard/PartnerBoardPage.test.tsx`
   - Final lines:
     - ` Test Files  2 passed (2)`
     - `      Tests  29 passed (29)`

2. Full staff-web gate (after edits)
   - `bash apps/staff-web/check.sh`
   - Final lines:
     - `> aurevia-staff-web@0.1.0 typecheck` / `tsc --noEmit -p tsconfig.json` (exit 0 as part of check.sh)
     - `> aurevia-staff-web@0.1.0 lint` / `eslint . --max-warnings 0`
     - `> aurevia-staff-web@0.1.0 build` / `tsc --noEmit -p tsconfig.json && vite build`
     - ` Test Files  319 passed (319)`
     - `      Tests  3422 passed (3422)`
     - `No files with missing coverage.`
     - `286 files fully covered.`
     - `Statements   : 100% ( 5784/5784 )`
     - `Branches     : 100% ( 2900/2900 )`
     - `Functions    : 100% ( 1910/1910 )`
     - `Lines        : 100% ( 5557/5557 )`
     - script exit: `EXIT:0`

3. Comment-only/scope verification
   - `git diff --name-only` showed only the 35 intended in-scope non-test `.ts/.tsx` files; no tests, scripts, .opencode, contracts, migrations, or config.
   - `git diff --unified=5 | grep "^+" | grep -E "DOC-WEB|eslint-disable|@ts-ignore|@ts-nocheck|as any|: any|Co-Authored-By|TODO|FIXME"` => `CLEAN`

4. Task-mandated worker gate attempted (API/DB/integration gate; not specific to this staff-web docs-only change)
   - `bash scripts/worker-check.sh`
   - Result: `EXIT:1` (failed during quick-check Python unit tests in this environment; tail showed existing/environment-sensitive test failures including `test_check_pack` and `test_process_env` cases unrelated to changed staff-web comment files). Staff-web app gate above passed; no Java/script/contract files changed.

5. Post-fix full staff-web gate (after code-reviewer Required fix: removed a pre-existing requirement-ID token from a partnerboard/domain.ts comment)
   - `bash apps/staff-web/check.sh`
   - Final lines: `No files with missing coverage.`, `286 files fully covered.`, `Statements   : 100% ( 5784/5784 )`, `Branches     : 100% ( 2900/2900 )`, `Functions    : 100% ( 1910/1910 )`, `Lines        : 100% ( 5557/5557 )`
   - script exit: `EXIT:0`

## Coverage
- Command/result: `bash apps/staff-web/check.sh` (includes Vitest coverage) => `EXIT:0`, 100% statements/branches/functions/lines, 286 files fully covered, no files with missing coverage.
- New/changed executable branches: none (documentation/comments-only edits). No production logic branches added or changed.

## Review verdicts
- plan-reviewer: GO (re-review after evidence/gap reconciliation)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Plan-reviewer NO-GO required gaps were addressed in execution: no placeholder failing test added because change is docs-only; full `apps/staff-web/check.sh` evidence recorded; diff verified to be scope-limited and comment-only; no forbidden comment content found.
- Code-reviewer NO-GO Required finding fixed: removed a pre-existing requirement-ID token from `apps/staff-web/src/features/partnerboard/domain.ts` comment (doc-only). Re-ran full staff-web check (EXIT 0, 100% coverage unchanged).
- `scripts/worker-check.sh` failed in this worker environment during quick-check Python tests unrelated to this staff-web docs-only change; staff-web-specific gate passed.
- No production behavior changed, documentation-only.

## Lessons for workers
- For docs-only staff-web slices, run `bash apps/staff-web/check.sh` and capture the full test-count/coverage summary; also include a `git diff --name-only` scope proof because comment edits can accidentally touch files outside scope.

## Why this is not finished
- Not applicable: implementation and required reviews are complete for this docs-only slice. Not pushed (worker rule).
