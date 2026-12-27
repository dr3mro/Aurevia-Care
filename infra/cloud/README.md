# Cloud infrastructure as code

Terraform for the separate **staging** and **production** AWS accounts. It
provisions an isolated network, a private encrypted and backed-up PostgreSQL
database, a private encrypted object bucket, an ECS Fargate service for the API
and the workers, a managed WAF edge association, and least-privilege IAM roles.
The delivery design and recovery gates this implements are in
[../DEPLOYMENT.md](../DEPLOYMENT.md).

This module satisfies the infrastructure portion of **OPS-06** (one account and
one state per environment, policy checks before apply) and **OPS-02** (TLS,
encryption at rest for data, queues, logs and backups, restricted network and
cloud identity, least privilege). WEB-01 edge controls in code are the ALB TLS
policy, HTTPS listener, HTTP-to-HTTPS redirect, and the managed WAF association;
certificate renewal/alerting, HSTS header behavior, and external TLS/WAF scans
are deployment/operator evidence (see below). Application-level audit and
clinical controls remain in the API and database.

## Layout

| File | Responsibility |
|---|---|
| `main.tf` | Provider pinned to one account, required Terraform/provider versions and partial S3 backend |
| `variables.tf` | Every environment-specific value as a typed, validated variable; no secret or account value is committed |
| `network.tf` | Dedicated VPC, public and private subnets across two zones, S3 gateway and per-service interface endpoints, no internet egress from tasks and no single-AZ NAT, security groups |
| `database.tf` | KMS key, private subnet group and encrypted RDS with automated backups and RDS-managed credentials |
| `storage.tf` | Private bucket, disabled ACLs and public access, KMS encryption, versioning, export expiry and a TLS-only bucket policy |
| `iam.tf` | Scoped execution, API and worker roles; no wildcard action, principal or resource except the AWS-required ECR authorization scope |
| `compute.tf` | ECR, encrypted SQS with a dead-letter queue, ECS cluster and services, TLS load balancer and backlog-based scaling |
| `edge.tf` | Regional WAFv2 WebACL (AWSManagedRulesCommonRuleSet) associated to the ALB, and optional Shield Advanced protection (subscription-gated) |
| `environments/` | One synthetic, committed `*.tfvars.example` per account; copy to a local, git-ignored `*.tfvars` before a real apply |
| `terraform_policy_check.py` | Offline standard-library gate that parses the Terraform and fails on a public bucket, unencrypted storage, missing backups, a wildcard role, or missing edge WAF/association |
| `tests/` | Exhaustive synthetic tests plus a build-failing 100% line-coverage gate |
| `check.sh` | Canonical module gate; see [check.sh](check.sh) |

## Environment and state separation (OPS-06)

Staging and production use separate AWS accounts (`allowed_account_ids` in the
provider), separate tfvars examples, and separate state keys/buckets/KMS keys
supplied via `-backend-config`. The provider fails closed if credentials target
the wrong account. No credential, account identifier, or secret is committed.

## Edge, TLS, WAF and DDoS (WEB-01)

Infrastructure in code:
- ALB HTTPS listener on 443 uses `ELBSecurityPolicy-TLS13-1-2-2021-06` (TLS 1.3
  preferred, TLS 1.2 allowed) with an ACM certificate ARN variable.
- ALB HTTP listener on 80 redirects to HTTPS 301.
- `aws_wafv2_web_acl.edge` is REGIONAL, default-allow, and applies the managed
  `AWSManagedRulesCommonRuleSet` (OWASP core rule set) in non-override mode with
  CloudWatch metrics and sampled requests enabled.
- `aws_wafv2_web_acl_association.api` associates that WebACL to `aws_lb.api`.
- `aws_shield_protection.api` is created only when
  `enable_shield_advanced_protection=true`. AWS Shield Standard already covers
  ALB L3/L4 automatically; Shield Advanced is a paid account-level subscription
  and must not be enabled without owner/security approval and the subscription.

Operator/account evidence (not created by this module): ACM certificate issuance
and DNS validation, automatic renewal and expiry/renewal alerts (21 days before
expiry per WEB-01), external TLS scan, WAF rule/WAF-log review, DDoS/Shield
subscription evidence when Advanced is enabled, and HSTS header evidence from
the deployed app/edge response path. The application also sets secure transport
and trusted-proxy handling (`AUREVIA_TRUSTED_PROXIES` / native forwarded
headers) in `apps/api/src/main/resources/application.yml`; the trusted proxy
range must match the real edge.

Ingress model: the ALB security group currently allows only `admin_cidrs`
(RFC1918/loopback validation). Production public reachability requires an
explicit, owner-approved CIDR/WAF/edge decision; do not widen to public ingress
without that review.

## Database and secret manager contract (OPS-02/OPS-04)

- RDS is private, storage-encrypted (KMS), has automated backups
  (`backup_retention_days >= 7`), backup/maintenance windows, Multi-AZ option,
  deletion protection, final snapshot, IAM DB auth enabled, and managed master
  password (`manage_master_user_password = true`).
- The RDS master password is generated and stored by RDS in AWS Secrets Manager;
  Terraform does not read or emit the password value.
- ECS injects only the DB password from Secrets Manager at task start as
  `AUREVIA_DB_PASSWORD` (`:password::` JSON field). No secret value is stored in
  this repository or in tfvars.
- ECS sets non-secret DB connection env vars read by the API:
  `AUREVIA_DB_URL=jdbc:postgresql://<rds-address>:5432/<db_name>?sslmode=require`
  and `AUREVIA_DB_USER=<db_master_username>`. This matches
  `apps/api/src/main/resources/application.yml` (`spring.datasource.url` reads
  `AUREVIA_DB_URL`, username reads `AUREVIA_DB_USER`, password reads
  `AUREVIA_DB_PASSWORD`). The secret ARN is not used as a DB URL.
- `db_name` is the initial PostgreSQL database created by RDS. Set it before the
  first apply; changing `db_name` or master user on an already-applied instance
  can require a reviewed replacement/restore plan. Database TLS is requested by
  `sslmode=require` in the JDBC URL.
- Least-privilege application DB role: RDS manages the master credential; a
  dedicated non-master runtime role/secret rotation workflow is an operational
  follow-up (see DEPLOYMENT/ops runbooks) and must preserve OPS-02 least
  privilege and OPS-04 restore evidence.

## Prerequisites (owned outside this module)

- Terraform 1.10 or newer (native S3 state locking with `use_lockfile`) and AWS provider 5.x.
- One dedicated AWS account per environment. The committed
  [staging](environments/staging.tfvars.example) and
  [production](environments/production.tfvars.example) files contain **synthetic**
  account ids, regions, CIDRs, bucket names and image digests. Copy one to a
  local `*.tfvars` (the repository ignores that suffix), replace the values
  with approved ones before any real apply, and never commit credentials.
- An encrypted S3 state bucket with native locking and a KMS key, one per
  account. State is configured with a partial `backend "s3" {}` block; supply
  the bucket, key, region and KMS key with `-backend-config` at plan time.
- A pre-provisioned ACM certificate ARN and the API/worker image digests. The
  delivery pipeline passes the exact promoted digest as a variable; image
  promotion, signing and the OIDC deploy role belong to the delivery pipeline,
  not to this module.
- WAF/edge ownership: WAF logging destination/redaction, DNS, certificate
  renewal monitoring, and any Shield Advanced subscription are account/ops
  responsibilities.
- An audited, time-limited production access approval. Applying production is
  a separate, human-authorized action after green CI, a reviewed plan and a
  rehearsed rollback.

## Plan and apply

Run from `infra/cloud`. The backend and variable files differ per account, so
staging can never read or overwrite production state. The provider's
`allowed_account_ids` also fails closed if the wrong credentials are used.

Staging plan:

```bash
cd infra/cloud
terraform init \
  -backend-config="bucket=<staging-state-bucket>" \
  -backend-config="key=aurevia/staging.tfstate" \
  -backend-config="region=<staging-region>" \
  -backend-config="kms_key_id=<staging-state-key-arn>" \
  -backend-config="use_lockfile=true"
terraform plan -out=staging.tfplan \
  -var-file=environments/staging.tfvars.example
```

Production plan (only with approved, time-limited access):

```bash
cd infra/cloud
terraform init \
  -backend-config="bucket=<production-state-bucket>" \
  -backend-config="key=aurevia/production.tfstate" \
  -backend-config="region=<production-region>" \
  -backend-config="kms_key_id=<production-state-key-arn>" \
  -backend-config="use_lockfile=true"
terraform plan -out=production.tfplan \
  -var-file=environments/production.tfvars.example
```

Review the saved plan for the expected account, resource names, private-only
data services, immutable image digests, WAF association to the ALB, and no
unintended RDS replacement (especially `db_name`/master user changes). Apply
only that reviewed plan, in the approved change window, with the required checks
green:

```bash
terraform apply -lock-timeout=5m staging.tfplan
# Production: after approval and a reviewed production plan
terraform apply -lock-timeout=5m production.tfplan
```

Promote the same image digest to staging and production through the delivery
pipeline; do not rebuild per environment. Migrations run as a separate
deployment step before the new task definition is served, using the
expand/contract gate in `scripts/check-migrations.py`. Rollback is the previous
task-definition digest; the database change must be contract-safe first.

## Restore / rollback evidence (OPS-04)

Before pilot and quarterly thereafter, rehearse restore into a clean
environment: restore RDS from automated backup/PITR and restore required object
state, then reconcile hashes/source versions/in-flight deliveries and audit
coverage before reopening writes. Record the plan file name, account id, state
key, image digests, apply actor/approval, restore timestamp, RPO/RTO result, and
reconciliation outcome. This module does not perform the restore drill.

## Offline verification

No cloud credentials or Terraform binary are needed for the policy gate:

```bash
bash infra/cloud/check.sh
```

It runs the synthetic unit suite, proves 100% line coverage of the checker,
asserts the committed Terraform is conforming, and asserts that the synthetic
violation fixture fails with the policy-breach exit code. The Python test
parses the `.tf` files and fails on a public bucket, an unencrypted volume, a
backup-free database, a wildcard IAM role, or missing edge WAF/association.

When `terraform` is installed, `check.sh` also runs `terraform fmt -check`. It
runs `terraform validate` only when the module is already initialized (no
network/init during the offline gate). For a full local validation:

```bash
cd infra/cloud
terraform fmt -check -recursive .
terraform init -backend=false -input=false
terraform validate -no-color
```

## Scope limits

This module does not create the OIDC deploy role, sign images, provision TLS
certificates, register DNS, configure WAF logging/redaction, subscribe to Shield
Advanced, or perform the restore drill. Those are separate, authorized work
described in `infra/DEPLOYMENT.md` and the operations runbooks. All identifiers
in this directory are synthetic; no real patient data or credential is present.

The offline checker is a guardrail, not a complete policy proof. It reads only
`*.tf` files directly under this directory: a `*.tf.json` file fails closed
rather than being silently skipped, but policies built from
`data "aws_iam_policy_document"` blocks, `file()` references or values supplied
in tfvars are not evaluated by it and need ordinary code review. It does not
evaluate WAF rule quality, log redaction, SG CIDR policy, certificate
lifecycle, or account-level Shield subscription. The backend is partially
configured by design: CI must supply account-scoped `-backend-config` values,
and the saved plan must name the expected account and state key.
