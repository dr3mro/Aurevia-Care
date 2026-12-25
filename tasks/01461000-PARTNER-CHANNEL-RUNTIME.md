- [ ] PARTNER-CHANNEL-RUNTIME · Connect the HL7 and FHIR adapters to authenticated partner endpoints
  - priority: normal
  - attempts: 0
  - requirements: XCH-01, XCH-04, ARC-05, PRD-02
  - scope: apps/api/src/main/java/com/aurevia/exchange/partner, apps/api/src/test/java/com/aurevia/exchange/partner, db/migrations/V112__partner_credentials.sql, contracts
  - reserved: V112
  - depends: DELIVERY-WORKER
  - details:
    Evidence: the HL7 v2 and FHIR R4 mappers are used only by the conformance package, and no class implements `PartnerChannel`. External laboratories, radiology systems and pharmacies cannot exchange anything yet.
    1. Inbound: an HTTPS endpoint with scoped partner credentials that accepts HL7 results and FHIR bundles, removes duplicates by sender and message ID, and sends mismatches to reconciliation.
    2. Outbound: implement `PartnerChannel` over HTTPS for the delivery worker. Keep each partner disabled until a named approval exists.
    3. Replay the synthetic fixtures through the real endpoint: duplicates, corrections, reordering and an outage. Real partner contracts and certification stay with the owner.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

