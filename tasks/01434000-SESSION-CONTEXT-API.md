- [-] SESSION-CONTEXT-API · API: current session with display name, organizations, facilities and roles
  - agent: swarm-2
  - attempts: 1
  - priority: high
  - requirements: IAM-01, IAM-02, WEB-03
  - scope: apps/api/src/main/java/com/aurevia/tenancy/session, apps/api/src/test/java/com/aurevia/tenancy/session, contracts
  - details:
    Evidence: no route tells a client who is signed in or which organizations they may use, so the staff web uses a synthetic role and a fixed list of two organizations.
    1. Add `GET /api/v1/session`: subject, display name, and for each active membership the organization ID and name, facilities and effective roles. It must work before an active organization is chosen.
    2. Read membership and role dates on every request. Expired or revoked entries are absent on the next call. Send `Cache-Control: no-store`.
    3. HTTP tests on PostgreSQL: two organizations with different roles, a revoked membership, no membership (empty list, not 500) and 401 without a session.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

