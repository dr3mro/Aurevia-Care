- [ ] ACCOUNT-SESSIONS · List and revoke my active sessions
  - priority: normal
  - attempts: 0
  - requirements: WEB-03
  - scope: apps/api/src/main/java/com/aurevia/web/sessions, apps/api/src/test/java/com/aurevia/web/sessions, apps/staff-web/src/features/accountsessions, contracts
  - details:
    Evidence: the navigation links to `/account/sessions`, but no route, page or API exists, so the link opens "not found".
    1. API: list the caller's own sessions (device label, start, last use) and revoke one or all others. Never return a session token.
    2. Page at `/account/sessions` with revoke and a confirmation.
    3. Tests: a revoked session gets 401 on its next request; another user's session is concealed.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`. Run `bash apps/staff-web/check.sh`.

