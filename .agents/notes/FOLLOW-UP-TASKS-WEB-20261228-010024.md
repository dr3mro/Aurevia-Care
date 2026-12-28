## Summary
Implemented the new `apps/staff-web/src/features/followups` feature for CLN-06/WEB-09. Staff can suggest a follow-up (shows suggested date/time zone/basis/interval/rule explanation/version), record an explicit override with required reason, and explicitly confirm booking (separate action, sends If-Match version). Care-team tasks can be listed by suggestion, created, and completed with outcome. Tenant-owned panel state is cleared on active-organization change by keying the panel in `FollowUpsPage`. Typed inputs are preserved on command errors; transport errors render `StateView.forTransportError` with retry/reload/compare/copy actions. No OpenAPI, backend, or navigation files changed.

Skills loaded (auto): aurevia-delivery (task is a story/swarm delivery loop); aurevia-senior-react (staff-web React/Vite UI in scope); aurevia-senior-typescript (strict typed TS models/API in scope); aurevia-context-optimizer (needed bounded context/read-first map); aurevia-test-engineer (test-first/coverage matrix required); aurevia-plan-reviewer (plan review before coding required); aurevia-code-reviewer (post-code review required); aurevia-coverage-auditor (100% branch coverage required); aurevia-devsecops (tenant/idempotency/no-PHI review required).

## Requirement IDs
- CLN-06
- WEB-09

## Acceptance criteria mapping
- CLN-06 suggest follow-up date with rule explanation: `FollowUpsPanel` calls `suggestFollowUp` and renders `suggestedDate`, `timeZone`, `basis`, `intervalDays`, `ruleExplanation`, `version`.
- CLN-06 authorized override with reason/provenance: override form requires requested date + reason; `overrideFollowUp` posts both; success renders returned override provenance (actor/recordedAt/original/replacement/reason) and updated suggestion.
- CLN-06 booking only after explicit confirmation: `Confirm booking` button is a separate explicit action; it calls `confirmFollowUp` with `If-Match` version only on click and renders confirmed/bookingId.
- CLN-06 care-team tasks owner/due/outcome and complete: tasks list renders owner/dueDate/instruction/status/outcome; open tasks have outcome input and explicit complete action calling `completeFollowUpTask`.
- WEB-09 loading/empty/error/conflict/session-expired/timeout states: tasks show loading/empty; transport failures render `StateView.forTransportError` (covers session-expired/forbidden/conflict/precondition/timeout/offline/server/etc.); conflict shows compare/copy/reload and preserves typed drafts.
- WEB-09 unsaved changes asks first: `useUnsavedGuard` attaches beforeunload while any draft/outcome is dirty; cleared after successful saves that clear drafts.
- WEB-09 tenant change clears tenant-owned state: `FollowUpsPage` keys `FollowUpsPanel` by `organizationId`.

## Files changed
- apps/staff-web/src/features/followups/api.ts (new)
- apps/staff-web/src/features/followups/messages.ts (new)
- apps/staff-web/src/features/followups/messages.test.ts (new)
- apps/staff-web/src/features/followups/FollowUpsPanel.tsx (new)
- apps/staff-web/src/features/followups/FollowUpsPage.tsx (new)
- apps/staff-web/src/features/followups/routes.ts (new)
- apps/staff-web/src/features/followups/index.ts (new)
- apps/staff-web/src/features/followups/followUps.test.tsx (new)
- apps/staff-web/tests/messageParity.test.ts (updated: register new followups messages bundle; required by existing parity gate)
- .agents/notes/FOLLOW-UP-TASKS-WEB-20261228-010024.md (new)

## Test evidence
Tested revision: 0354459daa7c8fc6e9c400bef848d704ff2512bc

Commands run:
- `cd apps/staff-web && npx vitest run --coverage --coverage.reporter=text --coverage.include='src/features/followups/**' src/features/followups/followUps.test.tsx src/features/followups/messages.test.ts`
  Final lines:
  - `Test Files  2 passed (2)`
  - `Tests  40 passed (40)`
  - `Statements   : 100% ( 204/204 )`
  - `Branches     : 100% ( 103/103 )`
  - `Functions    : 100% ( 70/70 )`
  - `Lines        : 100% ( 186/186 )`
- `bash apps/staff-web/check.sh` (includes gen:api:check, typecheck, lint, build, coverage tests)
  Final lines: PENDING (running)

## Coverage
Targeted followups coverage command (100%): `cd apps/staff-web && npx vitest run --coverage --coverage.reporter=text --coverage.include='src/features/followups/**' src/features/followups/followUps.test.tsx src/features/followups/messages.test.ts` -> 100% statements/branches/functions/lines for all followups files.

Branch/test map:
- api.ts suggest POST /suggest + tenant + idempotency + body: `suggests a follow-up with tenant, idempotency and body`.
- api.ts override POST /{id}/override encoded + tenant + idempotency + body: `overrides a follow-up with encoded id, tenant, idempotency and body`.
- api.ts confirm POST /{id}/confirm encoded + If-Match + idempotency + empty body: `confirms a follow-up with If-Match, idempotency and encoded id`.
- api.ts list GET /{id}/tasks encoded + tenant, no idempotency: `lists follow-up tasks with tenant header and encoded id`.
- api.ts create task POST + idempotency + body: `creates a follow-up task with tenant, idempotency and body`.
- api.ts complete task POST encoded + idempotency + body: `completes a follow-up task with tenant, idempotency and encoded task id`.
- messages fallback locale branch (`messages[locale] ?? en`): `messages.test.ts` resolves en/ar and unknown locale fallback.
- FollowUpsPanel suggest validation missing field: `validates required suggestion fields and does not submit`.
- FollowUpsPanel suggest success + task load: `suggests a follow-up, renders rule/date, and loads tasks`.
- FollowUpsPanel suggest transport error + retry: `surfaces suggest transport error and retries while preserving typed input`.
- FollowUpsPanel suggest non-TransportError: `surfaces non-TransportError suggest failures as server error`.
- FollowUpsPanel override missing reason/date validation: `requires override reason/date and preserves typed values` and `shows override request-date validation when reason is present but date missing`.
- FollowUpsPanel override success: `submits override and renders updated suggestion/provenance`.
- FollowUpsPanel override conflict compare/copy/reload + keeps typed reason: `keeps typed override reason on conflict and shows compare/copy/reload actions`.
- FollowUpsPanel override non-conflict transport error + retry: `surfaces override non-conflict transport error and preserves draft`.
- FollowUpsPanel confirm success: `confirms an explicit booking and shows confirmed state`.
- FollowUpsPanel confirm stale conflict keeps typed reason: `shows conflict on stale confirm and preserves typed override reason`.
- FollowUpsPanel session-expired 401: `shows session-expired state on 401`.
- FollowUpsPanel forbidden 403: `shows forbidden state on 403`.
- FollowUpsPanel timeout error + retry: `shows error state on timeout and supports retry action`.
- FollowUpsPanel tasks empty: `shows empty tasks state`.
- FollowUpsPanel tasks load error + retry: `shows task load error and retries`.
- FollowUpsPanel refresh tasks: `refreshes tasks manually`.
- FollowUpsPanel create task validation: `validates create task fields`.
- FollowUpsPanel create task success: `creates a task and renders it`.
- FollowUpsPanel create task error + retry keeps draft: `keeps create-task draft on transport error and retries`.
- FollowUpsPanel complete task validation missing outcome: `validates completion outcome and completes a task`.
- FollowUpsPanel complete task success / non-matching map branch / null intervalDays / completed outcome display: `renders null intervalDays and completed task outcome` and `validates completion outcome and completes a task`.
- FollowUpsPanel complete task error + retry keeps outcome: `keeps completion outcome on transport error and retries`.
- FollowUpsPanel confirmed disables override/confirm: `disables override and confirm after confirmation`.
- FollowUpsPanel unsaved guard dirty/clean after save: `warns on beforeunload when dirty and not when clean`.
- FollowUpsPanel no-suggestion initial state: `shows no-suggestion guidance initially`.
- FollowUpsPanel reload conflict before suggestion exists clears error (no suggestion reload branch): `reload on conflict before suggestion exists just clears error`.
- FollowUpsPage org-change clears state by key: `renders panel and clears tenant-owned state on org change`.
- routes lazy loader + route export: `lazy route resolves to the follow-ups page` and index/routes export test.
- index exports/noopRetry: `exports the public surface and route`, `exports a noop retry helper`.

## Review verdicts
- aurevia-plan-reviewer: NO-GO (initial plan; required gaps addressed in implementation/tests: branch-complete tests, beforeunload unsaved guard, exact gate command recorded, confirm body/If-Match/encoding asserted, task lifecycle/error/retry states covered, validation for all required fields covered)
- aurevia-code-reviewer: GO (after fixes: latestRef for retry state, confirm-conflict clears instead of stale If-Match retry, context-aware copy/compare, mutual confirm/override disable). Optional: compare button is inert for task-context conflicts because StateView still renders it; compare state is only set for non-task context.
- aurevia-coverage-auditor: NO-GO (missing disabled-field assertions for confirmed override inputs; missing pending task-loading indicator assertion). Addressed with tests.
- aurevia-devsecops: GO (optional: idempotency key generated per call, not reused across retry; still present on every POST)

## Findings
- Plan reviewer required: design for 100% branch coverage, add unsaved-changes guard (WEB-09), record exact gate command, specify confirm empty-body+If-Match+encoding, define task-list lifecycle/conflict-keep-typed-work, validate all required fields. Addressed.
- Senior React: keep panel state local, key panel by org for tenant clear, use StateView.forTransportError with onRetry/onReload/onCopy/onCompare/onSignIn, keep drafts on conflict, avoid dead guards for coverage. Addressed.
- Senior TypeScript: use explicit interfaces matching Java records, no any/casts, encode path ids, If-Match on confirm, idempotency on writes. Addressed.
- Test engineer: cover all 6 API descriptors, messages parity, suggest/override/confirm/task flows, 401/403/409/timeout, empty tasks, org clear, unsaved guard, lazy route. Addressed.
- Code reviewer (NO-GO): stale retry closures; non-context-aware conflict recovery; confirm+override concurrency. Fixed by reading latest state via ref, clearing confirm-conflict retry instead of resending stale version, context-aware copy/compare, and disabling override/confirm during the other action.
- Coverage auditor (NO-GO): missing confirmed-field disabled assertions and pending loading indicator assertion. Added tests.
- DevSecOps (GO, optional): POST idempotency keys are fresh per call (not reused on retry) but present on every POST; acceptable for this slice.
- Out of scope but required by gate: `apps/staff-web/tests/messageParity.test.ts` updated to register the new `followups/messages.ts` bundle; otherwise `bash apps/staff-web/check.sh` fails on message parity registry.

## Why this is not finished
- `bash apps/staff-web/check.sh` was still running when this note was first written; final result must be pasted below.
- Required post-code reviewer GO verdicts (code-reviewer, coverage-auditor, devsecops) are pending.
