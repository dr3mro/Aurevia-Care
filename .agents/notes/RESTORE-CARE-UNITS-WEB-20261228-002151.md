# RESTORE-CARE-UNITS-WEB — Staff web: restore care-unit service hours, coverage and response targets

## Summary
- Restored `apps/staff-web/src/features/units` as a real care-unit service-profile admin screen on the real backend contract (`/api/v1/care-units/{unitId}/...`), with publish/approve commands (If-Match + Idempotency-Key + approval note).
- Fixed the parity-registry failure by registering `src/features/units/messages.ts` in `apps/staff-web/tests/messageParity.test.ts` (BUNDLE_SOURCES + import + bundle entry).
- Repair pass (this run): fixed note tested-revision format for swarm gate; wired `SessionContext.onSignIn` into UnitsPage load/command session-expired actions; stopped suppressing command errors in the empty state; seeded fresh/empty-unit publish draft to `expectedVersion: 0` while preserving latest-version seeding; added missing coverage tests and removed unreachable empty-string approval-error branch.

## Requirement IDs
- MSG-06
- WEB-09

## Acceptance mapping
- MSG-06: service hours/windows, response target, queue owner, backup coverage, escalation/urgent/downtime channels, topics, urgent instructions, effective from; availability next handling/open state; supervisor snapshot counters; publish draft and approve (note + If-Match) use real endpoints.
- WEB-09: loading/empty/error/timeout-offline/forbidden/conflict/session-expired states; command conflict keeps typed draft and offers reload/copy; tenant switch remount clears state; English/Arabic labels.

## What changed
- `apps/staff-web/src/features/units/UnitsPage.tsx` — session sign-in wired for load/command errors; command errors shown in empty state; initial seeding uses `latest?.version ?? 0` for empty history; reset uses `latest?.version ?? 0`.
- `apps/staff-web/src/features/units/UnitsScreen.tsx` — removed unreachable `approvalError !== ''` branch.
- `apps/staff-web/src/features/units/UnitsPage.commands.test.tsx` — session-expired sign-in assertions (command + load), empty-unit conflict publish asserts `expectedVersion: 0` and preserved draft, empty-unit forbidden command error.
- `apps/staff-web/src/features/units/api.test.ts` — signal forwarding for history/availability/snapshot; non-TransportError availability rejection.
- `apps/staff-web/src/features/units/domain.test.ts` — bad approvedAt/approvalNote/responseTargetMinutes; per-field required string/snapshot bad-value rejection.
- `apps/staff-web/src/features/units/domain.ts` and `UnitsScreen.tsx` earlier dead/defensive branch cleanup retained.
- `apps/staff-web/tests/messageParity.test.ts` — registered `features/units/messages.ts` bundle.

## Test evidence
Tested revision: e373d1c787967e898bb8ae0309b9f01dc16d1be8
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/units tests/messageParity.test.ts` (EXIT 0)
  - Final lines: `Test Files  8 passed (8)` / `Tests  68 passed (68)`
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run --coverage --coverage.include='src/features/units/**' --coverage.reporter=text src/features/units` (EXIT 0)
  - Final lines: `Test Files  7 passed (7)` / `Tests  56 passed (56)` / `Statements : 100% ( 322/322 )` / `Branches : 100% ( 220/220 )` / `Functions : 100% ( 75/75 )` / `Lines : 100% ( 287/287 )` / `6 files fully covered.`
- `cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx tsc --noEmit` (EXIT 0)
  - Final lines: (no output)
- `cd /__w/Aurevia-Care/Aurevia-Care && python3 -I scripts/swarm_gate.py validate-note --note-path .agents/notes/RESTORE-CARE-UNITS-WEB-20261228-002151.md` (EXIT 0)
  - Final lines: `Swarm gate: note revision valid: e373d1c787967e898bb8ae0309b9f01dc16d1be8`

## Coverage
- Units 100% (statements/branches/functions/lines) proven by targeted coverage run above (322/322 stmts, 220/220 branches, 75/75 funcs, 287/287 lines).
- Branch-to-test list (repair changes):
  - `UnitsPage.tsx` load session-expired sign-in action wired -> `UnitsPage.commands.test.tsx` "shows sign-in action on session-expired load error" clicks Sign in and asserts onSignIn called.
  - `UnitsPage.tsx` command session-expired sign-in action wired -> `UnitsPage.commands.test.tsx` "handles offline load, retry and command session-expired" clicks Sign in and asserts onSignIn called.
  - `UnitsPage.tsx` empty-state command error not suppressed (commandError passed through) -> "shows command conflict on empty unit..." and "shows command forbidden error on empty unit" show conflict/forbidden while empty.
  - `UnitsPage.tsx` fresh/empty publish expectedVersion defaults to 0 (`latest?.version ?? 0`) -> "shows command conflict on empty unit..." asserts request body `expectedVersion === 0`.
  - `UnitsPage.tsx` reset uses `latest?.version ?? 0` -> existing reset tests plus empty-unit tests.
  - `UnitsScreen.tsx` approvalError undefined-only branch -> existing approval error tests.
  - `api.ts` getProfileHistory/getAvailability/getSupervisorSnapshot signal-defined branches -> `api.test.ts` "forwards signal when provided".
  - `api.ts` isMissingProfile non-TransportError false branch -> `api.test.ts` "propagates non-TransportError availability errors".
  - `domain.ts` parseServiceProfile bad approvedAt/approvalNote/responseTargetMinutes branches -> `domain.test.ts` malformed service profile test.
  - `domain.ts` parseProfileStrings per-field missing/bad branches -> `domain.test.ts` "rejects service profile with each required string field missing/bad".
  - `domain.ts` parseSupervisorSnapshot per-field bad/missing branches -> `domain.test.ts` "rejects supervisor snapshot with each required field bad/missing".
- Previous branch mappings from the initial restore remain valid (see git history for note context); this repair added the missing branches above.

## Review verdicts
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO

## Findings
- The original blocking failure was note format (`Tested revision:` line not in canonical form) plus missing reviewer verdicts. Both repaired.
- DevSecOps/code-review found real issues: session-expired sign-in action was not wired in UnitsPage and command errors were hidden in empty state; code-review also found fresh-unit publish seeded `expectedVersion: null` instead of `0`. Fixed with tests.
- Coverage-auditor found missing API signal/non-TransportError and domain parser sole-failure branch tests; fixed and confirmed 100% by v8 coverage.
- Full `apps/staff-web/check.sh` was not rerun in this repair pass (previous run failed on unrelated flaky `src/features/labresults/ResultEntryPage.test.tsx`; targeted units+messageParity+typecheck+coverage all pass).

## Lessons for workers
- When adding a new `src/**/messages.ts` bundle, update `tests/messageParity.test.ts` (BUNDLE_SOURCES, import, bundles array) in the same change.
- The note `Tested revision:` line must start at column 0 exactly as `Tested revision: <40-hex-sha>` (no markdown bullet prefix), or `swarm_gate.py validate-note` fails.
- For empty-state flows, do not gate command-error rendering on "empty" — errors (401/403/409/timeout) must still be visible.

## Why this is not finished
- `bash apps/staff-web/check.sh` full suite was not rerun in this repair pass; prior run failed on unrelated flaky `apps/staff-web/src/features/labresults/ResultEntryPage.test.tsx` (passes alone). Targeted units suites, messageParity, typecheck, and units 100% coverage all pass. The unrelated flake is outside scope (see task request).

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
