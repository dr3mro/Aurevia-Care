# START-230 · Patient app: edge-case test for `AppointmentListScreen`

PR #2064, tested branch tip 2fda3f60b803820af6a76966daa65368c2bac607.

Task: START-230

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added one new edge-case test file for `AppointmentListScreen` (PAT-01, UX-01) covering long/mixed-script Arabic+Latin content, Arabic RTL layout mirroring, and 200% text-scale readability/touch targets. No production code, existing tests, or dependencies changed.

## Affected requirements
- PAT-01 (appointment list shows facility time zone/status/confirmation affordance; display remains readable)
- UX-01 (English/Arabic, RTL direction, mixed-script clinical text, 200% text / WCAG AA touch-target floor, no truncation)

## Risk class
Routine (new characterization test only; no production behavior change).

## Review owner
Orchestrator / swarm integrator.

## Data changes
None. No migrations, no backfills.

## Authorization boundaries and audit events
None. No authorization or audit behavior changed. Test uses synthetic data only.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 1b576c419dc3fcff857fc7a919d039d004fc4cad

Commands run (from repo root; frontend gate run alone, not in parallel with other frontend gates):
- `bash apps/patient-mobile/check.sh > /tmp/aurevia-orca.Jir05d/patient-check3.out 2>&1; echo EXIT=$?`
  - Final lines:
    - `> aurevia-patient-mobile@0.1.0 typecheck` / `> tsc --noEmit` (no TS errors; exited 0)
    - `> aurevia-patient-mobile@0.1.0 lint` / `> eslint . --max-warnings 0` (no lint errors; exited 0)
    - `Test Suites: 102 passed, 102 total`
    - `Tests:       1346 passed, 1346 total`
    - `Snapshots:   0 total`
    - `Time:        6.958 s, estimated 14 s`
    - `Ran all test suites.`
    - `EXIT=0`

Notes: `check.sh` runs `npm ci --no-audit --no-fund`, typecheck, lint, and Jest with `--coverage --ci` (100% threshold enforced). The typecheck step produced no `error TS…` lines and the gate exited 0.

## Coverage
No production code changed; no new/changed production branches; new characterization test only (`apps/patient-mobile/src/features/appointments/AppointmentListScreen.edge.test.tsx`).

Coverage command/result (from `bash apps/patient-mobile/check.sh`): Jest coverage passed with global 100% thresholds enforced by config; all test suites passed (102/102), tests passed (1346/1346), gate `EXIT=0`.

New test cases and existing screen behavior they cover:
- `renders very long and mixed-script Arabic/Latin content without truncation` — proves long Latin + Arabic + mixed-script visit/facility/notice content renders as-is; asserts no truncation/font-shrink props (`numberOfLines`/`adjustsFontSizeToFit` undefined, `allowFontScaling` not false) on notice/time/status/visit/facility text nodes.
- `renders Arabic RTL layout with mirrored padding and Arabic labels at 200% scale` — proves `locale='ar'` renders RTL direction, Arabic title/labels, and mirrored physical safe-area padding (`paddingStart=24` physical right, `paddingEnd=16` physical left) in the two-pane large layout at 200% font scale.
- `keeps 200% text readable and touch targets at least 48pt` — proves 200% font scale keeps time/status/confirmed/visit/facility readable (no truncation/shrink, font scaling not disabled) and confirm/details/revoke controls keep 48pt min touch target.

## Clinical and architecture review
Not required (no clinical logic, data model, sharing, prescribing, or critical-result change; presentation characterization test only).

## Review verdicts
- plan-reviewer: GO (after addressing Required gaps: notes handoff/evidence sections, explicit tested-revision line, explicit "no production branches changed" coverage wording, inapplicable cases marked with exact missing inputs, touch-target shape assertions aligned to component styles)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Screen inspected: `AppointmentListScreen.tsx` is presentational (props-only). It renders notice/appointments/devices and uses `useWindowDimensions` + safe-area insets for responsive layout; no fetch, no error state, no text input, no AppState lifecycle handling, no logging sink.
- Existing tests already covered basic render/confirm/revoke and responsive matrix; this edge test adds explicit long/mixed-script and 200%+RTL edge assertions requested by START-230.
- Not applicable (requested by task text, but no matching screen input/state exists): offline/slow network state — no network/fetch/loading prop or state in `AppointmentListScreenProps`. 401/403/409/500 responses shown in words — no error/transport-status prop or error rendering path. App moved to background and back without losing entered text — no text input/state/AppState handler. Leaking entered text to a log — no logging/analytics call and no entered text field. These are capability absences, not failing behaviors of this screen.

## Lessons for workers
- For `@testing-library/react-native` in this repo, `render()` is awaited (`const view = await render(...)`) and `toHaveTextContent(string)` matches full text content; use regex for partial matches.
- When a task asks for edge cases that a presentational screen cannot express (no network/error/input/AppState/logging props), assert only supported real behavior and record each unsupported case as "Not applicable" with the exact missing input/state.

## Why this is not finished
No applicable unfinished work remains for the scoped screen behavior. The following task-requested cases are not applicable to `AppointmentListScreen` as implemented (not defects; no assertion added/fabricated):
- Not applicable: offline/slow network state — missing input/state: no network client, loading flag, or offline/slow status prop/state.
- Not applicable: 401/403/409/500 responses shown in words — missing input/state: no error/response-status prop and no error-message rendering path.
- Not applicable: app moved to background and back without losing entered text — missing input/state: no text input fields and no AppState/background-foreground persistence handler.
- Not applicable: leaking entered text to a log — missing input/state: no text input and no logging/analytics sink in the screen.

If future work adds those capabilities, add a new task with the required props/state and tests.
