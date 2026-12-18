# START-213 · Staff web: edge-case test for `chart/NoteEditor`

PR #2044, tested branch tip 92be94da840923c8d22a6e8373db4a8f61e43b4d.

Task: START-213

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-213 — Staff web: edge-case test for `chart/NoteEditor`

## Story
- Task: START-213 (Staff web: edge-case test for `chart/NoteEditor`)
- Requirements: WEB-09, UX-01
- Scope: `apps/staff-web/src/features/chart/NoteEditor.edge.test.tsx` (new test file only)

## What changed
- Added `apps/staff-web/src/features/chart/NoteEditor.edge.test.tsx` with edge-case coverage for existing `NoteEditor` behavior (no production source changes).
- Cases covered (existing behavior only):
  - Very long mixed Arabic/Latin text rendered in every SOAP field (`subjective`, `objective`, `assessment`, `plan`) for an editable draft.
  - Very long mixed Arabic/Latin text rendered in every SOAP field for a signed read-only revision.
  - Arabic locale RTL rendering (`document.documentElement.dir === 'rtl'`), Arabic chart/SOAP labels, and mixed-script values preserved.
  - Stale-version/conflict banner (`conflict` prop) shows worded recovery actions (Compare / Reload / Copy my changes) and conflict detail text while typed SOAP field content remains visible.

## Acceptance mapping
- WEB-09 (resilient screens / conflict keeps typed work, compare-reload-copy): asserted conflict banner renders worded recovery actions and detail text and SOAP textarea values remain present/unchanged while conflict is shown. Transport-state mapping (401/403/500/session-expired) is not owned by NoteEditor (see "Why this is not finished").
- UX-01 (Arabic/RTL/mixed-script clinical text): asserted RTL direction under Arabic locale, Arabic labels render, and long mixed Arabic/Latin content renders in every SOAP field for both draft and signed revisions.

## Test evidence
Tested revision: ff154630896547aaf5637bebda8ad717ba1fefdb

Commands run (targeted):
- `cd apps/staff-web && npx vitest run src/features/chart/NoteEditor.edge.test.tsx`

Targeted test final lines:
```
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:40:35
   Duration  861ms (environment 42%, tests 25%, transform 18%, setup 12%, import 3%, worker 1%)
```

Full staff-web gate:
- `bash apps/staff-web/check.sh` (repo root, exit 0)

Typecheck final lines (from `apps/staff-web/check.sh` output; `tsc --noEmit -p tsconfig.json` completed with no `error TS` lines):
```
> aurevia-staff-web@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json
```

`apps/staff-web/check.sh` final lines (exit 0):
```
 Test Files  299 passed (299)
      Tests  3318 passed (3318)
   Start at  13:41:49
   Duration  140.57s (environment 39%, tests 37%, setup 16%, worker 3%, transform 3%, import 2%)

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
EXIT:0
```

## Coverage
- Test-only change; no production source files changed, no production branches added/changed.
- New test assertions cover existing NoteEditor rendering branches/paths:
  - Editable draft SOAP fields render/readOnly=false with long mixed-script values (all 4 fields) — `renders very long mixed Arabic/Latin text in every SOAP field for an editable draft`.
  - Signed readOnly SOAP fields render/readOnly=true with long mixed-script values (all 4 fields) — `renders very long mixed Arabic/Latin text in every SOAP field for a signed revision`.
  - Arabic locale RTL + Arabic labels + mixed-script values visible (all 4 fields) — `renders RTL Arabic layout with Arabic labels and preserves mixed-script field values`.
  - Conflict banner visible path (`conflict === true`) with worded compare/reload/copy actions and SOAP content preserved — `shows conflict recovery actions as words while keeping typed SOAP content visible`.
- No uncovered production branches introduced (no source edits). Full staff-web 100% coverage gate passed (see Test evidence).

## Review verdicts
- plan-reviewer: NO-GO (initial; gaps addressed: notes path clarified, double-click/transport/dialog cases dispositioned with evidence, no fabricated assertions)
- plan-reviewer: GO (follow-up after gaps addressed)
- code-reviewer: GO (Optional: shared noop vi.fn() harmless now; per-test spies would avoid coupling if later asserted)
- coverage-auditor: GO (test-only; no production branches changed; optional notes only on noop reuse/redundant getByRole/draft-editable-during-conflict assertion)
- devsecops: GO (synthetic fixtures only; no PHI/secrets/credentials found)
- devsecops: GO (synthetic fixtures only; no PHI/secrets/credentials found)
- qa-reviewer: GO (independent matrix confirmed claimed cases verified by tool evidence + code inspection; unmapped transport/dialog/close/unsaved cases correctly outside NoteEditor boundary; no PHI/secrets; no required findings)

## Findings
- Notes path mismatch in task text: task says `docs/pr/notes/<task-id>.md` but AGENTS.md/prompt requires `.agents/notes/<task-id>-<timestamp>.md`; this note uses the prompt-named path as required.
- `NoteEditor` is presentational (props-driven). It has no network/transport, no async state, no dialog, and no focus management; several task-listed cases are not owned by this component (detailed below).
- Existing `components.test.tsx` already covers some RTL/conflict cases; this edge test adds long mixed Arabic/Latin values across all four SOAP fields for both editable draft and signed readOnly states, and confirms conflict recovery keeps SOAP content visible.

## Lessons for workers
- For edge-case tests on presentational components, map each requested case to a real prop/state boundary; if the component has no transport/dialog/async boundary, assert only existing behavior and document the missing boundary with file evidence instead of fabricating a pass.

## Why this is not finished
Scoped deliverable completed (new edge-case test added; targeted vitest and `bash apps/staff-web/check.sh` pass; required reviewer verdicts GO). The following task-requested cases remain unmapped because the behavior is not owned by this presentational component (no source change made, per task instructions):

Requested cases not assertable in `NoteEditor` (no assertion added; behavior not owned by this component):
- "Double click on submit sends one request": not assertable as stated. `NoteEditor.tsx` SignaturePanel wires `Button onClick={onSign}` directly (no debounce, no in-flight disable, no request/transport). There is no request boundary in this component, so "one request" cannot be proven here; asserting call count would not prove transport dedupe. No assertion added.
- "401, 403, 409 and 500 responses show the matching state with words and not only colour": 401/403/500 not owned by NoteEditor (no fetch/transport, no `StateView.forTransportError` wiring; component only renders passed props). 409/stale-version conflict is partially owned via `conflict` prop and was asserted (worded compare/reload/copy + detail + content preserved). No 401/403/500 assertions added.
- "Response arrives after the page was closed (no warning, no state update)": not owned by NoteEditor (no async request/effect, no unmount warning/state update logic). No assertion added.
- "Focus returns to the control that opened a dialog": not owned by NoteEditor (no dialog, no opener/focus management code). No assertion added.
- "Leaving with unsaved changes asks first" / other WEB-09 states (session expired/timeout/offline/loading/empty/forbidden): not owned by NoteEditor; these are handled by page/state-view layers, not this presentational editor. No assertion added.

Next step (if needed): wire/test these behaviors at the page/container layer that owns transport and dialogs (e.g., chart note page) with an integration/e2e test.
