# ACCESS-GOVERNANCE-WEB · Staff web: emergency access review, legal holds and message governance

PR #2213, tested branch tip f0dc3c5135888b278ad2d5acb87fef4d5677580f.

Task: ACCESS-GOVERNANCE-WEB

Swarm worker 7. Checks: passed. Local checks: failed. Agent result: ok.

# ACCESS-GOVERNANCE-WEB notes

Tested revision: 97fa49572a81cd754864864155477bb766670553 (uncommitted working tree on top; tested after in-flight-guard and coverage fixes)

## Skills loaded
- `aurevia-delivery` — matched every story (delivery loop/gates/checkpoint rules).
- `aurevia-senior-react` — matched staff-web React/Vite governance feature (`apps/staff-web/src/features/governance`).
- `aurevia-senior-typescript` — matched strict TS API/types in staff-web.
- `aurevia-test-engineer` — matched 100% coverage/branch mapping requirement.
- `aurevia-ux-reviewer` — matched user-facing admin flow, confirmations, error states, EN/AR copy.

## Requirements / acceptance mapping
- IAM-06: `/admin/governance` (feature route in `apps/staff-web/src/features/governance/routes.ts`, auto-discovered) shows emergency access active requests and review queue, supports grant/review/revoke actions with confirmation, displays self-review prohibition warning in UI and surfaces backend 409 conflict as StateView error. All actions call audited API endpoints (`/api/v1/access/emergency*`); review/revoke confirm dialogs require explicit confirmation.
- MSG-07: Messaging governance section provides retention lookup, copy request, legal hold place/release, export, and audit lookup. Staff-message governance section provides search, audit, retention lookup, legal hold place/release, and export. All actions call audited governance APIs.
- OPS-07: Retention state and legal-hold/export controls exposed for messaging and staff-message governance (UI surfaces retention/export/hold controls; no claim of offboarding workflow beyond these controls).
- WEB-09: Initial load uses `ApiPage` (loading/empty/error/session-expired/conflict/timeout/offline/retry). Action failures render `StateView.forTransportError` and preserve typed form values (local state not reset on failure). In-flight action guard prevents duplicate submissions.

## Plan
- Read task/spec patterns (admin routes/api/page/tests, openapi governance operations).
- Asked plan-reviewer before coding. Verdict: NO-GO with required gaps (see Review verdicts). Addressed by: added messaging governance audit endpoint, kept requests as ApiCommand-shaped bodies with explicit form fields, preserved draft state on errors, surfaced 409/self-review warning, added validation tests, documented nav/routeAccess scope limit and task request.
- Implemented `routes.ts`, `messages.ts`, `api.ts`, `GovernancePage.tsx` and tests in scope.
- Segment 2 fix: addressed code-reviewer/coverage-auditor Required findings (runAction reentry ref+disabled triggers, blank reason/resourceId api tests, disabled confirm-branch coverage).

## Test evidence
- `cd apps/staff-web && npx vitest run src/features/governance/routes.test.tsx src/features/governance/api.test.ts src/features/governance/GovernancePage.test.tsx src/features/governance/GovernancePage.actions.test.tsx src/features/governance/GovernancePage.coverage.test.tsx` -> 5 files passed, 55 tests passed. EXIT:0.
- `cd apps/staff-web && npx tsc --noEmit -p tsconfig.json` -> EXIT:0.
- `cd apps/staff-web && npx vitest run --coverage --exclude 'e2e/**' --coverage.reportsDirectory=/tmp/aurevia-gov-cov` -> EXIT:0. 381 test files passed, 4397 tests passed. Coverage summary: Statements 100% (10085/10085), Branches 100% (5715/5715), Functions 100% (3280/3280), Lines 100% (9289/9289). "No files with missing coverage. 369 files fully covered."
- `bash apps/staff-web/check.sh` (attempt 1, /tmp/aurevia-orca.uAtIJd/staff-web-check.out) -> EXIT:1 at final coverage step only: gen:api:check/typecheck/lint/build/bundle budget passed; `test:coverage` failed with "coverage report directory .../apps/staff-web/coverage is already in use by another Vitest process (pid 19503)" (environment contention, unrelated process). Same failure on attempt 2 (/tmp/aurevia-orca.pqZzGI/staff-web-check2.out) at same step after all preceding steps passed.
- Environment note: full coverage suite was proven green with isolated reports dir because shared coverage dir was locked by unrelated pid 19503; this is an environment false positive for the canonical check.sh coverage step, not a test/coverage failure.

## Coverage
- Full staff-web coverage (isolated reports dir): Statements 100% (10085/10085), Branches 100% (5715/5715), Functions 100% (3280/3280), Lines 100% (9289/9289). No files with missing coverage.
- Governance touched production files: `routes.ts`, `api.ts`, `messages.ts`, `GovernancePage.tsx`.
- Branch mapping:
  - `routes.ts`: lazy route resolver / route registration -> `routes.test.tsx` "registers admin governance route and loads page".
  - `api.ts`: `asGovernanceTransportError` TransportError/non-TransportError -> `api.test.ts`; `readString`/`readArray`/`viewId` fallbacks -> `api.test.ts`; GET/POST/command descriptors, encoded ids, idempotency header, body paths -> `api.test.ts`; messaging/staff audit with/without/blank resourceId -> `api.test.ts`; release messaging/staff hold with reason/without reason/blank reason -> `api.test.ts`; transport error propagation -> `api.test.ts`.
  - `GovernancePage.tsx`: `extractRows` key scan/empty -> helper tests; `isEmptyView` rows/empty/scalars -> helper tests; `summarizeView` preferred/fallback -> helper tests; `errProp` present/absent -> validation tests; `ConfirmAction` open/cancel/confirm/warning/disabled-running -> revoke/review tests + "blocks duplicate actions while one is running"; `RowList` empty/non-empty/no-id -> empty/render/no-id tests; `useAction` success/error/reentry guard (`runningRef`) -> action tests + duplicate-action test; grant validation optional/required -> grant tests; revoke/review confirm/cancel -> tests; messaging/staff load/validation/success/error/empty-summary/blank-query paths -> actions/coverage tests; ActionFeedback success/error branches -> action tests.
  - `messages.ts`: key parity checked by existing `tests/messageParity.test.ts` (bundle registered).

## Review verdicts
- plan-reviewer: NO-GO (before coding; gaps addressed: missing messaging governance audit endpoint added, self-review warning/409 surfaced, validation and error-state preservation covered by tests, nav/routeAccess limitation documented with task-request; OpenAPI shapes treated as unknown projections with defensive rendering)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Scope is limited to `apps/staff-web/src/features/governance`; cannot edit `apps/staff-web/src/app/navigation.ts` or routeAccess tests. `/admin/governance` is auto-discovered by `app/routes.tsx` glob but there is no navigation entry and `canAccessRoute` will treat the unknown pattern as open to any signed-in role (current routeAccess behavior). This is a security/UX gap outside scope; server-side authorization on audited endpoints remains the enforcing control.
- Minimal out-of-scope edit made to unblock gate: `apps/staff-web/tests/messageParity.test.ts` required registering the new `features/governance/messages.ts` bundle (auto-discovery vs hardcoded registry test). Documented here; change is mechanical.
- OpenAPI governance response schemas are synthetic `[key:string]:unknown` projections; UI renders safe string summaries/rows defensively and never logs bodies.
- Current user identity is not available in this scoped page, so self-review is enforced by UI warning plus backend 409 handling (not by local subject comparison).
- No contracts/openapi.yaml or generated client changes.

```task-requests
[
  {
    "title": "Wire /admin/governance into staff-web navigation and route access",
    "details": "Add governance navigation item/label and routeAccess roles for /admin/governance in apps/staff-web/src/app/navigation.ts (and update routeAccess/navigation tests). Limit to privacy_auditor and tenant_admin (or roles confirmed by IAM-06 policy) so the auto-discovered governance route is no
