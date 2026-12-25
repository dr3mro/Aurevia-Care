- [-] RESTORE-CLOUD-INFRASTRUCTURE · Restore the infrastructure code for ECS, RDS and private S3
  - agent: swarm-6
  - attempts: 3
  - priority: high
  - requirements: OPS-02, OPS-04, OPS-06, WEB-01
  - scope: infra/cloud
  - details:
    Evidence: BUILD-58 is marked done, but commit `be171ca48` deleted all 17 files of `infra/cloud`. The repository now has no way to create a staging or production environment.
    1. Recover the files with `git show be171ca48^:<path>` and review each against section 7 (Storage) and section 8.1 of the specification.
    2. Keep staging and production in separate accounts, with a private encrypted database with point-in-time recovery, a private encrypted bucket, API and worker services, a managed firewall and TLS at the edge, a secret manager, and least-privilege roles.
    3. Restore the policy test that fails on a public bucket, an unencrypted volume or a wildcard role.
    4. Document plan and apply in `infra/cloud/README.md`. Do not apply anything: spending and account access belong to the owner.

