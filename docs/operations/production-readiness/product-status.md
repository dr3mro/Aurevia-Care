# Product status: what a person can use today

- Date: 2026-12-25 · Checked at: `3baaf9a26` on `main` · Requirements: PRD-01 to PRD-06
- Evidence source: file reads, Git history and a comparison of the published API routes with the staff web and patient app sources. No screen was walked through, no Java or web suite was run, and no human or clinical feedback is recorded here.
- Task state lives in `tasks/`. This page explains the state for each audience; the [requirement traceability](requirement-traceability.md) and the [WEB evidence register](evidence.md) hold the proof.

## Summary

The API is broad: 382 published paths, forced row-level security and 74 migrations. The applications are far behind it. A user who signs in cannot yet work in their own organization, several specialty screens are missing, and some screens show invented data. The product is a strong back end with a partial demonstration interface. It is not ready for a pilot.

The tracker holds 999 done, 422 open, 17 taken and 7 incomplete tasks before this update. The done count overstates delivery for the reasons below.

## Three causes behind the gap

1. **A batch deleted finished work.** Commit `be171ca48` (2026-11-21, "Integrate swarm PRs (reconciled)") removed 245 files. Later work rebuilt the laboratory, results, messages and operations screens. The finance and policy screens, `infra/cloud` and `infra/loadtest` were restored on 2026-12-25. The therapy, prescription, order, care-unit and fuller radiology screens are still missing: they call routes or need records that the API does not provide, so each needs a rebuilt client. Their code is still in Git history.
2. **Blocker notes were counted as delivery.** BUILD-72 to BUILD-75 and SMSG-17 merged a note about a missing API and were marked done.
3. **Components are tested but not mounted.** Order entry, the prescriber's pharmacy view, printing, imaging reports, the messenger and five patient-app features pass their tests on harness pages, but no user can open them.

## Status by audience

| Audience | API | What a user can open | Main gap | Next tasks |
|---|---|---|---|---|
| Tenancy and identity | Isolation, roles, invitations and history exist | Facilities, staff, configuration, clinical policies, audit | Role, user and organization list are synthetic in the staff web; no way to create an organization | `SESSION-CONTEXT-API`, `STAFF-WEB-REAL-SESSION`, `TENANT-PROVISIONING` |
| Clinic | Scheduling, check-in, chart, notes, follow-up | Booking, patient search, chart view, note editor | No visit worklist, no chart entry, no order or prescription from the chart | `CLINIC-VISIT-FLOW-WEB`, `CHART-ENTRIES-WEB`, `RESTORE-PRESCRIPTIONS-WEB`, `CHART-WORKSPACE-MOUNTS` |
| Laboratory | Accession, results, release, outage | Collection desk uses the API; result entry, release and turnaround use fixtures | Results a user enters are not saved; no incoming order list, and the API never creates the recipient's response record | `LAB-RESULTS-WEB-LIVE`, `ORDER-RESPONSE-INTAKE`, `RESTORE-ORDERS-WEB` |
| Radiology | Worklist, study link, report, addenda | Worklist | No structured report page, no addenda | `RADIOLOGY-REPORT-WEB` |
| Pharmacy | Inbox, status, clarification, substitution | Inbox and item detail | Prescribers have no screen to write or answer | `RESTORE-PRESCRIPTIONS-WEB`, `CHART-WORKSPACE-MOUNTS` |
| Physical therapy | Accept and read only over HTTP | Nothing | Commands and screens | AUD-20261128-02, `RESTORE-THERAPY-WEB` |
| Finance | Complete invoice ledger | Invoice list, detail, issue, payment, refund, credit and void | No form to create an invoice, no daily reconciliation screen | `RESTORE-FINANCE-WEB` |
| Results and safety | Critical-result commands by ID | Results and critical queue with synthetic rows and empty actions | An acknowledgment is not recorded | `RESULTS-WORKLIST-API`, `RESULTS-WEB-LIVE` |
| Patient | Access, reports, messages, instructions | Four tabs with fixed synthetic identity | No real sign-in; prescriptions, tracker, handouts and units are unreachable | `PATIENT-SIGN-IN`, `PATIENT-APP-FEATURE-MOUNTS` |
| Exchange and partners | HL7, FHIR and outbox logic | Partner board with fixtures | Nothing sends the outbox; adapters are not connected | `DELIVERY-WORKER`, `PARTNER-CHANNEL-RUNTIME` |
| Notifications and files | Facts and quarantine states | Not applicable | Push is recorded as delivered without sending; no malware scanner | `PUSH-DELIVERY-HONESTY`, `ATTACHMENT-SCANNER` |
| Hosting | Container image and drill scripts | Local image | Infrastructure code is restored but not reviewed or applied; image pins one organization | `RESTORE-CLOUD-INFRASTRUCTURE`, `APP-IMAGE-TENANT-HEADER` |

## Order of work

1. **Keep `main` honest:** `INTEGRATION-DELETION-GUARD`, `DELIVERED-SCOPE-CHECK`, `FAILURE-CLASS-TOOLING-TESTS`, `ATTEMPT-CAP-TRIAGE`.
2. **Real users in real organizations:** `SESSION-CONTEXT-API`, `STAFF-WEB-REAL-SESSION`, `APP-IMAGE-TENANT-HEADER`, `TENANT-PROVISIONING`.
3. **Patient safety:** `RESULTS-WORKLIST-API`, `RESULTS-WEB-LIVE`, `LAB-RESULTS-WEB-LIVE`, `PARTNER-DIRECTORY-ROSTERS`, `ATTACHMENT-SCANNER`, `PUSH-DELIVERY-HONESTY`.
4. **Complete each workplace:** the restore, clinic, radiology and release tasks.
5. **Connect organizations and patients:** `DELIVERY-WORKER`, `EXCHANGE-TWO-TENANT-JOURNEY`, `PATIENT-SIGN-IN`, `PATIENT-APP-FEATURE-MOUNTS`.
6. **Prove it:** `LIVE-APP-JOURNEYS`, then the gate packs and the [launch checklist](launch-checklist.md).

## What agents cannot finish

- `PRODUCT-SCOPE-DECISION`: pharmacy stock and dispensing, an image archive, insurance claims and proxy access are outside the V1 specification. The owner decides whether to add them.
- Identity provider, push provider, cloud and app-store accounts, partner contracts, the penetration test, and the legal, privacy and clinical sign-offs in the launch checklist.
