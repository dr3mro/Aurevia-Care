- [ ] PATIENT-APP-FEATURE-MOUNTS · Patient app: make prescriptions, order tracking, handouts and care units reachable
  - priority: high
  - attempts: 0
  - requirements: PRD-03, MSG-01, MSG-06, RX-02
  - scope: apps/patient-mobile/src/app, apps/patient-mobile/src/features/prescriptions, apps/patient-mobile/src/features/tracker, apps/patient-mobile/src/features/handouts, apps/patient-mobile/src/features/units, apps/patient-mobile/src/features/service-profiles
  - depends: PATIENT-SIGN-IN
  - details:
    Evidence: `PrescriptionsScreen`, `TrackerScreen`, `HandoutsScreen`, `CareUnitDirectory` and `ServiceProfileNotice` are built and tested, but the navigator never renders them. The handout client also calls `/api/v1/handouts`, which the published contract does not have (it has `/api/v1/printing/handouts`).
    1. Mount them within the four approved tabs with live loaders. Show unit hours and the urgent-contact notice before a patient sends a message.
    2. Check every path against `contracts/openapi.yaml`. Where a patient-authorized route is missing, ask for an API task instead of calling a staff route.
    Run `bash apps/patient-mobile/check.sh`.

