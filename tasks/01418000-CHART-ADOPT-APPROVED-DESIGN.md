- [x] CHART-ADOPT-APPROVED-DESIGN · Adopt the approved clinician-chart design on the routed ChartPage
  - priority: high
  - attempts: 0
  - scope: apps/staff-web/src/features/chart, apps/staff-web/src/app/AppShell.tsx, apps/staff-web/src/theme, apps/api/src/main/java/com/aurevia/web, contracts/openapi.yaml
  - depends:
  - pr: 2127
  - evidence: bash apps/staff-web/check.sh — 319 test files, 3430 tests, 100% statements/branches/functions/lines. PR #2127 merged.
  - details:
    Issue #1952 (needs-human). Partial adoption landed in closed PR #1964 (commit a297809d4) but was never merged because the same PR bundled scripts/check-url-phi.py with 53 uncovered branches (87% coverage), failing the 100% gate. The chart adoption depends on backend API changes (PatientController must return mrn, mrnIssuer, dob, dobUnknownReason, language) and OpenAPI contract updates that are not on main.
    Current state on main: apps/staff-web/src/features/chart/ contains PatientBanner, ChartTabs, OverviewCards, RecentResults, FollowUpCard, NoteEditor (built in BUILD-68) but the routed ChartPage still renders LongitudinalChart directly, so the approved design is unreachable. PatientViewResponse in api.ts only carries { id, displayName }.
    Scope of work:
    1. Backend: add mrn, mrnIssuer, dob, dobUnknownReason, language to PatientController response and OpenAPI patient schema; regenerate staff-web client.
    2. Frontend api.ts: extend PatientViewResponse, add toPatientSummary (maps wire patient + chart to PatientSummary banner props).
    3. ChartPage.tsx: replace LongitudinalChart with PatientBanner + OverviewCards on the routed page; wire patientView state.
    4. AppShell.tsx: add the dark clinic/site/user top bar from the approved design.
    5. tokens.ts: add status-colour tokens with word+glyph+colour state (WCAG 1.4.1).
    6. FollowUpCard: persist the required override reason + actor for CLN-06 provenance.
    7. Tests: update ChartPage.test.tsx, ChartPage.edge.test.tsx, chartKeyboard a11y tests, responsive tests, tokens tests; keep 100% coverage, en/ar RTL, and responsive focus-order contracts green.
    8. Run bash apps/staff-web/check.sh (tsc --noEmit + eslint + vitest 100% coverage).
    Starting points: apps/staff-web/src/features/chart/ChartPage.tsx, api.ts, PatientBanner.tsx, OverviewCards.tsx, FollowUpCard.tsx, AppShell.tsx, tokens.ts; apps/api/src/main/java/com/aurevia/web/PatientController.java; contracts/openapi.yaml.
    Synthetic fixtures only; no real patient data. Failing tests first. Stay inside declared scope.
    Evidence source: issue #1952, closed PR #1964 (commit a297809d4), BUILD-68 notes.- [-] FIX-51846744128 · Repair main: Delivery failed
  - agent: swarm-2
  - attempts: 3
  - scope: *
  - details:
    Repair the failed 'Delivery' run on main (https://github.com/dr3mro/Aurevia-Care/actions/runs/51846744128, commit e7e9d53e55bf).
    Reproduce it with the failing commands. When it is a real defect, write a failing test first, then make the smallest fix. When it is a transient or runner problem, say so in your notes file (the path in your prompt, never .agents/notes.md) and change nothing.
    Failing log tail:
    ```text
    ith exit code 1.
    Delivery gate	Require every verification job to pass	﻿2026-12-25T21:00:53.2428359Z ##[group]Run python3 scripts/check-delivery-gate.py \
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2428657Z ^[[36;1mpython3 scripts/check-delivery-gate.py \^[[0m
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2428881Z ^[[36;1m  --results "$RESULTS" \^[[0m
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2429068Z ^[[36;1m  --event-name "$EVENT_NAME" \^[[0m
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2429292Z ^[[36;1m  --ref-type "$REF_TYPE"^[[0m
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2466093Z shell: /usr/bin/bash -e {0}
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2466272Z env:
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2466890Z   RESULTS: {
    Delivery gate	Require every verification job to pass	  "policy": {
    Delivery gate	Require every verification job to pass	    "result": "success",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "script-tests": {
    Delivery gate	Require every verification job to pass	    "result": "failure",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "frontend": {
    Delivery gate	Require every verification job to pass	    "result": "skipped",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "java-verify": {
    Delivery gate	Require every verification job to pass	    "result": "skipped",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "docs": {
    Delivery gate	Require every verification job to pass	    "result": "skipped",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "verify": {
    Delivery gate	Require every verification job to pass	    "result": "skipped",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  },
    Delivery gate	Require every verification job to pass	  "release": {
    Delivery gate	Require every verification job to pass	    "result": "skipped",
    Delivery gate	Require every verification job to pass	    "outputs": {}
    Delivery gate	Require every verification job to pass	  }
    Delivery gate	Require every verification job to pass	}
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2467594Z   EVENT_NAME: workflow_dispatch
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2467757Z   REF_TYPE: branch
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2467929Z ##[endgroup]
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2697752Z delivery gate: dependency root cause: script-tests is failure; downstream jobs were skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2698263Z delivery gate: mandatory job script-tests is failure, expected success
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2698687Z delivery gate: mandatory job frontend is skipped, expected success
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2699085Z delivery gate: mandatory job java-verify is skipped, expected success
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2699469Z delivery gate: mandatory job docs is skipped, expected success
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2699873Z delivery gate: job verify was skipped but workflow_dispatch/branch requires it
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2700225Z policy: success
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2700459Z script-tests: failure
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2700676Z frontend: skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2701011Z java-verify: skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2701224Z docs: skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2701422Z verify: skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2701623Z release: skipped
    Delivery gate	Require every verification job to pass	2026-12-25T21:00:53.2733717Z ##[error]Process completed with exit code 1.
    ```
    Repair PRs may touch workflow and script files. Reproduce first, fix the cause,
    never weaken, skip or delete a test; record results in your notes file (the path in your prompt).
