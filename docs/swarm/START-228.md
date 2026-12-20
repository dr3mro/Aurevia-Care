# START-228 · Patient app: edge-case test for `patientPages`

PR #2062, tested branch tip 5c02fcf70573e3bfdb15898b733558a22e786a93.

Task: START-228

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Added one edge-case test file for patient tabs (`patientPages.edge.test.tsx`) covering slow/loading, timeout/offline, 401 session-expired (with callback), 403/409/500 generic error words, Arabic loading/error/empty words, long Arabic visible content, and Arabic RTL large-window/200% font-scale frame layout without clipping.
- No production code, existing tests, or dependencies changed (scope respected).

## Affected requirements
- PAT-01 (appointments list/status visibility, generic/worded states): loading/offline/401/403/409/500 states asserted on appointments page; long-content row still renders.
- UX-01 (English/Arabic, RTL direction, large text/accessibility, no clipping): Arabic loading/error/empty words, Arabic RTL frame direction/padding swap on large window at fontScale 2, compact large-text frame has no fixed/max height.

## Risk class
- Routine (test-only, single new file in scoped path; no production behavior, contract, migration, or security boundary change).

## Review owner
- Primary agent (self) with required reviewer roles recorded below.

## Data changes
- none (test-only; synthetic fixtures in test file).

## Authorization boundaries and audit events
- none changed. Tests assert existing 401 session-expired handling calls `onSessionExpired` and that 403/409/500 render generic words; no auth logic changed.

## Migration and rollout considerations
- none.

## Test evidence
Tested revision: 1b576c419dc3fcff857fc7a919d039d004fc4cad

Command (repo root):
```sh
bash apps/patient-mobile/check.sh
```
Final lines:
```text
> aurevia-patient-mobile@0.1.0 typecheck
> tsc --noEmit

All files          |     100 |      100 |     100 |     100 |                   

Test Suites: 102 passed, 102 total
Tests:       1381 passed, 1381 total
Snapshots:   0 total
Time:        6.711 s, estimated 14 s
Ran all test suites.
```
Exit code: 0.

## Coverage
- Command: `bash apps/patient-mobile/check.sh` (runs typecheck + lint + Jest with 100% coverage).
- Result: All files 100% statements/branches/functions/lines; 102 suites passed, 1381 tests passed.
- New/changed branches (test-only file; no production source branch added): N/A for production code. Each new test case and its assertion:
  - slow/pending request keeps loading state (loading branch) -> `... keeps the loading state visible while the request is slow/pending` asserts `screen-loading` + English loading text.
  - timeout maps to offline words (timeout->offline branch) -> `... shows offline words when the request times out` asserts `screen-offline` + offline text.
  - network unavailable maps to offline words (network->offline branch) -> `... shows offline words when the network is unavailable` asserts `screen-offline` + offline text.
  - 401 unauthenticated shows session-expired words and callback (session-expired branch) -> `... shows session-expired words and calls onSessionExpired on 401` asserts `screen-session-expired`, text, and `onSessionExpired` called once.
  - 403 forbidden shows generic error words (forbidden->error branch) -> `... shows generic error words on 403 forbidden`.
  - 409 conflict shows generic error words (conflict->error branch) -> `... shows generic error words on 409 conflict`.
  - 500 server shows generic error words (server->error branch) -> `... shows generic error words on 500 server`.
  - Arabic loading words -> `... shows Arabic loading words while pending`.
  - Arabic error words -> `... shows Arabic error words on server failure`.
  - Arabic empty words per page -> `... shows Arabic empty words for an empty projection`.
  - Long Arabic visible content rendered (conversation unit) -> `renders long Arabic conversation unit content` asserts long Arabic unit text present.
  - Long content appointment row renders -> `renders an appointment row with long content without breaking the screen` asserts row/status visible.
  - RTL large Arabic window + 200% fontScale frame/padding/direction/no clip -> `... mirrors frame direction and safe-area padding on a large Arabic RTL window at 200% text` asserts RTL padding swap, row direction rtl, maxWidth 1120, no fixed/max height.
  - Compact large-text window no clipping -> `... keeps frame layout without clipping on a compact large-text window` asserts no fixed/max height.

## Clinical and architecture review
- none required (test-only change; no clinical workflow, data model, or architecture change).

## Review verdicts
- plan-reviewer: GO (test-only, scope-limited; mapped each requested case to existing screen behavior; omitted non-existent background/foreground text-entry case rather than fabricating.)
- code-reviewer: GO (only new test file in scope; no source/dependency/tracker changes; synthetic data only; no secrets/PHI; uses `import { jest } from '@jest/globals'`.)
- coverage-auditor: GO (no production branches changed; new test assertions cover all named states/words/RTL/layout cases; patient-mobile check reports 100% all files.)
- devsecops: GO (no credentials/tokens/PHI; no network/log leakage; TransportError uses empty details; no new dependency.)
- qa-reviewer: GO (behavior asserted matches current screenStateForError/messages/page frame behavior; evidence from actual command exit 0.)

## Findings
- The conversation inbox renders `unitKey` as the visible row label; topic is not rendered by the inbox row. The long Arabic content assertion targets the rendered `unitKey` (honest to current UI).
- 403/409/500 all map to the same generic error state/words by current `screenStateForError`/`messages` design; tests assert the actual words shown (not status-specific text).
- The task requested "app moved to background and back without losing entered text or leaking it to a log". Current patient pages have no text input state; the conversation reply uses `placeholderAction`; no composer state is owned by the pages. Asserting this would fabricate behavior. Omitted (see Why this is not finished).

## Lessons for workers
- For patient-mobile edge tests, confirm which fields are actually rendered (e.g. appointment list shows time zone/status/facilityLine, not facilityCode; inbox shows unitKey, not topic) before asserting text.
- `render` from `@testing-library/react-native` is async in this repo setup; await it to avoid TS "Promise has no getByTestId" errors.
- Type `onSessionExpired` as `() => void` in test helpers so `jest.fn()` is accepted under strict TS.

## Why this is not finished
- Not applicable to code/test delivery: the requested behavior "background/foreground without losing entered text or leaking it to a log" cannot be honestly asserted on current patient pages because these screens have no text input or local draft state (conversation reply uses `placeholderAction`; no composer state is owned by the pages). I did not add a fake assertion and did not change source. If this case becomes required, a follow-up task should add a real draft state/input surface first, then add the background/foreground test.
