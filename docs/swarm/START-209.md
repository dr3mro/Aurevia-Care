# START-209 · Staff web: edge-case test for `admin/StaffHistoryView`

PR #2042, tested branch tip e834da0088e84c631e30baed72053118a6dd4309.

Task: START-209

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-209 — Staff web: edge-case test for `admin/StaffHistoryView`

## Summary

- Added `apps/staff-web/src/features/admin/StaffHistoryView.edge.test.tsx` (test-only, no source changes).
- Covers WEB-09 / UX-01 edge rendering for `StaffHistoryView`: long mixed-script and Arabic values across renderable fields, RTL Arabic locale rendering, logical wrapping styles, compact breakpoint card-table layout, and compact empty state.
- Confirmed the requested submit/fetch/dialog/HTTP-error cases are not applicable to this component (no submit, no fetch, no async state, no dialog).

## Requirements / acceptance mapping

- WEB-09 (Resilient screens / edge rendering): long values and Arabic/mixed-script values render without dropping content; compact and wide layouts preserve the full 8-column history; empty state remains defined.
- UX-01 (English/Arabic, RTL, mixed-script clinical text): Arabic locale renders with `dir="rtl"` and Arabic labels; mixed-script values render via existing `MixedScriptText`/table rendering; logical wrapping styles (`overflowWrap:anywhere`, `whiteSpace:normal`, `minInlineSize:0`, `textAlign:start`) are present.

## Test evidence

Tested revision: 4e10da9a89b41e8b108d6be8518c305d44e9ca47

Commands run (exact):

```sh
cd /__w/Aurevia-Care/Aurevia-Care/apps/staff-web && npx vitest run src/features/admin/StaffHistoryView.edge.test.tsx
```

Final lines:

```text
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  08:15:23
   Duration  771ms (environment 46%, tests 26%, setup 14%, transform 9%, import 3%, worker 1%)
```

```sh
cd /__w/Aurevia-Care/Aurevia-Care && run_tmp="$(mktemp -d /tmp/aurevia-orca.XXXXXX)" && bash apps/staff-web/check.sh > "$run_tmp/staff-web-check.out" 2>&1; echo "EXIT:$?"; tail -40 "$run_tmp/staff-web-check.out"
```

Final lines:

```text
EXIT:0

 Test Files  297 passed (297)
      Tests  3303 passed (3303)
   Start at  08:16:36
   Duration  137.46s (environment 39%, tests 37%, setup 16%, worker 3%, transform 3%, import 2%)

Environment  jsdom was created 297 times · 137.65s total, 39% of tracked time
             create it once per worker with pool: 'vmThreads' (keeps per-file isolation) or isolate: false (shares it across files)
             learn more: https://vitest.dev/guide/improving-performance#test-environments

 % Coverage report from v8
No files with missing coverage.
286 files fully covered.
11 empty files skipped.

=============================== Coverage summary ===============================
Statements   : 100% ( 5784/5784 )
Branches     : 100% ( 2900/2900 )
Functions    : 100% ( 1910/1910 )
Lines        : 100% ( 5557/5557 )
================================================================================
```

Typecheck evidence (from `apps/staff-web/check.sh` output): `tsc --noEmit -p tsconfig.json` ran as part of `npm run typecheck` and again during `npm run build` (`tsc --noEmit -p tsconfig.json && vite build`); both completed with no TypeScript errors before build/lint/test stages proceeded (exit 0 overall).

## Coverage

Command/result (full staff-web gate): `bash apps/staff-web/check.sh` -> EXIT 0, 100% statements/branches/functions/lines (5784/5784, 2900/2900, 1910/1910, 5557/5557), no files with missing coverage.

No production source files changed (test-only change). New/covered behavior in the new test file:

| Test | Branch/behavior covered |
|---|---|
| `renders long mixed-script values in every field in the wide table with logical wrapping styles` | Wide (non-compact) render path; history > 0 wide-table rows; role_granted row mapping (grantor=actor, role value, N/A reason) and deactivated row mapping (N/A grantor/role, reason value) with long mixed-script subject/actor/role/reason; sequence renders for large numeric values; event labels render; UTC `time[dateTime]` renders for both rows; logical cell styles (`overflowWrap:anywhere`, `whiteSpace:normal`, `minInlineSize:0`) and caption `textAlign:start`. |
| `renders Arabic locale with RTL direction and Arabic/mixed-script deactivation reason` | Arabic locale RTL (`document.documentElement.dir==='rtl'`); Arabic labels (table/column/not-applicable) render; long Arabic/mixed-script deactivation reason renders with `reasonLang='ar'`; UTC datetime preserved under RTL locale. |
| `renders compact breakpoint as labelled card tables preserving all columns and values` | Compact breakpoint branch (`matchMedia` returns false for medium/expanded => compact); card-list region structure; no wide staffHistory table; per-event card table captions include sequence + event label; all 8 column labels preserved as row headers in both cards (8x2); long/mixed-script values and UTC datetime preserved in compact cards. |
| `shows a defined empty state in the compact layout` | Compact empty-state branch (`history.length === 0` => localized `noHistory`) with compact breakpoint active. |

Honest field mapping (per plan review): long/mixed-script/Arabic text asserted for subject, actor, grantor, role, and deactivation reason (text fields). Sequence is numeric and asserted as rendered correctly (large value). Effective-at-UTC is a formatted instant and asserted via `time[dateTime]`/rendered presence (Arabic locale formatting is locale-driven). Event badge is an i18n label and asserted as rendered.

## Review verdicts

- plan-reviewer: GO (after one NO-GO round; required gaps addressed: concrete matchMedia stub, prompt-named notes path, concrete every-field mapping, removed duplicate coverage, structural compact assertions)
- code-reviewer: GO (2 Optional: grantor/subject assertions could be more row/column-scoped; no Required/Critical)
- coverage-auditor: GO (3 Optional: could also assert deactivated summary badge/noRoles explicitly and wide empty-state not in this file; no new uncovered production branches)
- devsecops: GO (no findings; synthetic data only, no secrets/PHI, no deps/workflows)
- qa-reviewer: GO (acceptance mapping honest, non-applicable cases correctly identified, evidence present with tested revision and 100% check.sh pass; 2 Optional)

## Findings

- `StaffHistoryView` is a pure presentational component (no fetch/submit/dialog/async state). The task text requested submit/double-click, HTTP 401/403/409/500, post-unmount async response, and dialog-focus-return cases; these behaviors do not exist in the component and were not fabricated.
- `useBreakpoint()` falls back to expanded when `matchMedia` is unavailable; compact tests must stub `matchMedia` to return `matches:false` for medium/expanded queries and clean up with `vi.unstubAllGlobals()`.
- Both wide and compact layouts expose a region named by staffHistory; compact is distinguished structurally by the `.card-list` div region, `data-breakpoint="compact"` on the section, absence of the wide single table named staffHistory, and per-event card table captions.

## Lessons for workers

- For staff-web edge-case test-only tasks, read the component first and map requested cases to real behavior; list non-applicable requested cases explicitly in notes instead of asserting nonexistent submit/fetch/dialog behavior.
- For compact-layout tests, stub `window.matchMedia` to return `matches:false` for `BREAKPOINT_MEDIA_QUERIES.medium` and `.expanded` and always `vi.unstubAllGlobals()` in `afterEach()`.

## Why this is not finished

Not applicable / not asserted (requested by task text but component has no such behavior; no source change in scope):

- Double-click on submit sends one request: `StaffHistoryView` has no form, submit button, click handler, or network call (pure render of props).
- 401/403/409/500 responses show matching state with words and not only colour: component has no fetch/error states; it renders provided events only.
- Response arrives after page was closed (no warning, no state update): component has no async work, effects, or state updates from responses.
- Focus returns to the control 
