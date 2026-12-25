- [-] TENANT-PROVISIONING · API: create, activate and suspend an organization with its first administrator
  - agent: swarm-4
  - attempts: 2
  - priority: high
  - requirements: IAM-01, IAM-02, PRD-05, OPS-08
  - scope: apps/api/src/main/java/com/aurevia/tenancy/provisioning, apps/api/src/test/java/com/aurevia/tenancy/provisioning, db/migrations/V110__organization_lifecycle.sql, contracts
  - reserved: V110
  - details:
    Evidence: the organization table has no production writer; the only insert is the demo seed in `infra/app/start.sh`. A new clinic, laboratory, radiology practice or pharmacy cannot be onboarded without SQL.
    1. Add a platform-operator authority that is separate from every tenant role and gives no clinical access.
    2. Commands: create an organization (name, service lines, market, time zone), invite the first tenant administrator with the existing invitation flow, activate, suspend and reactivate, each with a reason and an audit record.
    3. A suspended organization is refused on the next request and in jobs. Its data stays intact for export.
    4. Tests: a tenant administrator cannot provision; a retried create returns the same organization; suspension takes effect at once; the new tenant sees no other tenant's rows.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

