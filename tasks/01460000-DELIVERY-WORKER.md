- [-] DELIVERY-WORKER · Background worker that sends the delivery outbox with retry and dead letters
  - agent: swarm-8
  - attempts: 2
  - priority: high
  - requirements: ARC-05, XCH-02, OPS-05
  - scope: apps/api/src/main/java/com/aurevia/events/worker, apps/api/src/test/java/com/aurevia/events/worker, db/migrations/V111__delivery_worker_lease.sql
  - reserved: V111
  - details:
    Evidence: `JdbcDeliveryStore` writes `delivery_outbox`, but the only scheduled job in the API is retention. Rows move only when someone calls the `/api/v1/delivery` routes, so committed events are never sent on their own.
    1. Add a worker, disabled by default and enabled by configuration, that leases due rows per tenant, sends through a channel port, and records sent, delivered, failed or dead letter.
    2. Set tenant context for each item. Use bounded backoff, keep order per aggregate, and recover the lease of a dead worker. Two workers must never send the same row twice at once.
    3. Publish queue age and failure counts to the metrics endpoint. Drain on shutdown.
    4. Tests: process loss after commit, two workers, a poison message, a tenant suspended in the middle of a run.
    Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

