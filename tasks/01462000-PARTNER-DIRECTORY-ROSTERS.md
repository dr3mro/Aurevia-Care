- [-] PARTNER-DIRECTORY-ROSTERS · Referral partner directory and coverage rosters (API and staff web)
  - agent: swarm-2
  - attempts: 1
  - priority: high
  - requirements: ADM-01, XCH-05, MSG-06
  - scope: apps/api/src/main/java/com/aurevia/config/partners, apps/api/src/main/java/com/aurevia/config/rosters, apps/api/src/test/java/com/aurevia/config/partners, apps/staff-web/src/features/coverage, db/migrations/V113__partner_directory_rosters.sql, contracts
  - reserved: V113
  - details:
    Evidence: BUILD-73 (PR #318) merged only a note about missing APIs. `config/rosters` still has no controller or durable roster, and no partner directory exists. Critical results need a roster to find backup coverage.
    1. API: a versioned partner directory (organization, service lines, channels, approval) and dated rosters for each unit and queue, with gaps reported.
    2. Page `/admin/coverage` to edit both and show gaps for the next 14 days.
    3. Tests: a gap raises the missing-coverage queue; an unapproved partner cannot receive an order; another tenant's roster is concealed.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`. Run `bash apps/staff-web/check.sh`.

