- [ ] DUPLICATE-REVIEW-ROUTE · Staff web: make the duplicate patient review reachable
  - priority: normal
  - attempts: 0
  - requirements: IAM-04, WEB-09
  - scope: apps/staff-web/src/features/duplicates
  - depends: STAFF-WEB-REAL-SESSION
  - details:
    Evidence: `DuplicatesPage` has no `routes.ts`, no page imports it, and its second reviewer comes from fixtures.
    1. Register `/patients/duplicates`. Check it does not collide with `/patients/:id`, which has the same number of segments; use another path if the router cannot order them.
    2. Take the second reviewer from the signed-in session, never from a fixture. The same person cannot approve twice.
    Run `bash apps/staff-web/check.sh`.

