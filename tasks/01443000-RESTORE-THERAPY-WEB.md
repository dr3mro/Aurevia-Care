- [ ] RESTORE-THERAPY-WEB · Staff web: restore therapy episodes, outcomes, progress and discharge
  - priority: normal
  - attempts: 0
  - requirements: PT-01, WEB-09
  - scope: apps/staff-web/src/features/therapy
  - depends: AUD-20261128-02
  - details:
    Checked 2026-12-25: do not restore unchanged. The old client needs referral list, accept, note sign, addendum and discharge routes that were never built, and it lists referrals from `/appointments`.
    Evidence: `BUILD-47` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/therapy` and it was never put back. `/therapy` opens "not found".
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/therapy`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. The API exposes only accept and read today, so this task waits for AUD-20261128-02 (at its attempt limit; see ATTEMPT-CAP-TRIAGE). Signed notes are read-only and discharge closes the referral.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

