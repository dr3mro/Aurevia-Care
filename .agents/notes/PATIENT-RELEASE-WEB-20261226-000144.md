## Summary

Unblocked and hardened PR #2147 (`PATIENT-RELEASE-WEB`, branch `swarm/PATIENT-RELEASE-WEB-2084`) on top of `origin/main` (`408791f9ec0041a16c29969596e8da5da60af657`).

- Merged `origin/main` cleanly with 0 conflicts (`df7a38de4fd39edf2b5e4ea0428f74724474632b`).
- Fixed all 20 TypeDoc warnings that failed `Developer reference` / `Delivery gate` (`5079fbfdca5e8b139ad9a360e88165dfdbddb21c`): replaced `{@code ...}` inline tags in `domain.ts` with Markdown backticks and updated stale `@param organizationId` / `@param idempotencyKey` JSDoc tags on `liftReleaseHold`, `withdrawRelease`, and `correctRelease` in `api.ts` to `@param meta`.
- Aligned client contract validation and transport handling with `ReleaseService.java` (`12b3f366817ce52dbd5f6d72ce655b6566459a51`): strict ISO-8601 UTC instant and future `holdExpiresAt` checks, `[A-Za-z0-9._:-]{3,128}` and distinctness validation for `correctedRevisionId`, optional `AbortSignal` forwarding on `getRelease` / `getReleaseHistory`, and fail-closed `INVALID_RESPONSE` on non-array `GET /history`.
- Completed English/Arabic localization and parity (`45854275be158bcddd1d4774b244900cb6774181`): added metadata, compare, validation, and backend history action labels (`RELEASE_AUTHORIZE`, `RELEASE_LIFT_HOLD`, `RELEASE_WITHDRAW`, `RELEASE_CORRECT`), removed dead keys (`conflictTitle`, `conflictDetail`, `historyAction`, `historyFrom`, `historyTo`), and enforced Arabic-letter regex + placeholder parity tests.
- Hardened `PatientReleasePanel.tsx` for `WEB-09`, `XCH-06`/`PAT-02`, BiDi, and accessibility (`28544f2b8db54d13de480220efa01a363783eabf`): synchronous `useAbortScope` mutation guard, `AbortController` cancellation across loads/unmounts/reload supersedes, `key={scopeKey}` synchronous state reset across tenant/patient/revision/release changes, locale-independent fetching via typed `StatusNotice`, HTTP 428 `precondition-required` conflict handling, localized compare/copy snapshots, legacy `beforeunload` `returnValue`, per-action idempotency keys, full `XCH-06`/`PAT-02` metadata display, `lang={locale}` on `<MixedScriptText>`, and `useId()` unique DOM IDs.

Scope remains strictly within `apps/staff-web/src/features/patientrelease/` (10 files) and `.agents/notes/PATIENT-RELEASE-WEB-20261226-000144.md`.

## Affected requirements

- XCH-06
- PAT-02
- WEB-09

## Risk class

Cross-boundary (staff-web UI calling versioned release API routes; tenant, idempotency, and optimistic-concurrency version headers).

## Review owner

code-reviewer, coverage-auditor, devsecops, qa-reviewer (all `GO` in `## Review verdicts`, reviewed by `review-2147`).

## Data changes

None. UI-only change; no migrations or backfills.

## Authorization boundaries and audit events

- All API calls include active organization (tenant) via shared request descriptor (`buildRequestDescriptor`); no client-side authorization decisions.
- Mutations (`authorize`, `lift-hold`, `withdraw`, `correct`) send per-action idempotency keys and `If-Match` version preconditions for versioned commands; client trims inputs and handles `409`/`412`/`428` as conflict without losing drafts.
- No audit-event emission in frontend; server owns audit and append-only decision history records.

## Migration and rollout considerations

None. Feature is exported via `apps/staff-web/src/features/patientrelease/index.ts` for chart Results tab composition; no route or schema change in this scoped PR.

## Test evidence

Tested revision: 28544f2b8db54d13de480220efa01a363783eabf

Commands run (exact) on `28544f2b8db54d13de480220efa01a363783eabf`:

```bash
bash apps/staff-web/check.sh
```
Result: PASS (exit 0). Included:
- `gen:api:check`: `gen:api: generated client matches the contract`
- `typecheck`: `tsc --noEmit -p tsconfig.json` (0 errors)
- `lint`: `eslint . --max-warnings 0` (0 errors, 0 warnings)
- `build`: `240 modules transformed`, `✓ built in 1.42s`, `dist/assets/index-qhFsPoae.js 262.63 kB │ gzip: 82.61 kB`
- `check-bundle-size.mjs`: `index-qhFsPoae.js 81741 ok` (WEB-08 256,000 B gzip budget satisfied)
- `test:coverage`:
```
 Test Files  339 passed (339)
      Tests  3779 passed (3779)
All files          |     100 |      100 |     100 |     100 |
 ...patientrelease |     100 |      100 |     100 |     100 |
  ...easePanel.tsx |     100 |      100 |     100 |     100 |
  api.ts           |     100 |      100 |     100 |     100 |
  domain.ts        |     100 |      100 |     100 |     100 |
  index.ts         |       0 |        0 |       0 |       0 |
  ...seMessages.ts |     100 |      100 |     100 |     100 |
```

```bash
cd apps/staff-web && npm run docs
```
Result: PASS (exit 0): `[info] html generated at ./docs` (0 errors, 0 warnings; baseline before `5079fbfdc` failed with exit 3 and 20 warnings). Untracked `apps/staff-web/docs/` removed afterward.

```bash
bash apps/staff-web/docs.sh /tmp/staff-web-docs-2147-cp2
```
Result: PASS (exit 0): `staff-web reference: /tmp/staff-web-docs-2147-cp2/index.html` (`18831` bytes). Output directory removed afterward.

```bash
cd apps/staff-web && npx vitest run tests/messageParity.test.ts tests/spec/platform/leaving-unsaved-changes-asks-first.test.ts
```
Result: PASS (exit 0): `Test Files  2 passed (2)`, `Tests  15 passed (15)`.

```bash
cd apps/staff-web && npx vitest run --coverage --coverage.include='src/features/patientrelease/**' src/features/patientrelease
```
Result: PASS (exit 0): `Test Files  5 passed (5)`, `Tests  117 passed (117)`, 100% Stmts / 100% Branch / 100% Funcs / 100% Lines on `PatientReleasePanel.tsx`, `api.ts`, `domain.ts`, and `releaseMessages.ts` (`index.ts` pure re-export barrel).

Entry point to test trace:
- UI entry point: `PatientReleasePanel` exported by `src/features/patientrelease/index.ts` -> keyed `PatientReleasePanelInner` -> `useReleaseDrafts` / `useReleaseController` / `useReleaseActions` -> `api.ts` (`buildRequestDescriptor`/`send`) -> `/api/v1/releases*` routes.
- Tests: `PatientReleasePanel.test.tsx` (54 tests covering loading, authorization/hold/lift/withdraw/correct, validation, trimming, `AbortSignal`, synchronous double-submit and reload guards, scope-switch reset, locale-independent fetching, Arabic rendering, HTTP `409`/`412`/`428` recovery, localized compare/copy, `beforeunload` `returnValue`, per-action idempotency, metadata, and multi-panel `useId()` uniqueness), `PatientReleasePanel.defaults.test.tsx` (1 test), `api.test.ts` (12 tests), `domain.test.ts` (43 tests), `releaseMessages.test.ts` (7 tests).

## Coverage

100% per-file V8 statements, branches, functions, and lines across all 4 hand-written implementation files in `src/features/patientrelease/` (`PatientReleasePanel.tsx`, `api.ts`, `domain.ts`, `releaseMessages.ts`) and across the entire `staff-web` suite (`339/339` test files, `3779/3779` tests).

## Clinical and architecture review

Not a clinical safety-critical prescribing or identity-merge change; no data model change. Release authorization and visibility remain server-authoritative; client validation mirrors `ReleaseService.java` only to prevent guaranteed 422 requests and give immediate localized feedback.

## Review verdicts

- code-reviewer: GO (review-2147)
- coverage-auditor: GO (review-2147)
- devsecops: GO (review-2147)
- qa-reviewer: GO (review-2147)

## Evidence sources

- Tool evidence: `git log`/`diff`, `bash apps/staff-web/check.sh`, `npm run docs`, `bash apps/staff-web/docs.sh`, targeted Vitest parity/spec/feature coverage runs.
- Independent reviewer evidence: `review-2147` five-axis review, coverage audit, DevSecOps audit, and QA acceptance verification on `408791f9e..28544f2b8` (0 Critical, 0 Required, 3 Optional, 3 Nit).
- No simulated-user or human participant evidence.

## Findings

- **Critical:** None.
- **Required:** None.
- **Optional (follow-up, not blocking PR #2147):**
  - `PatientReleasePanel.tsx:557-563`: `beginMutation()` could abort an active refresh load (`controllerRef.current`) to close a narrow same-tick race if Reload and submit fire before `pending` disables controls.
  - `releaseMessages.ts:304-306`: `formatReleaseTime` could guard unparseable/empty timestamps with a raw fallback before calling `formatInstant`.
  - `PatientReleasePanel.tsx`: consider splitting subcomponents and hooks into sibling files if the panel grows further.
- **Nit (follow-up, not blocking PR #2147):**
  - `PatientReleasePanel.tsx:316`: consider reversing the history transition arrow (`←`) for RTL Arabic flow.
  - `PatientReleasePanel.tsx:222-377`: consider linking invalid inputs with `aria-invalid`/`aria-describedby` to their `role="alert"` messages.
  - `releaseMessages.ts:207`: Arabic `stateWithdrawn` `'مُسحوب'` carries a damma typo (`'مسحوب'` is standard).
- **Out-of-scope backend/platform follow-ups (do not alter in PR #2147):**
  - `CommandCatalog.java` omits `POST /api/v1/releases/{id}/lift-hold` (and keeps stale `/api/v1/releases/{id}/authorize`).
  - Generic OpenAPI schemas for release commands/views and lack of staff `(patientId, revisionId)` lookup endpoint.
  - Mounting `PatientReleasePanel` in `apps/staff-web/src/features/chart/` Results tab.
- Earlier PR fixes retained: dead `issuingOrganizationId` prop removed from test `baseProps`; stale kind-field leak cleared on kind switch; dead compare-draft `(empty)` branch removed; oversized test `describe` blocks split for ESLint `max-lines-per-function`.
- No tracker, workflow, script, dependency, or `.opencode` edits.

## Lessons for workers

- Run `cd apps/staff-web && npm run docs` (and delete untracked `apps/staff-web/docs/` before `check.sh` / ESLint) whenever editing JSDoc/TSDoc in `apps/staff-web`; `check.sh` does not execute TypeDoc, and `typedoc.json` enforces `treatWarningsAsErrors: true`.
- Avoid putting two `await` expressions inside a ternary in V8-covered code; `await (cond ? callA() : callB())` avoids spurious uncovered-branch attribution.
- Memoize hook return objects referenced inside `useEffect` dependency arrays so initial-load effects do not re-fire on every render.
