- [ ] LIVE-APP-JOURNEYS · Browser journeys against the real application and API
  - priority: high
  - attempts: 0
  - requirements: WEB-10
  - scope: apps/staff-web/e2e/live, apps/staff-web/e2e/playwright.config.ts
  - depends: STAFF-WEB-REAL-SESSION, APP-IMAGE-TENANT-HEADER
  - details:
    Evidence: the finance, therapy, order-entry, prescriber, referrer, print, reception and note journeys open `*-harness.html` pages. They stayed green while the finance, therapy and prescription screens were missing from the application.
    1. Start the application image with synthetic data and test only routes a user can open from the navigation.
    2. One journey per role: reception, clinician, laboratory, radiology, pharmacy, finance and administrator. Follow one patient across them in English, and repeat the critical path in Arabic.
    3. Check that every navigation entry opens a real page and none shows "not found". Keep the report for RELEASE-CANDIDATE-E2E-EVIDENCE.

