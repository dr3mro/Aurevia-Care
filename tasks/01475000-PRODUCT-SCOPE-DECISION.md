- [!] PRODUCT-SCOPE-DECISION · Owner decision: which excluded features join the product after V1
  - priority: normal
  - attempts: 0
  - requirements: PRD-04, PRD-06
  - scope: docs/decisions/0006-product-scope-after-v1.md
  - details:
    Incomplete because a person must decide; do not dispatch. On 2026-12-25 the owner asked for a complete multi-tenant system for clinics, laboratories, radiology, pharmacies and patients. Section 1 of the specification excludes parts of that on purpose, so no implementation task was added for them:
    - Pharmacy: stock, purchasing, batch and expiry tracking, full dispensing, point of sale, controlled-drug prescribing.
    - Radiology: an image archive (PACS) and a diagnostic image viewer.
    - Laboratory: direct analyser connections and quality-control charts (not mentioned in the specification).
    - Clinic and finance: insurance eligibility, claims, card payments and an accounting ledger.
    - Patients: guardian and proxy access for children and dependants, video visits.
    Next action: the owner marks each item as next version, later or never. Suggested order: proxy access, pharmacy stock and dispensing, insurance claims, then imaging. Accepted items need a specification revision with requirement IDs before any task is written.

