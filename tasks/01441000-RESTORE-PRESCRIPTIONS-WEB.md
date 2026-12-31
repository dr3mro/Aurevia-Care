- [x] RESTORE-PRESCRIPTIONS-WEB · Staff web: restore prescribing (draft, drug search, allergy check, attest, send or print)
  - pr: #2207
  - evidence: PR #2207; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/RESTORE-PRESCRIPTIONS-WEB.md; simulated review only
  - attempts: 5
  - priority: high
  - requirements: RX-01, RX-02, WEB-09
  - scope: apps/staff-web/src/features/prescriptions
  - details:
    Checked 2026-12-25: do not restore unchanged. The old client posts to `/prescriptions/{id}/submit` and `/reconcile` and searches `/catalogs/drugs`; none of these match today's contract. Rebuild `api.ts` on `/prescription-drafts` (create, allergy-check, select-medication), `/drug-catalog/search`, and `/prescriptions/{id}/attest`, `/transmit`, `/verify-partner-status` and `/retry`. The components are reusable.
    Evidence: `BUILD-45` is marked done, but commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") deleted `apps/staff-web/src/features/prescriptions` and it was never put back. A prescriber cannot write a prescription in the running app, so the pharmacy inbox has no source. The prescription, prescription-draft and drug-catalog routes have no client.
    1. Recover the code: `git ls-tree -r --name-only be171ca48^ -- apps/staff-web/src/features/prescriptions`, then `git show be171ca48^:<path>` for each file. Treat it as a draft: port it to the current generated client, `ApiPage`, breakpoints and lint rules.
    2. Export the prescribing panel for the chart and add a route for one prescription. Show allergy mismatches and unknowns with an override reason, and make an ambiguous transmission offer reconcile, never a blind resend.
    3. Tests: every state in `docs/design/screens-and-navigation.md` section 4, a stale version that keeps typed work, a forbidden role, a tenant switch that clears data, English and Arabic.
    Run `bash apps/staff-web/check.sh`.

