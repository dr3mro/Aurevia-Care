- [-] STAFF-INVITATIONS-WEB · Staff web: invite staff, revoke invitations and show role history
  - agent: swarm-5
  - attempts: 5
  - priority: normal
  - requirements: IAM-02, WEB-09
  - scope: apps/staff-web/src/features/admin
  - details:
    Evidence: the `/api/v1/staff-invitations` routes and `/api/v1/authz/role-history/{subject}` have no staff-web caller.
    1. On the staff page add pending invitations, invite (role, facility, expiry), revoke with a reason, and an accept page for the invited person.
    2. Show the role history of a person with who granted each role and its dates.
    3. Tests: expired and used invitations, a role the administrator may not grant, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

