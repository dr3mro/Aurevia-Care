- [x] ORDER-RESPONSE-INTAKE · API: create the recipient's response record when an order is released
  - pr: #2143
  - evidence: PR #2143; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/ORDER-RESPONSE-INTAKE.md; simulated review only
  - attempts: 2
  - priority: high
  - requirements: XCH-01, XCH-02, XCH-03
  - scope: apps/api/src/main/java/com/aurevia/exchange/order, apps/api/src/main/java/com/aurevia/exchange/response, apps/api/src/test/java/com/aurevia/it/exchange/intake
  - details:
    Evidence: `ExchangeResponseRepository` reads and updates `exchange_response_order`, but no production code inserts a row; only tests do. Accept, reject, clarify and history therefore answer 404 for every order placed through `POST /api/v1/orders`, and a recipient can never respond.
    1. Red test first, over HTTP and PostgreSQL: place an order for another organization, then read its history and accept it as the recipient.
    2. Create the recipient's response record in the same transaction as the released order, from the released snapshot only, with the recipient's organization as owner. Decide and document how the two order identifiers relate.
    3. Tests: a third organization is refused, a retried placement creates one record, a rolled-back placement creates none, and a revoked authorization blocks retrieval.
    Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

