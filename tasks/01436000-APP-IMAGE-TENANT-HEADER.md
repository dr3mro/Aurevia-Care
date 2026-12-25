- [ ] APP-IMAGE-TENANT-HEADER · Stop the application image from pinning every request to the demo organization
  - priority: high
  - attempts: 0
  - requirements: IAM-01, ARC-02
  - scope: infra/app/nginx.conf, infra/app/start.sh, scripts/tests/test_app_image_identity.py
  - details:
    Evidence: `infra/app/nginx.conf` overwrites `X-Active-Organization` and `X-Synthetic-Subject` on every `/api` request, and `infra/app/start.sh` always seeds the demo organization. The published image therefore ignores the organization a user chooses. Several seed commands also hide failures with `|| true`.
    1. Set the synthetic subject and seed demo data only when the profile is `synthetic-auth`. Otherwise remove `X-Synthetic-Subject` and pass the caller's `X-Active-Organization` through unchanged.
    2. In synthetic mode seed two organizations, so switching and isolation can be tried locally. Fail startup when a seed fails.
    3. Test both generated configurations. Coordinate with APP-IMAGE-LOCAL-RUN-AUTH, which decides how a local run signs in.
    Run `bash scripts/smoke-image.sh` where a container runtime exists.

