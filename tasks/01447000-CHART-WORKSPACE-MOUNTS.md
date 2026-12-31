- [x] CHART-WORKSPACE-MOUNTS · Staff web: mount orders, prescriptions, imaging reports and printing in the patient chart
  - pr: #2215
  - evidence: PR #2215; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/CHART-WORKSPACE-MOUNTS.md; simulated review only
  - attempts: 1
  - priority: high
  - requirements: CLN-03, XCH-01, RX-02, RAD-01, WEB-09
  - scope: apps/staff-web/src/features/chart, apps/staff-web/src/features/orderentry/index.ts, apps/staff-web/src/features/prescriberstatus/index.ts, apps/staff-web/src/features/radreferrer/index.ts, apps/staff-web/src/features/print/index.ts
  - depends: RESTORE-PRESCRIPTIONS-WEB
  - details:
    Evidence: `OrderEntryPanel`, `OrdersTab`, `DeliveryChoice`, `PharmacyStatusTimeline`, `ClarificationReply`, `SubstitutionReview`, `ImagingReportCard`, `AddendumBanner` and the three Print buttons are built and tested, but no page renders them. A clinician cannot place an order from the chart. Browser tests pass because they use harness pages.
    1. Give the routed chart tabs for Overview, Notes, Orders, Prescriptions, Results and Documents, and mount the existing components with live loaders.
    2. Load each tab on demand, stay within the route size budget, and render only actions the role may use.
    3. Tests: placing a lab and an imaging order from the routed chart, answering a pharmacy clarification, acknowledging an addendum, printing in Arabic.
    Run `bash apps/staff-web/check.sh`.

