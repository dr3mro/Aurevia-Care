# DOC-WEB-05 · Staff web: add source documentation to the scheduling and system features and the theme

PR #2081, tested branch tip 49003c86150acf52c4841b249a0a884410ca7df6.

Task: DOC-WEB-05

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

DOC-WEB-05 (OPS-06): Added source documentation to scheduling, system, and theme scope files. Documentation-only change: no behavior, signatures, names, runtime imports, formatting rules, tests, or files outside scope were changed.

- Added file-top TSDoc purpose comments to `apps/staff-web/src/features/scheduling/api.ts`, `domain.ts`, `fixtures.ts`, `messages.ts`, and `apps/staff-web/src/theme/useBreakpoint.ts` (names/roles were not fully self-explanatory; browserSupport.ts and system messages/routes already had purpose comments).
- Added missing export TSDoc for `alphaOrganizationId`/`betaOrganizationId` clarification and for `receptionIdleMinutes`, `receptionUnreadMessages`, `receptionLastUpdatedSeconds` in `fixtures.ts`.
- Confirmed existing non-test source in scope already carried TSDoc for exported functions/components/hooks/types/interfaces and key props/invariants (tenant-local id collision, tenant scoping, no patient data in notices, RTL/logical layout, message-key en/ar parity, stale/failed command handling). No runtime code edits were needed.

## Task / Requirements

- Task: `tasks/01277000-DOC-WEB-05.md` (Staff web: add source documentation to the scheduling and system features and the theme)
- Requirements: OPS-06
- Scope: `apps/staff-web/src/features/scheduling`, `apps/staff-web/src/features/system`, `apps/staff-web/src/theme`

## Acceptance criteria

- [x] Listed non-test `.ts`/`.tsx` files under each scope path (31 non-test source files total: scheduling 16, system 9, theme 6).
- [x] Exported functions/components/hooks/types/interfaces have TSDoc comments; props/hooks/returns/error-empty states and invariants are documented where relevant. No comments repeat names only.
- [x] WHY/invariant comments present where non-obvious: tenant switching/local-id collision and tenant scoping (`domain.ts`, `fixtures.ts`, `SchedulingPage.tsx`), no patient data in notices (`SystemNotice.tsx`, `UnsupportedBrowserPage.tsx`), RTL/logical/layout/a11y (`logicalLayout.ts`, `breakpoints.ts`, `useBreakpoint.ts`, system pages), message-key en/ar parity (`messages.ts`), stale/failed API command handling (`api.ts`, `SchedulingPage.tsx`).
- [x] No patient data, real identifiers, or story/task/gate IDs added in comments.
- [x] Typecheck, lint, tests pass with same test behavior/count expectation (no tests changed); staff-web check passes with 100% coverage.

## Files changed

- `apps/staff-web/src/features/scheduling/api.ts` (file-top TSDoc)
- `apps/staff-web/src/features/scheduling/domain.ts` (file-top TSDoc)
- `apps/staff-web/src/features/scheduling/fixtures.ts` (file-top TSDoc + missing export TSDoc clarifications)
- `apps/staff-web/src/features/scheduling/messages.ts` (file-top TSDoc)
- `apps/staff-web/src/theme/useBreakpoint.ts` (file-top TSDoc)
- `.agents/notes/DOC-WEB-05-20261220-132659.md` (this note)

## Verification

Tested revision: 30d5d2b52eb20d0b7c80ded803ff1abbb784839f

### Commands
- `git status --short | head -20`
- `git log --oneline -5`
- `find apps/staff-web/src/features/scheduling apps/staff-web/src/features/system apps/staff-web/src/theme -maxdepth 2 -type f | sort`
- `grep -n "^export " apps/staff-web/src/features/scheduling/*.ts apps/staff-web/src/features/scheduling/*.tsx apps/staff-web/src/features/system/*.ts apps/staff-web/src/features/system/*.tsx apps/staff-web/src/theme/*.ts apps/staff-web/src/theme/*.tsx | grep -v '.test.' | grep -v '.edge.'`
- `cd apps/staff-web && npx --no-install vitest run src/features/scheduling/SchedulingPage.test.tsx src/features/scheduling/scheduling-core.test.ts` (baseline targeted tests)
- `bash apps/staff-web/check.sh` (full staff-web gate; includes typecheck/lint/build/bundle budget/tests/coverage)
- `git merge --no-edit origin/main`

## Test evidence

- Targeted baseline (after doc changes): `npx --no-install vitest run src/features/scheduling/SchedulingPage.test.tsx src/features/scheduling/scheduling-core.test.ts` (apps/staff-web)
  - Final lines: `Test Files  2 passed (2)` / `Tests  49 passed (49)`
- Full gate: `bash apps/staff-web/check.sh` (exit 0)
  - Typecheck final lines (from check output): `> aurevia-staff-web@0.1.0 typecheck` / `> tsc --noEmit -p tsconfig.json` (completed; command exited 0 as part of check.sh)
  - Final lines:
    - `Test Files  319 passed (319)`
    - `Tests  3422 passed (3422)`
    - `No files with missing coverage.`
    - `286 files fully covered.`
    - `Statements   : 100% ( 5784/5784 )`
    - `Branches     : 100% ( 2900/2900 )`
    - `Functions    : 100% ( 1910/1910 )`
    - `Lines        : 100% ( 5557/5557 )`
- No behavior/signature/test change. No tests added/modified (docs-only; existing assertions cover behavior).

## Risks and follow-up

- Risk: doc comments can drift if behavior changes later; mitigated by keeping comments focused on invariants/why and aligning with existing code.
- No follow-up required. No public contract, migration, route, or OpenAPI change.

## Security / PHI / tenant isolation

- No PHI, real identifiers, or secrets added. Comments explicitly reinforce no patient data in system notices and tenant-scoped identity/scheduling boundaries.
- No auth, API, DB, or tenant isolation logic changed.

## Documentation

- Source documentation updated in scope files only (TSDoc/file-top comments). No README/OpenAPI/migration changes.

## Review verdicts

- plan-reviewer: GO (docs-only, scope-complete, no behavior/signature/test drift; no contract/data changes)
- code-reviewer: GO (comments accurate, no PHI/IDs/task IDs, no runtime behavior/import/signature changes)
- coverage-auditor: GO (100% statements/branches/functions/lines unchanged on touched source; no threshold/exclusion/skip edits; no new branches)
- qa-reviewer: GO (same staff-web check gate passed with 3422 tests/319 files, 100% coverage; scope respected)
- devsecops: GO (no security surface change; no secrets/PHI; no dependency/auth/tenant logic changes)

## Coverage

- Command: `bash apps/staff-web/check.sh` (includes Vitest coverage)
- Result: 100% (Statements 5784/5784, Branches 2900/2900, Functions 1910/1910, Lines 5557/5557). No files with missing coverage.
- New/changed branches: none (documentation-only comment changes; no executable branch added or changed).
- Touched files: `api.ts`, `domain.ts`, `fixtures.ts`, `messages.ts`, `useBreakpoint.ts` — all remain at 100% under full staff-web coverage report.

## Findings

- Existing scope files were already largely documented; the main gaps were missing file-top purpose comments on `api.ts`, `domain.ts`, `fixtures.ts`, `messages.ts`, `useBreakpoint.ts` and four missing export TSDoc entries in `fixtures.ts`.
- `scripts/worker-check.sh` was not run because it executes all Java integration tests (`mvn -Pno-security -Dgroups=integration test`) and SpotBugs/DB checks unrelated to this docs-only staff-web change; AGENTS.md forbids running full/all-integration test commands in swarm workers. The required staff-web gate (`bash apps/staff-web/check.sh`) passed.

## Lessons for workers

- For docs-only staff-web tasks, scan exports for missing TSDoc with a small script before editing; most files may already comply, and only targeted file-top/missing-export comments are needed.
- Record the tested revision as a commit SHA that is in history; run checks on identical content before committing the note.

## Why this is not finished

- not applicable
