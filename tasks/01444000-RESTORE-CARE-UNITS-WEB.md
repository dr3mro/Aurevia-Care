- [x] RESTORE-CARE-UNITS-WEB · Staff web: restore care-unit service hours, coverage and response targets
  - agent: swarm-6
  - pr: 2196
  - evidence: PR #2196 merged 2026-12-28; lint fix pushed (UnitsPage.commands.test.tsx describe split); CI frontend passed after rerun
  - attempts: 4
  - priority: normal
  - requirements: MSG-06, WEB-09
  - scope: apps/staff-web/src/features/units
  - details:
    Checked 2026-12-25: do not restore unchanged. The old client calls `/api/v1/units/...`, which does not exist. Rebuild `api.ts` on `/api/v1/care-units/{unitId}/service-profile`, `/service-profiles` and `/service-profiles/{profileId}/approve`. There is no enable or disable route; ask for one if it is needed.
    Evidence: `BUILD-49` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/units` and it was never put back. The care-unit service-profile and supervisor-snapshot routes have no client, so a unit cannot publish its hours or see its backlog.
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/units`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. Register `/admin/units`. Cover draft, approve, version history, next opening time and the supervisor view.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

