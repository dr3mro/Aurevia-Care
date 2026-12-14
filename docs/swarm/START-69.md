# START-69 · Staff web: keyboard-only and focus-order test for `features/duplicates`

PR #1902, tested branch tip 12db1847c7931557ad51608fdfc8e764a0660db0.

Task: START-69

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-69 - Staff web: keyboard-only and focus-order test for `features/duplicates`

Tested revision: 3c7b52162ee520fff85553840102dca54e55083c

## Story

- Task: START-69 Staff web: keyboard-only and focus-order test for `features/duplicates`
- Requirements: WEB-09, UX-01
- Scope: `apps/staff-web/tests/a11y/duplicatesKeyboard.test.tsx` (new file only)
- Branch: `swarm/START-69-1819`

## Plan

1. Read duplicates feature, accessibility patterns, and `chartKeyboard.test.tsx`.
2. Create `apps/staff-web/tests/a11y/duplicatesKeyboard.test.tsx` with synthetic fixtures and `send` mock.
3. Force compact matchMedia in tests so `ResponsiveTableRegion` tabIndex=0 scroll regions are present.
4. Cover worklist view: Tab order over all tabbables including compact table region, focus visible, no trap, Enter/Space activates review button.
5. Cover review/approval view: Tab order/focus visible across back, compact conflicts region, form controls, submit; Enter/Space activates Back, Open review, and Approve consolidation.
6. No dialog exists in duplicates; Escape dialog assertion omitted and documented.
7. Run targeted Vitest and `bash apps/staff-web/check.sh`; record evidence.

## Acceptance mapping

| Criterion | Evidence |
|---|---|
| Worklist controls reachable by Tab in sensible order, focus visible, no trap | `reaches every worklist control by Tab in sensible order with visible focus` |
| Review/approval controls reachable by Tab in sensible order, focus visible, no trap | `reaches every review/approval control by Tab in sensible order with visible focus` |
| Enter/Space activates buttons | Worklist review Enter/Space tests; `activates the Open review button with Enter and Space keyboard events`; `activates the Approve consolidation button with Enter and Space keyboard events`; `activates the Back to worklist button with Enter and Space keyboard events` |
| Escape closes dialog and returns focus | N/A - no dialog in `features/duplicates` current behavior; omitted, not asserted |
| No source file/dependency change | `git diff --name-only origin/main...HEAD` limited to scoped test file and this note |

## Test evidence

Commands run (from repo root unless noted):

```bash
git merge --no-edit origin/main
# Already up to date.

cd apps/staff-web && npx vitest run tests/a11y/duplicatesKeyboard.test.tsx
# Test Files  1 passed (1)
#      Tests  7 passed (7)
#   Start at  05:16:26
#   Duration  1.59s (tests 53%, environment 28%, setup 8%, transform 8%, import 2%, worker 1%)

bash apps/staff-web/check.sh
# > aurevia-staff-web@0.1.0 gen:api:check
# > bash scripts/gen-api-types.sh --check
# ✨ openapi-typescript 7.13.0
# gen:api: generated client matches the contract
# > aurevia-staff-web@0.1.0 typecheck
# > tsc --noEmit -p tsconfig.json
# > aurevia-staff-web@0.1.0 lint
# > eslint . --max-warnings 0
# Test Files  298 passed (298)
#      Tests  3315 passed (3315)
#   Duration  180.33s (environment 40%, tests 38%, setup 17%, worker 3%, import 2%, transform 1%)
# ^[[34m % ^[[39m^[[2mCoverage report from ^[[22m^[[33mv8^[[39m
# No files with missing coverage.
# 292 files fully covered.
# =============================== Coverage summary ===============================
# Statements   : 100% ( 5828/5828 )
# Branches     : 100% ( 2936/2936 )
# Functions    : 100% ( 1919/1919 )
# Lines        : 100% ( 5601/5601 )
# ================================================================================
# EXIT:0
```

## Coverage

- `bash apps/staff-web/check.sh` (includes `vitest run --coverage`): EXIT 0, 100% statements/branches/functions/lines, "No files with missing coverage. 292 files fully covered."
- Changed source files: none (test-only change).
- New test file branches/helpers covered by execution:
  - `installCompactMatchMedia` matches pointer-coarse query and returns false for others - exercised by all tests via `beforeEach`/reinstalls.
  - `tabbables` aria-hidden/style display/visibility filter branches exercised by DOM traversal.
  - `pressTab` forward traversal and wrap/no-trap exercised by `expectFullTabCycle`; shift branch unused (helper kept minimal, chartKeyboard pattern).
  - `expectFocusVisible` outline checks exercised on focused controls.
  - `activateByKeyboard` Enter and Space both exercised; BUTTON click fallback exercised.
  - Compact region discovery guard throws not hit (regions present) - defensive only.

## Review verdicts

- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- Duplicates has no dialog; Escape-close-restore-focus assertion omitted as task allows.
- `useBreakpoint()` can resolve expanded in jsdom; test stubs compact matchMedia so table scroll regions (`tabIndex=0`) are reachable.
- `ResponsiveTableRegion` renders a section aria-label and an inner `role="region"` div with same label; tests select the tabbable `tabindex="0"` region.
- Coverage-auditor initial NO-GO (Back button Space activation missing) was fixed; re-review returned GO.
- No source or dependency changes.

## Lessons for workers

- For staff-web a11y tests, control `matchMedia` explicitly when asserting compact-only tabbable scroll regions; jsdom default breakpoint behavior can hide `tabIndex=0` regions.
- `@typescript-eslint/no-non-null-assertion` is active in staff-web; narrow with a guard/throw instead of `!` or `as HTMLElement`.
- When task says "Enter or Space activates buttons", cover Space on every button you claim keyboard activation for, not just Enter.

## Why this is not finished

None.
