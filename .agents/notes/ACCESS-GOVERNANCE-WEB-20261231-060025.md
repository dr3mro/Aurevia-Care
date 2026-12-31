# ACCESS-GOVERNANCE-WEB notes

Tested revision: 97fa49572a81cd754864864155477bb766670553 (uncommitted working tree; full staff-web check rerun in progress)

## Requirements / acceptance mapping
- IAM-06: `/admin/governance` (feature route in `apps/staff-web/src/features/governance/routes.ts`, auto-discovered) shows emergency access active requests and review queue, supports grant/review/revoke actions with confirmation, displays self-review prohibition warning in UI and surfaces backend 409 conflict as StateView error. All actions call audited API endpoints (`/api/v1/access/emergency*`).
- MSG-07: Messaging governance section provides retention lookup, copy request, legal hold place/release, export, and audit lookup. Staff-message governance section provides search, audit, retention lookup, legal hold place/release, and export. All actions call audited governance APIs.
- OPS-07: Retention state and legal-hold/export controls exposed for messaging and staff-message governance (UI surfaces retention/export/hold controls; no claim of offboarding workflow beyond these controls).
- WEB-09: Initial load uses `ApiPage` (loading/empty/error/session-expired/conflict/timeout/offline/retry). Action failures render `StateView.forTransportError` and preserve typed form values (local state not reset on failure).

## Plan
- Read task/spec patterns (admin routes/api/page/tests, openapi governance operations).
- Asked plan-reviewer before coding. Verdict: NO-GO with required gaps (see Review verdicts). Addressed by: added messaging governance audit endpoint, kept requests as ApiCommand-shaped bodies with explicit form fields, preserved draft state on errors, surfaced 409/self-review warning, added validation tests, documented nav/routeAccess scope limit and task request.
- Implemented `routes.ts`, `messages.ts`, `api.ts`, `GovernancePage.tsx` and tests in scope.

## Test evidence
- `cd apps/staff-web && npx vitest run src/features/governance/routes.test.tsx src/features/governance/api.test.ts src/features/governance/GovernancePage.test.tsx src/features/governance/GovernancePage.actions.test.tsx` -> 4 files passed, 35 tests passed.
- `cd apps/staff-web && npx tsc --noEmit -p tsconfig.json` -> exit 0 (after fixes).
- `bash apps/staff-web/check.sh` -> RUNNING (see final result below when complete).

## Coverage
- Governance-only coverage run (vitest, v8, governance include): `Statements 100% (307/307), Branches 100% (147/147), Functions 100% (129/129), Lines 100% (239/239)`.
- Branch mapping:
  - `routes.test.tsx`: route registers `/admin/governance` and lazy-loads page (error boundary renders heading with transport failures).
  - `api.test.ts`: each wrapper method/path/header/idempotency/encoding/query/body + transport error propagation; helper branches readString/readArray/viewId fallbacks.
  - `GovernancePage.test.tsx`: load success/empty states; active raw fallback and queue row rendering; forbidden load error; grant validation missing values; grant submit with/without optional fields; revoke confirm cancel/confirm + refresh; review confirm cancel/confirm + refresh; 409 conflict surfaced.
  - `GovernancePage.actions.test.tsx`: messaging retention validation/success/not-found; messaging hold/copy/export validation+success; messaging audit load with/without resource; staff search/audit success and error/empty-result paths; staff retention validation/success; staff hold/release/export validation+success; staff action offline error.
  - `GovernancePage.coverage.test.tsx`: rows without ids (no action buttons), queue raw fallback, messaging audit server error, staff retention forbidden + staff audit rate-limited errors, empty-summary results for retention/audit/search paths, refresh.

## Review verdicts
- plan-reviewer: NO-GO (before coding; gaps addressed: missing messaging audit endpoint added, self-review warning/409 surfaced, validation and error-state preservation covered by tests, nav/routeAccess limitation documented with task-request; OpenAPI shapes treated as unknown projections with defensive rendering)
- code-reviewer: PENDING
- coverage-auditor: PENDING
- devsecops: PENDING

## Findings
- Scope is limited to `apps/staff-web/src/features/governance`; cannot edit `apps/staff-web/src/app/navigation.ts` or routeAccess tests. `/admin/governance` is auto-discovered by `app/routes.tsx` glob but there is no navigation entry and `canAccessRoute` will treat the unknown pattern as open to any signed-in role (current routeAccess behavior). This is a security/UX gap outside scope.
- Minimal out-of-scope edit made to unblock gate: `apps/staff-web/tests/messageParity.test.ts` required registering the new `features/governance/messages.ts` bundle (auto-discovery vs hardcoded registry test). Documented here; change is mechanical.
- OpenAPI governance response schemas are synthetic `[key:string]:unknown` projections; UI renders safe string summaries/rows defensively and never logs bodies.
- Current user identity is not available in this scoped page, so self-review is enforced by UI warning plus backend 409 handling (not by local subject comparison).
- No contracts/openapi.yaml or generated client changes.

```task-requests
[
  {
    "title": "Wire /admin/governance into staff-web navigation and route access",
    "details": "Add governance navigation item/label and routeAccess roles for /admin/governance in apps/staff-web/src/app/navigation.ts (and update routeAccess/navigation tests). Limit to privacy_auditor and tenant_admin (or roles confirmed by IAM-06 policy) so the auto-discovered governance route is not open to every signed-in role via canAccessRoute fallback.",
    "scope": "apps/staff-web/src/app/navigation.ts, apps/staff-web/src/app/navigation.test.ts (or existing routeAccess tests), apps/staff-web/src/app/messages.ts if nav labels are centralized",
    "depends": ["ACCESS-GOVERNANCE-WEB"]
  }
]
```

## Lessons for workers
- For staff-web features under `exactOptionalPropertyTypes`, do not pass optional props as `value={possiblyUndefined}`; omit the prop with a conditional spread.
- When using `ApiPage` refresh after an action, tests must account for the loading reload state and mock the refreshed requests.

## Why this is not finished
`bash apps/staff-web/check.sh` is still running; final evidence/coverage and post-code review verdicts pending.
