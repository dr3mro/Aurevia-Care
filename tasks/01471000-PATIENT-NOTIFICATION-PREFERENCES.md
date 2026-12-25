- [ ] PATIENT-NOTIFICATION-PREFERENCES · Patient notification preferences and device list (API and patient app)
  - priority: normal
  - attempts: 0
  - requirements: PRD-03, PAT-01
  - scope: apps/api/src/main/java/com/aurevia/messaging/preferences, apps/api/src/test/java/com/aurevia/messaging/preferences, apps/patient-mobile/src/features/preferences, db/migrations/V114__patient_notification_preferences.sql, contracts
  - reserved: V114
  - depends: PATIENT-SIGN-IN
  - details:
    Evidence: PRD-03 lets patients manage notification preferences, but no patient preference API or screen exists, and the app has no server route that lists its registered devices.
    1. API: read and update preferences per category, and list the patient's own devices. Check preferences again when a notification is sent.
    2. App: an Account screen with preferences and device revocation. Required safety notices are explained, not switchable, if the policy says so.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`. Run `bash apps/patient-mobile/check.sh`.

