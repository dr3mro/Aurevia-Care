- [-] INTERFACE-HEALTH-LIVE · Real turnaround and partner-health data for the lab and partner boards
  - agent: swarm-2
  - attempts: 1
  - priority: normal
  - requirements: OPS-05, LAB-01, ADM-02
  - scope: apps/api/src/main/java/com/aurevia/observability/interfacehealth, apps/api/src/test/java/com/aurevia/observability/interfacehealth, apps/staff-web/src/features/labboard, apps/staff-web/src/features/partnerboard, contracts
  - details:
    Evidence: `LabBoardPage` and `PartnerBoardPage` render fixtures because no endpoint reports turnaround or partner delivery health.
    1. Add tenant-scoped read routes computed from accession times, delivery events and dead letters. Return counts and times, never patient data.
    2. Connect both boards and show when the data was measured.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`. Run `bash apps/staff-web/check.sh`.

