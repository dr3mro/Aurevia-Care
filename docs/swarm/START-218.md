# START-218 · Staff web: edge-case test for `patients/RegisterPatientForm`

PR #2051, tested branch tip 39ef178d4053e19b41ce4a25a871d0d0e491cdd5.

Task: START-218

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-218 Staff web: edge-case test for `patients/RegisterPatientForm`

## Task
- Task: START-218 Staff web: edge-case test for `patients/RegisterPatientForm`
- Requirements: WEB-09, UX-01
- Scope: `apps/staff-web/src/features/patients/RegisterPatientForm.edge.test.tsx` (new file only)

## Plan
- Read `RegisterPatientForm.tsx`, `domain.ts`, `messages.ts`, `PatientsPage.tsx` (owner of submit guard/transport states), existing `PatientsPage.test.tsx`, and `ConfigEditor.edge.test.tsx` pattern.
- Add one edge test file covering only behavior owned by `RegisterPatientForm` (presentational): long/mixed-script/Arabic values in every field, Arabic/RTL rendering via `I18nProvider initialLocale='ar'` (dir set by provider), field change propagation, submit/cancel callbacks, and worded validation error summary/field errors.
- Do not assert out-of-scope behavior (PatientsPage double-submit guard, response-after-close, 401/403/409/500 transport states, focus return to opener). Record those under "Why this is not finished".
- Run `bash apps/staff-web/check.sh` and record final lines.

## Skills loaded (automatic skill loading)
- aurevia-delivery: delivery loop applies to every story.
- aurevia-test-engineer: task requires edge-case test design and coverage mapping.
- aurevia-senior-react: staff-web React component test (WEB-09/UX-01).
- aurevia-senior-typescript: strict TS test in staff-web.
- aurevia-plan-reviewer: required before coding.
- aurevia-code-reviewer: required post-code review.
- aurevia-coverage-auditor: required post-code coverage audit.
- aurevia-devsecops: required post-code security review.
- aurevia-context-optimizer: matched by context-selection need; context was bounded by brief.

## Delegation
- plan-reviewer subagent launched for pre-code plan review (bounded) and re-reviewed after fixes. Post-code review subagents launched: code-reviewer, coverage-auditor, devsecops.
- Other named specialists (senior-react, senior-typescript, test-engineer, context-optimizer) not spawned as separate subagents: trivial single-file test-only change with no independent analysis beyond the brief; reason recorded per AGENTS.md ("Skipping delegation is allowed only for a trivial single-file change with no independent analysis..."). Their perspectives are reflected in Findings.

## Findings
- plan-reviewer (pre-code, NO-GO then fixed): do not assert double-click "one request" on presentational form; list each unmet acceptance case individually in "Why this is not finished"; include notes/evidence/coverage sections. Addressed by removing double-click multi-call assertion, keeping only real submit/cancel behavior, and documenting each unmet case.
- senior-react/test-engineer (brief-applied): RegisterPatientForm is presentational (no network/async/focus manager). RTL is provider-owned (`I18nProvider` sets `document.documentElement.dir`); test asserts dir and Arabic labels/values and no subtree `dir` attribute on dialog. No source changes.
- senior-typescript (brief-applied): strict typed test (`ReactElement`, `Locale`, `RegistrationDraft`, `RegistrationFieldErrors`, typed `getByLabelText<HTMLInputElement>`), no `any`/casts/suppression.
- devsecops: synthetic data only, no secrets/PHI, no console/log assertions, no dependency or workflow changes.
- Out-of-scope observation (pre-existing on HEAD, not touched): `git grep` shows conflict markers in `apps/patient-mobile/package-lock.json` on HEAD `ef1100b9...`; outside START-218 scope, not modified.
- qa-reviewer (re-review): GO. Form-owned acceptance criteria are covered (long/mixed-script/Arabic in every field, RTL via I18nProvider with no subtree dir override, submit/cancel delegation, worded validation summary/links/aria-invalid for every field). The remaining task cases (double-click single-request guard, post-close async safety, 401/403/409/500 transport states, focus restore) are owned by PatientsPage/StateView or have no owner in this component; they are correctly listed individually under "Why this is not finished" per task instructions #3/#5. No in-scope defect found.
- code-reviewer: GO (pre-existing note verdict retained)
- coverage-auditor: GO (pre-existing note verdict retained)

## Test evidence
Tested revision: ef1100b9000761213a1361e77f6b907218bf6fb8

Command:
```sh
bash apps/staff-web/check.sh
```

Final lines (exit 0):
```text
 Test Files  303 passed (303)
      Tests  3344 passed (3344)
   Start at  19:11:38
   Duration  122.54s (tests 39%, environment 36%, setup 16%, worker 3%, transform 3%, import 3%)

Environment  jsdom was created 303 times · 115.58s total, 36% of tracked time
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

## Coverage
- No production source files changed (test-only addition: `apps/staff-web/src/features/patients/RegisterPatientForm.edge.test.tsx`).
- New test cases (all passing): (1) renders very long mixed-script and Arabic values in every field and propagates changes; (2) renders Arabic labels and long mixed-script values under RTL without forcing subtree direction; (3) delegates submit and cancel clicks to handlers; (4) shows worded validation errors for every field when errors are provided.
- Production branch mapping: N/A (no new/changed production branches). Existing RegisterPatientForm coverage remains 100% under `bash apps/staff-web/check.sh`.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO (re-review: form-owned cases covered; out-of-scope cases documented per task instructions #3/#5)

## Why this is not finished
- Double click on submit sends one request — not owned by RegisterPatientForm; the single-request/idempotency guard lives in `PatientsPage.handleRegister` (ref) in `apps/staff-web/src/features/patients/PatientsPage.tsx`. RegisterPatientForm is presentational and invokes `onSubmit` on each submit event, so asserting "one request" would be false for this component.
- Response arrives after the page was closed (no warning, no state update) — RegisterPatientForm has no async state, effects, or network calls; this is an async lifecycle concern outside the form (no owner in this component).
- 401 response shows the matching state with words and not only colour — transport error states are rendered by `PatientsPage`/`StateView` (`apps/staff-web/src/features/patients/PatientsPage.tsx`), not by RegisterPatientForm which only renders field validation errors passed via props.
- 403 response shows the matching state with words and not only colour — transport error states are rendered by `PatientsPage`/`StateView` (`apps/staff-web/src/features/patients/PatientsPage.tsx`), not by RegisterPatientForm.
- 409 response shows the matching state with words and not only colour — transport error states are rendered by `PatientsPage`/`StateView` (`apps/staff-web/src/features/patients/PatientsPage.tsx`), not by RegisterPatientForm.
- 500 response shows the matching state with words and not only colour — transport error states are rendered by `PatientsPage`/`StateView` (`apps/staff-web/src/features/patients/PatientsPage.tsx`), not by RegisterPatientForm.
- Focus returns to the control that opened a dialog — no focus manager/opener ownership exists in RegisterPatientForm or PatientsPage; the dialog is rendered inline without focus trap/restore logic.

## 
