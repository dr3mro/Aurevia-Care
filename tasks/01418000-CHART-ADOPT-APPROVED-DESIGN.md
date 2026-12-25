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
    Evidence source: issue #1952, closed PR #1964 (commit a297809d4), BUILD-68 notes.