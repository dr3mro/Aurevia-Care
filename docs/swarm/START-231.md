# START-231 · Patient app: edge-case test for `AttachmentReviewScreen`

PR #2067, tested branch tip 6e021c127184e0adcc87850d5309f7f9baf400b6.

Task: START-231

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

# START-231 Patient app: edge-case test for `AttachmentReviewScreen`

Tested revision: 945b74f6add69e263ffc48da0401434f5798a43b (HEAD when `bash apps/patient-mobile/check.sh` ran; working tree had only the scoped test file added)

## Skills loaded
- `aurevia-delivery`: delivery loop applies to every story (always).
- `aurevia-senior-mobile`: task touches `apps/patient-mobile` attachment screen test (mobile/React Native/Expo).
- `aurevia-senior-typescript`: task adds strict TypeScript test in patient-mobile.
- `aurevia-context-optimizer`: brief named it; bounded reads to screen/domain/messages/tests/jest setup.
- `aurevia-test-engineer`: task is a test-design/addition task.
- `aurevia-plan-reviewer`: required before coding.
- `aurevia-code-reviewer`: required after coding.
- `aurevia-coverage-auditor`: required after coding / coverage evidence.
- `aurevia-devsecops`: required after coding (synthetic data/no secrets/logging check).
- `aurevia-qa-reviewer`: required by swarm quality loop after coding.

## Requirement IDs
- PAT-01 (patient app attachment review surface; screen header declares PAT-01, PAT-02, UX-01).
- UX-01 (English/Arabic, RTL, large text/accessibility, synthetic fixtures).

## Acceptance mapping
- Very long text and Arabic text: `AttachmentReviewScreen.edge.test.tsx` "renders very long Arabic and Latin recipient and provenance content without clipping" renders long mixed Arabic/Latin/no-whitespace-token strings in `activeUnit.organizationId/facilityCode/unitName` and a long synthetic `uploadedAt` in provenance; asserts the long strings are present via `getByTestId(...).children.join('')` containment and asserts no Text node has `numberOfLines`/`maxFontSizeMultiplier`/`adjustsFontSizeToFit` and `allowFontScaling !== false`.
- Right-to-left layout: "mirrors RTL and LTR alignment on data-bearing long-content nodes" asserts root direction `rtl` (and `ltr` contrast), content wrapper has no second direction, and data-bearing nodes (`pending-heading`, `recipient-organization`, `recipient-facility`, `recipient-unit-name`, `provenance-file-1`, `send-hint`) have `textAlign: 'right'` in Arabic / `'left'` in English with long content present.
- Large system text size: both tests run at `fontScale: 2.0` (200%) and "keeps controls actionable at 200% font scale with long content" verifies no-clip prop contract plus download/send/remove/replace callbacks fire at 200% with long content.
- Offline or slow network state: NOT APPLICABLE (no screen behavior to assert) — see "Why this is not finished".
- 401, 403, 409 and 500 responses shown in words: NOT APPLICABLE (no screen behavior to assert) — see "Why this is not finished".
- App moved to background and back without losing entered text or leaking it to a log: NOT APPLICABLE (no screen behavior to assert) — see "Why this is not finished".

## Plan (pre-code)
- Read screen, existing tablet/domain tests, messages, domain, jest setup.
- Confirmed screen is presentational only: no fetch/network, no HTTP error state, no text input, no AppState/background handler, no logging.
- Added one new test file only: `apps/patient-mobile/src/features/attachments/AttachmentReviewScreen.edge.test.tsx`.
- Reused existing test patterns (jest globals import, RNTL render/fireEvent, windowClass/safe-area mocks, fixture/styleOf/expectUnclippedText pattern).
- Ran `bash apps/patient-mobile/check.sh`.
- Recorded verdicts and evidence.

## Findings
- Plan-reviewer (pre-code, NO-GO then GO): fixed fixture field mapping (long content placed in activeUnit name/org/facility and rendered `uploadedAt`; kept `id` stable for testIDs), made not-applicable cases explicit (no skips/placeholders), and added notes/evidence plan. Final verdict GO.
- Test-engineer: confirmed screen has no network/input/AppState/logging; recommended data-bearing-node alignment assertions, long mixed Arabic/Latin content in real rendered fields, and no pixel-clipping claims (RN test renderer proves props/presence only). Incorporated.
- Code behavior check (self): `AttachmentReviewScreen.tsx` renders `activeUnit.organizationId/facilityCode/unitName` and `item.uploadedAt/unitId/declaredSha256/bytes.length/declaredMimeType` as Text content; has no fetch/error/input/AppState/logging; uses direction/textAlign and no truncation props. The new test only asserts these existing behaviors.
- No production source files changed. No existing tests changed. No dependencies changed.

## Test evidence
Command (repo root):
```sh
bash apps/patient-mobile/check.sh
```

Typecheck final lines (from check.sh output; `tsc --noEmit` exited 0, no type errors):
```text
> aurevia-patient-mobile@0.1.0 typecheck
> tsc --noEmit


> aurevia-patient-mobile@0.1.0 lint
> eslint . --max-warnings 0
```

Check final lines (exit 0):
```text
-------------------|---------|----------|---------|---------|-------------------

Test Suites: 103 passed, 103 total
Tests:       1348 passed, 1348 total
Snapshots:   0 total
Time:        7.712 s, estimated 15 s
Ran all test suites.
EXIT:0
```

Coverage summary (from same run):
```text
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |     100 |      100 |     100 |     100 |                   
```

## Coverage
Test-only change: no production source branches changed. `AttachmentReviewScreen.tsx` was not modified.
New test cases (all in `apps/patient-mobile/src/features/attachments/AttachmentReviewScreen.edge.test.tsx`):
- "renders very long Arabic and Latin recipient and provenance content without clipping" — exercises existing render path with long mixed Arabic/Latin/no-whitespace content at 200% font scale + large window; asserts long `organizationId/facilityCode/unitName/uploadedAt` rendered and no-clip prop contract on all Text nodes; also covers hidden-other-unit notice present alongside long content.
- "mirrors RTL and LTR alignment on data-bearing long-content nodes" — exercises existing direction/textAlign branches with long Arabic/Latin data-bearing nodes (RTL and LTR contrast).
- "keeps controls actionable at 200% font scale with long content" — exercises existing Pressable onPress paths (download/send/remove/replace) at 200% font scale with long content; asserts callbacks fire and no-clip prop contract.

## Review verdicts
- plan-reviewer: GO (after addressing NO-GO on fixture field mapping, notes evidence plan, and not-applicable-case handling)
- code-reviewer: GO (read-only review; no Critical/Required findings; assertions match screen behavior; no suppressions/skips)
- coverage-auditor: GO (test-only change, no production branches changed; check.sh All files 100/100/100/100)
- devsecops: GO (synthetic-only fixtures, no secrets/PHI, no network/logging, no dependency/workflow changes)
- qa-reviewer: GO (re-review confirmed note exists with required not-applicable declarations; acceptance coverage matches screen behavior)

## Why this is not finished
Not applicable / cannot be asserted because the screen has no corresponding behavior today (per task instruction "Only assert behaviour the screen has today; If it fails a case, do NOT edit it: list the case under `## Why this is not finished` and leave that assertion out"):
- Offline or slow network state: NOT APPLICABLE. `AttachmentReviewScreen.tsx` performs no network/fetch and has no offline/slow/loading-network state or props.
- 401, 403, 409 and 500 responses shown in words: NOT APPLICABLE. The screen performs no HTTP requests and renders no HTTP error response states/messages.
- App moved to the background and back without losing the entered text or leaking it to a log: NOT APPLICABLE. The screen has no text input, no AppState/background-foreground handling, no local persistence, and no logging/conso
