- [-] PATIENT-SIGN-IN · Patient app: real sign-in, verified patient and configured API address
  - agent: swarm-5
  - attempts: 4
  - priority: high
  - requirements: PAT-02, PAT-03, WEB-03
  - scope: apps/patient-mobile/src/app, apps/patient-mobile/src/api, apps/patient-mobile/app.json, apps/patient-mobile/package.json, apps/patient-mobile/package-lock.json
  - details:
    Evidence: `RootNavigator.tsx` uses fixed synthetic organization and patient IDs, `providers.ts` points to `https://api.synthetic.example`, `App.tsx` fixes the language to English, and no PKCE code exists. The app cannot be used by a patient.
    1. Sign in with OIDC authorization code and PKCE, keep tokens in secure storage, refresh, and sign out on revocation.
    2. After sign-in load the verified linked charts. Let a patient with several organizations choose, and scope each request to that link.
    3. Read the API and identity addresses from build configuration, and fail a release build that has a synthetic address. Follow the device language, with an English and Arabic switch.
    4. Add no dependency beyond the Expo authentication modules without owner approval.
    Run `bash apps/patient-mobile/check.sh`.

