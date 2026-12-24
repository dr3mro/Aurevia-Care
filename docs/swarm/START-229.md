# START-229 · Patient app: edge-case test for `InstructionAcknowledgmentScreen`

PR #2063, tested branch tip f86e41029216f60352286057734252441dc679aa.

Task: START-229

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added one edge-case test file for `InstructionAcknowledgmentScreen` (MSG-05 / PAT-01, UX-01) covering long text, Arabic/mixed-script RTL rendering, and non-ASCII first-view dedupe/acknowledgment passthrough. No production code, existing tests, or dependencies changed.

## Affected requirements
- PAT-01 (patient instruction/acknowledgment screen behavior remains accessible)
- UX-01 (Arabic/mixed-script text and RTL direction)

## Risk class
Routine (test-only, single new test file in scoped path).

## Review owner
Orchestrator / integrator.

## Data changes
None.

## Authorization boundaries and audit events
None. No source behavior changed.

## Migration and rollout considerations
None.

Tested revision: 1b576c419dc3fcff857fc7a919d039d004fc4cad

## Test evidence
Commands run (from repo root `/__w/Aurevia-Care/Aurevia-Care`):
- `git rev-parse HEAD` (captured tested revision before checks): `1b576c419dc3fcff857fc7a919d039d004fc4cad`
- `bash apps/patient-mobile/check.sh` (first run; failed due to missing `await` on `render()` in new test, fixed) -> typecheck errors TS2339 on the new test file.
- `bash apps/patient-mobile/check.sh` (after fix) -> PASS.
- Targeted confirmation after adding one assertion to the new test: `npx tsc --noEmit` (PASS, exit 0), `npx eslint . --max-warnings 0` (PASS, exit 0), `npx jest --coverage --ci --runInBand src/features/acknowledgments/InstructionAcknowledgmentScreen.edge.test.tsx` (3 tests passed; global threshold fails when running single file by design).
- `bash apps/patient-mobile/check.sh` (final, authoritative) -> PASS.

Final `bash apps/patient-mobile/check.sh` typecheck/lint/test final lines:
```
> aurevia-patient-mobile@0.1.0 typecheck
> tsc --noEmit

> aurevia-patient-mobile@0.1.0 lint
> eslint . --max-warnings 0

> aurevia-patient-mobile@0.1.0 test:coverage
> jest --coverage --ci

Test Suites: 102 passed, 102 total
Tests:       1346 passed, 1346 total
Snapshots:   0 total
Time:        7.255 s, estimated 15 s
Ran all test suites.
```

## Coverage
Command: `bash apps/patient-mobile/check.sh` (includes Jest coverage with 100% global threshold).
Result: all files 100% statements/branches/functions/lines; 102 suites passed, 1346 tests passed.

New/changed production branches: none (test-only change; no production source files modified).
New test cases (all in `apps/patient-mobile/src/features/acknowledgments/InstructionAcknowledgmentScreen.edge.test.tsx`):
- `renders a very long instruction title as accessible text` — asserts 500-char title renders, inbox label present, revision label present, LTR direction preserved.
- `renders Arabic mixed-script text with RTL direction (UX-01)` — asserts Arabic/mixed-script title visible, RTL direction applied, overdue status label rendered.
- `reports first view once for the same Arabic-titled instruction across rerenders` — asserts `onFirstView` called once for same Arabic-titled instruction across rerender (seen-key stability), visible text remains, and `onAcknowledge` receives the same non-ASCII instruction id/revision.

## Clinical and architecture review
Not required (no clinical/architecture behavior change; test-only hardening of existing presentational screen).

## Findings
- The task requested edge cases that do not map to current screen behavior. Not applicable (not asserted, no source changes): offline/slow network state; 401/403/409/500 responses shown in words; app moved to background and back without losing entered text or leaking it to a log; large system text size. Reason: `InstructionAcknowledgmentScreen` is a presentational props-only component (no fetch/transport, no text input, no AppState/background handling, no logging, no font-scaling/PixelRatio behavior). Asserting these would fabricate behavior not present today.
- Plan-reviewer NO-GO gap addressed: N/A cases recorded here (not under "Why this is not finished") because the scoped task is complete; tested revision recorded as a single SHA line; post-code reviewer verdicts recorded below.
- No production branches changed; 100% coverage remains green.

## Lessons for workers
- For React Native Testing Library in this repo, `render()` is awaited in existing tests (`const tree = await render(...)` / `await tree.rerender(...)`); missing `await` causes TS2339 Promise-shape type errors during `tsc --noEmit`.
- When a task lists edge cases that don't exist in a props-only component, document them as not applicable with concrete reason instead of fabricating UI/network/storage behavior.

## Review verdicts
- plan-reviewer: GO (after addressing NO-GO gaps: N/A cases moved to Findings, tested-revision line added, post-code reviews requested, coverage evidence made explicit)
- code-reviewer: GO (test-only scoped change; assertions match existing screen behavior; optional: fixture duplication with existing test)
- coverage-auditor: GO (no production branches changed; new tests have real assertions; optional: strengthen long-text/RTL cases with overdue action/alert-role assertions)
- devsecops: GO (synthetic fixtures only, no secrets/PHI, no network/logging/dependency changes)
- qa-reviewer: GO (acceptance met for applicable behavior; N/A cases correctly excluded as not present in props-only screen; no product defect evidenced)
