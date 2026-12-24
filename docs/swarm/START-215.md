# START-215 · Staff web: edge-case test for `duplicates/DuplicatesPage`

PR #2049, tested branch tip 908e9c37bf70fc47676e15b5a80059e240a942b2.

Task: START-215

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary

Add edge-case Vitest coverage for `apps/staff-web/src/features/duplicates/DuplicatesPage.tsx` (WEB-09, UX-01). New test-only file `apps/staff-web/src/features/duplicates/DuplicatesPage.edge.test.tsx`; no production source, existing tests, or dependencies changed.

Acceptance mapping:
- Very long text and Arabic/mixed-script values in visible worklist/detail fields: renders long Arabic/Latin/mixed-script values across names, MRNs, language, conflict field/values, dependency reference, dry run, review id, and opened-by subject.
- Right-to-left layout of the page: Arabic locale detail view asserts `document.documentElement.dir === 'rtl'` and Arabic-labeled page/detail regions/controls render.
- Double click on submit sends one request: not re-added (existing `DuplicatesPage.test.tsx` already proves "sends only one approval for two rapid submits"; plan-reviewer required avoiding redundant case).
- Response arrives after the page was closed (no warning, no state update): deferred worklist response resolved after unmount; asserts empty container (no stale render) and no act/unmounted/state-update console noise.
- 401/403/409/500 responses show matching state with words and not only colour: parameterized worklist-load TransportError kinds (`session-expired`, `forbidden`, `conflict`, `server`) assert worded heading + worded detail + `role="alert"` (semantic), plus correlation id for server. Adds the missing 409/conflict worklist case and alert/detail delta beyond existing heading-only checks.
- Focus returns to the control that opened a dialog: not applicable (no dialog exists); recorded below.

## Requirements

- WEB-09 (resilient screen states, worded/non-color errors, safe async behavior)
- UX-01 (English/Arabic, RTL, accessibility semantics)

## Test evidence

Tested revision: 0dd3fd97661346ea48525f32b50d5564a8bf339e

Commands run (staff-web canonical gate):
- `bash apps/staff-web/check.sh` (EXIT=0)

Typecheck final lines (from check):
```
> aurevia-staff-web@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json

> aurevia-staff-web@0.1.0 lint
> eslint . --max-warnings 0

> aurevia-staff-web@0.1.0 build
> tsc --noEmit -p tsconfig.json && vite build
```

Check tail (final result):
```
 Test Files  299 passed (299)
      Tests  3321 passed (3321)

^[[34m % ^[[39m^[[2mCoverage report from ^[[22m^[[33mv8^[[39m
No files with missing coverage.
286 files fully covered.

=============================== Coverage summary ===============================
Statements   : 100% ( 5784/5784 )
Branches     : 100% ( 2900/2900 )
Functions    : 100% ( 1910/1910 )
Lines        : 100% ( 5557/5557 )
================================================================================
EXIT=0
```

## Coverage

- Command: `bash apps/staff-web/check.sh` (includes `npm run test:coverage` with 100% thresholds).
- Result: 100% statements/branches/functions/lines (5784/5784, 2900/2900, 1910/1910, 5557/5557). No files with missing coverage.
- New/changed production source branches: none (test-only change; no production source modified). Existing 100% coverage on `DuplicatesPage.tsx`/`DuplicatesScreen.tsx` unchanged.
- New test branches/assertions: each added case is an explicit assertion (rendered text presence, `dir===rtl`, alert role + worded detail, empty container/no warning after unmount). No source branch added.

## Review verdicts

- plan-reviewer: GO (after addressing required gaps: removed redundant double-submit case, added missing 409 worklist case + worded-detail/alert delta, strengthened unmount observable assertion, recorded dialog case as N/A)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings

- `DuplicatesPage.tsx`/`DuplicatesScreen.tsx` have no dialog/modal; the requested "focus returns to the control that opened a dialog" case is not applicable to current behavior.
- Existing `DuplicatesPage.test.tsx` already covers double approval submit; duplicate was intentionally not added.
- Worklist 401/403/500 heading cases existed; the new edge test adds missing 409 worklist mapping and alert-role + worded-detail evidence.

## Lessons for workers

- For staff-web edge-case tasks, check existing tests before adding "double click/submit" cases to avoid redundant coverage; use `getAllByText` when long synthetic values appear in both identity cards and confirmation controls.
- `ApiPage` labels render as section/region labels in this page; assert the actual role (region vs heading) used by the UI.

## Why this is not finished

- Not applicable / cannot be proven by current UI: "focus returns to the control that opened a dialog" — `apps/staff-web/src/features/duplicates/DuplicatesPage.tsx` and `DuplicatesScreen.tsx` contain no dialog and no control that opens one (only inline buttons/forms). No assertion was faked; no source was changed per task instructions.
