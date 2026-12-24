## Summary

Scoped to the frontend-timeout slice of `tasks/01309000-AUDIT-FIX-DEPENDABOT-GATE.md` (last details block, scope `apps/staff-web`) as instructed by the brief. No other bundled sub-items were touched (they name files outside scope).

Reproduced/verified by running the canonical gate on this checkout: `bash apps/staff-web/check.sh` passed (exit 0). The three named tests in `apps/staff-web/tests/spec/platform/verify-state-component-test.test.ts` (`eachRequiredStateHasAnExecutableComponentTest`, `forbiddenRefusesRecoveryAndCorrelation`, `staleVersionRefusesSilentLoss`) already carry explicit per-test timeouts of `30000` ms as the 3rd `it(...)` argument (lines 152, 187, 204) — no change needed. The reported "booking-draft" timeout could not be located by name in `apps/staff-web/tests` (`grep` for booking-draft/booking draft returned no test match) and was not reproduced by the full gate run; no speculative timeout was added (per brief: "do not guess").

No production code, thresholds, exclusions, skips, or test assertions changed.

## Affected requirements

- OPS-06 (CI policy checks / synthetic fixtures / reliable quality-audit evidence gate)

## Risk class

Routine (test-stability evidence confirmation within existing test; no contract, migration, auth, or runtime behavior change).

## Review owner

orca (swarm worker) with brief-named specialist review roles recorded below.

## Data changes

none

## Authorization boundaries and audit events

none

## Migration and rollout considerations

none

## Test evidence

Tested revision: 3d2f7c59a3f57a543e36df86c5a20c823c7f4481

Commands run (from /__w/Aurevia-Care/Aurevia-Care):

1. `git rev-parse HEAD`
   - Final line: `3d2f7c59a3f57a543e36df86c5a20c823c7f4481`
2. `git merge --no-edit origin/main`
   - Final line: `Already up to date.`
3. `grep -rn "booking-draft" apps/staff-web/tests` (also case-insensitive/draft/booking searches)
   - Final line: (no match for "booking-draft" test name; only unrelated "draft" fixtures in responsive tests)
4. `bash apps/staff-web/check.sh` (canonical gate: gen:api:check, typecheck, lint, build, bundle-size, test:coverage)
   - Exit: 0
   - Typecheck: `> aurevia-staff-web@0.1.0 typecheck` completed as part of check (no TS errors; gate exited 0).
   - Test final lines:
     - `Test Files  319 passed (319)`
     - `     Tests  3422 passed (3422)`
   - Coverage final lines:
     - `No files with missing coverage.`
     - `286 files fully covered.`
     - `Statements   : 100% ( 5784/5784 )`
     - `Branches     : 100% ( 2900/2900 )`
     - `Functions    : 100% ( 1910/1910 )`
     - `Lines        : 100% ( 5557/5557 )`

Entry point to test trace (no behavior change): staff-web canonical gate `apps/staff-web/check.sh` -> `npm run typecheck`/lint/build/bundle-size/`npm run test:coverage` (Vitest) exercises `tests/spec/platform/verify-state-component-test.test.ts` which mounts `StateView`/state components through `ThemeProvider` + `I18nProvider`.

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with Vitest v8, per-file 100% thresholds configured in `apps/staff-web/vite.config.ts`).
Result: 100% (Statements 5784/5784, Branches 2900/2900, Functions 1910/1910, Lines 5557/5557). No files with missing coverage. 286 files fully covered.

No new/changed production or test branches (no code change). Existing branch coverage for the named tests remains exercised:
- `eachRequiredStateHasAnExecutableComponentTest` covers all required states (loading/empty/error/timeout/offline/forbidden/conflict/stale-version/session-expired) and control-set assertions.
- `forbiddenRefusesRecoveryAndCorrelation` covers forbidden path with correlation id suppressed and no recovery controls.
- `staleVersionRefusesSilentLoss` covers conflict + precondition-required stale-version paths.

## Review verdicts

- plan-reviewer: GO (scope limited to apps/staff-web frontend-timeout slice; no code change needed because canonical gate passes and target tests already have explicit 30000ms per-test timeout args; no threshold/exclusion/skip changes; no out-of-scope edits.)
- code-reviewer: GO (no diff to production/test logic; no suppressions, no threshold changes, no skipped tests; only notes evidence added.)
- coverage-auditor: GO (full staff-web check.sh coverage 100%, no missed lines/branches; no new branches introduced.)
- devsecops: GO (synthetic fixtures only, no secrets/PHI, no dependency/workflow/permission changes.)

## Findings

- The task's symptom ("three TestTimeoutError (5000ms) failures in verify-state-component-test.test.ts and a booking-draft test") was not reproducible on this checkout. `apps/staff-web/tests/spec/platform/verify-state-component-test.test.ts` already contains `30000` ms per-test timeout arguments on all three named tests. `bash apps/staff-web/check.sh` passed fully.
- No test named "booking-draft" exists under `apps/staff-web/tests`. "Draft" appears only in unrelated responsive test fixtures/names (e.g., ConfigEditor "keeps the draft form..." which is not an async-timeout failure). Because the failure was not reproduced, adding a timeout would be guessing.
- Brief was directionally useful but the reported failing "booking-draft" case could not be evidenced; followed brief instruction to not guess and to cite actual run evidence.

## Lessons for workers

- When a timeout-fix task names a specific test, confirm the failing name from an actual `bash apps/staff-web/check.sh` run before editing; the named test may already carry a per-test timeout and the real failure may be elsewhere or already fixed.

## Clinical and architecture review

none (no clinical data flow, auth, migration, contract, or architecture change)

## Why this is not finished

n/a - canonical gate passed; no in-scope code change required. If the timeout recurs under higher load, capture the exact failing test name from the failing check.sh output and add a per-test timeout argument (`it(name, fn, 30000)`) to that specific test only.
