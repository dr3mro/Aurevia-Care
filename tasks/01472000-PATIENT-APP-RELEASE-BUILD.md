- [ ] PATIENT-APP-RELEASE-BUILD · Patient app: repeatable signed builds for iOS and Android
  - priority: normal
  - attempts: 0
  - requirements: OPS-06, WEB-07, UX-01
  - scope: apps/patient-mobile/eas.json, apps/patient-mobile/app.json, docs/operations/patient-app-release.md
  - depends: PATIENT-SIGN-IN
  - details:
    Evidence: `apps/patient-mobile` has no build profiles, icons or release instructions, so nobody can install it on a phone.
    1. Add development, staging and production build profiles, permission texts in English and Arabic, and version numbering. No credential goes in the repository.
    2. Document store setup, privacy declarations and the native screen-reader check on both platforms. Store accounts and submission belong to the owner.
    Run `bash apps/patient-mobile/check.sh`.

