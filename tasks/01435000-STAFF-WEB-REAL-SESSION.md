- [ ] STAFF-WEB-REAL-SESSION · Staff web: use the signed-in session for identity, role and organization
  - priority: high
  - attempts: 0
  - requirements: IAM-01, WEB-03, ARC-02
  - scope: apps/staff-web/src/app, apps/staff-web/src/api/activeOrganization.ts
  - depends: SESSION-CONTEXT-API
  - details:
    Evidence: `app/useRole.ts` returns a synthetic role, `app/AppShell.tsx` passes `syntheticOrganizations` and `syntheticStaff`, and `api/activeOrganization.ts` defaults to a synthetic tenant. No real user can work in their own organization.
    1. Load `GET /api/v1/session` once at start. Derive the user name, the organization switcher and navigation roles from it.
    2. Switching organization clears loaded data and drafts before the first new request. A user with one organization starts in it.
    3. Show sign-in for 401 and return to the same page after login. Sign out calls the server.
    4. Keep the synthetic role only behind the test harness, and fail a production build that imports `fixtures/` from `src/app`.
    Run `bash apps/staff-web/check.sh`.

