# RESTORE-CARE-UNITS-WEB — Staff web: restore care-unit service hours, coverage and response targets

## Summary
- Restored `apps/staff-web/src/features/units` (deleted in `be171ca48`) as a real care-unit service-profile admin screen.
- Rebuilt API on real backend contract paths (no `/api/v1/units/...`, no enable/disable): history, availability, supervisor snapshot, publish draft, approve with note + If-Match.
- Added domain parsers, messages (en/ar), route `/admin/units`, page/screen, and tests.

## Requirement IDs
- MSG-06
- WEB-09

## Acceptance mapping
- MSG-06: screen shows service hours/windows, response target, queue owner, backup coverage, escalation/urgent/downtime channels, topics, urgent instructions, effective from; shows next opening time from availability; shows supervisor snapshot counters (backlog, unassigned, failed notifications, overdue responses); publish draft and approve actions use real endpoints.
- WEB-09: loading state (skeleton via LoadingState), empty state (no profile/snapshot -> EmptyState + next action publish form), error state with correlation ID and retry (load error), timeout/offline error with retry and typed draft preserved (command timeout), forbidden state, conflict (409/412) keeps typed form values and offers reload/copy, session-expired state handled by transport/app state (StateView.forTransportError renders session-expired). Tenant switch remounts/clears data via keyed content + useApi org key. English and Arabic labels.

## What changed
- `apps/staff-web/src/features/units/domain.ts` + `domain.test.ts` — typed domain models and defensive parsers/validators.
- `apps/staff-web/src/features/units/api.ts` + `api.test.ts` — real care-unit API client (GET history/availability/supervisor-snapshot, POST publish, POST approve?note= with If-Match + Idempotency-Key).
- `apps/staff-web/src/features/units/messages.ts` + `messages.test.ts` — en/ar labels.
- `apps/staff-web/src/features/units/routes.ts` + `routes.test.tsx` — lazy `/admin/units` route (auto-registered by app routes glob).
- `apps/staff-web/src/features/units/UnitsPage.tsx`, `UnitsScreen.tsx`, `UnitsPage.test.tsx`, `UnitsPage.commands.test.tsx` — page/screen and RTL tests.

## Test evidence
- Tested revision: 2614d35d504b283d0d9d4d1ac357f19d6c947efc
- `cd /__w/Aurevia-Care/Aurevia-Care && bash apps/staff-web/check.sh` (EXIT 1)
  - Final lines: `Test Files  1 failed | 362 passed (363)` / `Tests  1 failed | 4158 passed (4159)`
  - Failure: `tests/messageParity.test.ts > UX-01 staff-web message bundle registry > discovers every bilingual bundle file under src` expected hardcoded BUNDLE_SOURCES to include `features/units/messages.ts` (new bundle discovered but registry/bundle list in test is outside task scope).
- Targeted units tests passed before full gate: `npx vitest run --coverage --coverage.include='src/features/units/**' src/features/units` (all units tests passed; see /tmp/aurevia-orca.* for output). Coverage for new units files was exercised but full staff-web check did not reach a green 100% gate due to the out-of-scope parity-registry failure.

## Coverage
- Units tests written for domain/api/messages/routes/page covering loading/empty/error/timeout-offline/forbidden/conflict/session-expired, publish success, approve success (note+If-Match+idempotency), approve missing note guard, conflict keeps typed draft + copy/reload, tenant switch clear/reload, English/Arabic labels, invalid/malformed payload rejected, offline load retry.
- Full staff-web 100% coverage gate not proven green because check.sh failed on out-of-scope messageParity registry test before completion.

## Review verdicts
- plan-reviewer: NO-GO (initial plan) — Required gaps addressed in implementation (approve path unit-scoped, 404 mapping narrowed, command conflict preserves draft, If-Match/idempotency/note handling, reachability noted).
- code-reviewer: not run (gate red on out-of-scope blocker)
- coverage-auditor: not run (gate red on out-of-scope blocker)
- devsecops: not run as post-code reviewer (gate red on out-of-scope blocker); pre-implementation DevSecOps constraints applied.

## Findings
- Plan-reviewer (NO-GO, addressed): fixed approve path to `/api/v1/care-units/{unitId}/service-profiles/{profileId}/approve?note=` (unit-scoped, matching controller); kept approve If-Match + idempotency key and URL-encoded note; narrowed availability 404-to-null mapping to availability GET not-found only; kept command conflict rendering in-page so typed draft is preserved and reload/copy/compare actions are available; load errors remain in StateView/Api-style handling. Navigation entry is outside scope (`apps/staff-web/src/app/navigation.ts`); route is auto-registered at `/admin/units` but no rail item added (recorded limitation).
- senior-react: composite load (history+availability+supervisor), availability 404 treated as no effective profile, tenant-key remount clears local draft/command state, command conflict keeps draft and exposes copy/reload.
- senior-typescript: defensive unknown parsers, no `any`, typed draft/request models.
- test-engineer: matrix covered loading/empty/error/timeout-offline/forbidden/conflict/session-expired, publish/approve success, idempotency/If-Match, invalid payload, tenant switch, en/ar.
- devsecops: use shared transport (CSRF, credentials, correlation, timeout), X-Active-Organization via buildRequestDescriptor, opaque IDs encoded with encodeURIComponent, no PHI in URL/storage/logs, idempotency keys for POSTs, If-Match on approve, note treated as operational text only.

## Lessons for workers
- Do not restore old care-unit UI against `/api/v1/units/...`; the real contract is `/api/v1/care-units/{unitId}/...` and approve is nested under the care-unit path.
- `buildRequestDescriptor` only accepts typed ApiPath; use a known header-source path and override URL for unpublished/contract-narrow paths, but keep method/headers/body from the builder.
- Staff-web check.sh enforces strict eslint (max-lines, complexity, no async-without-await, no unnecessary assertions) and 100% coverage across touched files.

## Why this is not finished
- `bash apps/staff-web/check.sh` is red (exit 1) because `tests/messageParity.test.ts` hardcodes the bilingual bundle source/registry list and does not include the new `src/features/units/messages.ts` (auto-discovered). This is outside task scope (`apps/staff-web/src/features/units` only), so I did not edit the test/registry.
- Post-code reviewer GO verdicts (code-reviewer, coverage-auditor, devsecops) were not completed because the gate is not green.
- Most likely cause: adding a new bilingual message bundle requires updating the messageParity registry/test in `apps/staff-web/tests/messageParity.test.ts` (and possibly its imports/bundle list) to include `features/units/messages.ts`.
- What I tried: implemented the feature and tests in scope; fixed type/lint issues in scope; ran full `bash apps/staff-web/check.sh`.
- Exact next step: add `features/units/messages.ts` to the messageParity test's BUNDLE_SOURCES/imports/bundles list (out of scope for this task), rerun `bash apps/staff-web/check.sh`, then obtain code-reviewer/coverage-auditor/devsecops GO verdicts and record them.

## Task requests
```task-requests
[
  {
    "title": "Staff web: add care-unit admin navigation entry",
    "details": "Add /admin/units to apps/staff-web/src/app/navigation.ts and required i18n label key/type/messages so the restored care-unit service-profile screen is discoverable from the rail (route is already auto-registered). Respect tenant_admin scope and screen-map conventions.",
    "scope": "apps/staff-web/src/app/navigation.ts, apps/staff-web/src/i18n/messages.ts",
    "depends": ["RESTORE-CARE-UNITS-WEB"]
  },
  {
    "title": "Staff web: register units message bundle in messageParity registry",
    "details": "Update apps/staff-web/tests/messageParity.test.ts to include the new src/features/units/messages.ts bilingual bundle in BUNDLE_SOURCES/imports/bundles so the auto-discovery parity test passes after restoring the units feature.",
    "scope": "apps/staff-web/tests/messageParity.test.ts",
    "depends": ["RESTORE-CARE-UNITS-WEB"]
  }
]
```
