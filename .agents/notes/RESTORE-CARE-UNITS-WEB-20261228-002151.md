# RESTORE-CARE-UNITS-WEB — Staff web: restore care-unit service hours, coverage and response targets

## Summary
- Restored `apps/staff-web/src/features/units` as a real care-unit service-profile admin screen on the real backend contract (`/api/v1/care-units/{unitId}/...`), with publish/approve commands (If-Match + Idempotency-Key + approval note).
- Fixed the parity-registry failure by registering `src/features/units/messages.ts` in `apps/staff-web/tests/messageParity.test.ts` (BUNDLE_SOURCES + import + bundle entry).
- Added deterministic coverage tests for previously uncovered units branches and removed one dead null-guard branch in `UnitsScreen.tsx` (`field()` only accepts string draft keys; `expectedVersion` is rendered by its own control).

## Requirement IDs
- MSG-06
- WEB-09

## Acceptance mapping
- MSG-06: service hours/windows, response target, queue owner, backup coverage, escalation/urgent/downtime channels, topics, urgent instructions, effective from; availability next handling/open state; supervisor snapshot counters; publish draft and approve (note + If-Match) use real endpoints.
- WEB-09: loading/empty/error/timeout-offline/forbidden/conflict/session-expired states; command conflict keeps typed draft and offers reload/copy; tenant switch remount clears state; English/Arabic labels.

## What changed
- `apps/staff-web/src/features/units/UnitsScreen.tsx` — removed dead `null` branch in string-field helper (string-only draft keys).
- `apps/staff-web/src/features/units/domain.test.ts` — added blank-line case for instruction parsing.
- `apps/staff-web/src/features/units/UnitsPage.coverage.test.tsx` — new deterministic coverage tests.
- `apps/staff-web/tests/messageParity.test.ts` — registered `features/units/messages.ts` bundle.

## Test evidence
- Tested revision: 350b9a9c6a041651b05a9e3eabd80b3f48e134e9
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run tests/messageParity.test.ts` (EXIT 0)
  - Final lines: `Test Files  1 passed (1)` / `Tests  12 passed (12)`
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run --coverage --coverage.include='src/features/units/**' --coverage.reporter=json --coverage.reporter=text src/features/units` (EXIT 0)
  - Final lines: `Test Files  7 passed (7)` / `Tests  49 passed (49)` / `Statements : 100% ( 321/321 )` / `Branches : 100% ( 226/226 )` / `Functions : 100% ( 75/75 )` / `Lines : 100% ( 284/284 )` / `6 files fully covered.`
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (EXIT 1, unrelated flake)
  - Final lines: `Test Files  1 failed | 363 passed (364)` / `Tests  1 failed | 4167 passed (4168)`
  - Failure (unrelated to units/messageParity): `src/features/labresults/ResultEntryPage.test.tsx > LAB-02 result-entry page verification, errors, and lifecycle > reports 401 load failure to SessionContext and passes onSignIn to StateView` expected `onSignIn` to be called once, got 0.
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/labresults/ResultEntryPage.test.tsx` (EXIT 0, confirms flake)
  - Final lines: `Test Files  1 passed (1)` / `Tests  28 passed (28)`

## Coverage
- Units 100% (statements/branches/functions/lines) proven by targeted coverage run above.
- Branch-to-test list (units changes/fixes):
  - `domain.ts` parseInstructionLines blank-line `continue` branch (line 373 / empty-line true) -> `domain.test.ts` "parses and formats instruction lines" input includes `\n\n`.
  - `UnitsScreen.tsx` string draft field helper no longer has unreachable null branch (dead code removed); field value renders string directly -> existing UnitsPage tests render all string fields.
  - `UnitsScreen.tsx` availability open true / nextHandlingAt nullish fallback (lines 96-97) -> `UnitsPage.coverage.test.tsx` "renders open availability, missing next handling, and approved version".
  - `UnitsScreen.tsx` approved status branch / no approve form (lines 125,141) -> same test (approved history).
  - `UnitsScreen.tsx` publishError shown (line 152) -> `UnitsPage.coverage.test.tsx` "shows publish validation error for invalid draft".
  - `UnitsScreen.tsx` expectedVersion onChange empty/non-empty and invalid-number fallback (lines 172-179) -> `UnitsPage.coverage.test.tsx` "resets draft and edits expected version" (empty, numeric, invalid 'abc' keeps previous).
  - `UnitsPage.tsx` publish validation failure + publishErrorKey mapping (lines 39-50,117) -> "shows publish validation error for invalid draft".
  - `UnitsPage.tsx` approve TransportError catch (line 130) and asTransportError TransportError passthrough (line 34) -> "handles approve TransportError and non-TransportError failures".
  - `UnitsPage.tsx` asTransportError non-TransportError fallback (line 36, branch 33 false) -> same test (throws plain Error).
  - `UnitsPage.tsx` copyDraft clipboard undefined (line 113) and navigator undefined ternary (line 111) -> "copies draft when clipboard is unavailable and when navigator is undefined".
  - `UnitsPage.tsx` copyDraft clipboard rejection callback (line 112) -> "handles clipboard write rejection".
  - `UnitsPage.tsx` copyDraft null expectedVersion formatting (line 66 nullish) -> "resets draft and edits expected version" copies while expectedVersion is null.
  - `UnitsPage.tsx` reset draft with latest version present (lines 149-152, showEmpty false, latest.version defined) -> "resets draft and edits expected version".
  - `UnitsPage.tsx` reset draft with no versions but availability present (line 151 latest undefined/nullish fallback) -> "resets draft when no versions exist but availability is present".
  - `UnitsPage.tsx` reset draft from empty state (line 151 showEmpty true) -> "resets draft from empty state".
  - `UnitsPage.tsx` command retry action (line 133 onRetry) -> "retries command error via retry action".
  - `UnitsPage.tsx` command reload/copy/compare actions (line 133 onReload/onCopy/onCompare) -> existing `UnitsPage.commands.test.tsx` conflict copy/reload test.
- `tests/messageParity.test.ts` now includes `features/units/messages.ts` (discovered source + bundle registration).

## Review verdicts
- plan-reviewer: NO-GO (initial plan) — Required gaps addressed in implementation (see prior note).
- code-reviewer: not run
- coverage-auditor: not run
- devsecops: not run (post-code). Pre-implementation DevSecOps constraints applied.

## Findings
- The original blocking failure was messageParity hardcoded bundle registry missing the new `features/units/messages.ts`; fixed by registering the bundle.
- Units feature coverage was not at 100% when measured by file-scoped coverage (UnitsPage/UnitsScreen/domain had uncovered branches). Fixed with deterministic tests and one dead-branch removal.
- Full `apps/staff-web/check.sh` still fails on an unrelated flaky `src/features/labresults/ResultEntryPage.test.tsx` expectation (`onSignIn` called once) in this run; the same test passes alone (28/28). Not caused by units changes.

## Lessons for workers
- When adding a new `src/**/messages.ts` bundle, update `tests/messageParity.test.ts` (BUNDLE_SOURCES, import, bundles array) in the same change or the registry test fails.
- For units page coverage, command retry/copy/compare/reload handlers and draft-reset/expected-version branches need explicit interaction tests; a dead null guard on string-only fields should be deleted, not tested around.

## Why this is not finished
- `bash apps/staff-web/check.sh` exited 1 due to an unrelated flaky failure in `src/features/labresults/ResultEntryPage.test.tsx` ("reports 401 load failure..." expected onSignIn to be called 1 times, got 0). The same test passes when run alone (`Test Files 1 passed`, `Tests 28 passed`). This is outside task scope.
- Post-code reviewer GO verdicts (code-reviewer, coverage-auditor, devsecops) were not obtained.
- Exact next step: rerun `bash apps/staff-web/check.sh` to confirm a clean full gate (or stabilize the unrelated labresults flake if it reproduces), then obtain code-reviewer, coverage-auditor, and devsecops GO verdicts and record them.

## Task requests
```task-requests
[
  {
    "title": "Staff web: stabilize flaky Lab ResultEntryPage sign-in callback test",
    "details": "Stabilize apps/staff-web/src/features/labresults/ResultEntryPage.test.tsx case 'reports 401 load failure to SessionContext and passes onSignIn to StateView' which intermittently fails in full check.sh but passes alone. Make the assertion deterministic without weakening coverage.",
    "scope": "apps/staff-web/src/features/labresults/ResultEntryPage.test.tsx",
    "depends": []
  }
]
```
