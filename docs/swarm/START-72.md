# START-72 · Staff web: keyboard-only and focus-order test for `features/system`

PR #1906, tested branch tip d8da7a8b5eb6d412f9c78ef082936882c69bdf00.

Task: START-72

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

<!-- PROJECT_V1_SPEC.md section 11: every implementation pull request records the items below. Use synthetic data only. -->

## Summary

Add keyboard-only/focus-order a11y component tests for the five `features/system` pages (WEB-09, UX-01). New test-only file `apps/staff-web/tests/a11y/systemKeyboard.test.tsx` renders `SignedOutPage`, `SessionExpiredPage`, `ForbiddenPage`, `NotFoundPage`, and `UnsupportedBrowserPage` with synthetic providers and deterministic matchMedia, then asserts Tab reach/order, focusable/focused controls, and no keyboard trap. No source or dependency changes.

## Affected requirements

WEB-09, UX-01

## Risk class

Routine (test-only addition; no production behavior, contract, migration, or security boundary change).

## Review owner

orca (worker) with read-only specialist review.

## Data changes

None. No migrations, backfills, schema, or data changes.

## Authorization boundaries and audit events

None. No authorization or audit behavior changed. Tests use synthetic data only.

## Migration and rollout considerations

None.

## Test evidence

Tested revision: cea504646efc6caaf741b422f2ab0246c4902ce3

Command (repo root): `bash apps/staff-web/check.sh`

Final lines (from `/tmp/opencode-start72/staff-web-check4.out`, final run after Prettier formatting; check3 also passed exit 0 before formatting):
```
 Test Files  302 passed (302)
      Tests  3334 passed (3334)
   Start at  12:21:19
   Duration  183.38s (environment 40%, tests 37%, setup 17%, worker 3%, import 2%, transform 1%)

Environment  jsdom was created 302 times · 191.01s total, 40% of tracked time
             create it once per worker with pool: 'vmThreads' (keeps per-file isolation) or isolate: false (shares it across files)
             learn more: https://vitest.dev/guide/improving-performance#test-environments

 % Coverage report from v8
No files with missing coverage.
292 files fully covered.
11 empty files skipped.

=============================== Coverage summary ===============================
Statements   : 100% ( 5828/5828 )
Branches     : 100% ( 2936/2936 )
Functions    : 100% ( 1919/1919 )
Lines        : 100% ( 5601/5601 )
================================================================================
```
Exit: 0

## Coverage

Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with per-file 100% thresholds).
Result: 100% statements/branches/functions/lines; "No files with missing coverage. 292 files fully covered."
Changed production source files: none (test-only addition `apps/staff-web/tests/a11y/systemKeyboard.test.tsx`). No production branch added/changed.

New/changed test branches/checks in `tests/a11y/systemKeyboard.test.tsx`:
- Each page renders and exposes expected single tabbable button (SignedOut sign-in, SessionExpired sign-in, Forbidden go-home, NotFound go-home, Unsupported go-home) — covered by per-page `expect(tabbables).toEqual([...])` and text assertions.
- Tab order/focus reachability: initial focus + `assertFocusedAndFocusable` — covered in each page test.
- No keyboard trap: forward Tab traversal visits every tabbable and cycles — covered by visited-set loop in each page test.
- Enter/Space key events dispatched with focus/focusable assertion after dispatch — covered in each page test. Activation effect not asserted due to jsdom limitation (recorded below).
- UnsupportedBrowserPage: `window.location.assign` stubbed and `expect(assign).not.toHaveBeenCalled()` after key events — covered in Unsupported test.

## Clinical and architecture review

Not required (no signed data, cross-organization sharing, patient association, prescribing, or critical results). 

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- Plan reviewer (NO-GO) required gaps addressed in implementation/notes: activation evidence specified as focus/reachability + Enter/Space key events with jsdom limitation recorded (no activation-effect claim, no setup click used as keyboard proof); UnsupportedBrowserPage stub uses `Object.defineProperty(window, 'location', ...)` with original location restored in `afterEach`, preventing real document navigation; expected tabbables enumerated per page as exact single-button sets; notes include required handoff sections.
- System pages have no dialogs; Escape-close/focus-restore dialog check is not applicable and omitted.
- Post-code reviewers (code-reviewer, coverage-auditor, devsecops, qa-reviewer) returned GO. Optional suggestions: assert `navigateMock.not.toHaveBeenCalled()` after key events on navigate-based pages for symmetry with Unsupported; consider table-driven helper to reduce duplication; optional matchMedia/cleanup symmetry; jsdom focus simulation/E2E noted as environment boundaries. No Critical/Required findings.

## Lessons for workers

- For staff-web a11y keyboard tests, copy only the small tabbable/focus helpers needed from an existing a11y test and document jsdom Enter/Space native-button activation limits explicitly rather than faking activation.

## Why this is not finished

- Enter/Space activation effect on native `<button>` controls is not provable in jsdom (jsdom does not synthesize click from Enter/Space key events). Affected pages/checks: SignedOutPage ("Sign in"), SessionExpiredPage ("Sign in"), ForbiddenPage ("Go home"), NotFoundPage ("Go home"), UnsupportedBrowserPage ("Go home") - activation-effect assertion omitted; focus/reachability and key event dispatch asserted, limitation recorded. No setup click is used as keyboard proof. Per task instructions, this check was left out of the test and recorded here rather than faked.
