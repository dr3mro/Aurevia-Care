- [-] RESTORE-CLINICAL-POLICY-WEB · Staff web: restore templates, field dictionaries and release policies
  - agent: swarm-8
  - attempts: 3
  - priority: normal
  - requirements: CLN-04, ADM-01, XCH-06, WEB-09
  - scope: apps/staff-web/src/features/policies
  - details:
    Progress 2026-12-25: the templates, dictionaries and release-policy page is restored with its tests at `/admin/policies` for tenant administrators. It uses the configuration and catalog routes. Still missing: the versioned diagnosis catalogs and dictionaries behind `/api/v1/clinical-catalog`.
    Evidence: `BUILD-50` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/policies` and it was never put back. The clinical-catalog routes for diagnosis catalogs and dictionaries have no client.
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/policies`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. Register `/admin/policies`. A version needs a named approver and an effective date, and older notes keep the meaning of their saved version.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

