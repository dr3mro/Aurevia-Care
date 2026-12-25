# Radiology task guide

- Requirements: PRD-01, UX-01
- Role in the staff web: `radiology`
- Planned screens: Orders, Radiology

The radiology worklist (`/radiology`) now exists and can schedule an order, link
a study and send a report. The order list and the full report page with addenda
do not exist yet (`RESTORE-ORDERS-WEB`, `RADIOLOGY-REPORT-WEB`). The steps below
were written from the design before the worklist was built, so labels may
differ; task `ROLE-GUIDES-REFRESH` will rewrite them. A step marked `PLANNED:`
names the task that will complete it.

## What you will do most

1. `PLANNED: RESTORE-ORDERS-WEB` — **See imaging orders.** Screen: **Orders**. Filter the
   order list by status and open a row for **Order detail**. You should see the
   order fields and the task state timeline for the work you can act on.

2. **Schedule a study.** Screen: **Radiology**. From the
   order, set the schedule step with an accession and a modality. You should
   see the study linked to the order and the scheduled time.

3. **Link the study to the right patient.** Screen:
   **Radiology**. Check the patient and accession before saving the link. If
   they do not match, the mismatch is shown and nothing is saved.

4. `PLANNED: RADIOLOGY-REPORT-WEB` — **Sign an interpretation.** Screen: **Radiology**.
   Write the interpretation and sign it. You should see a signed report that the
   referrer can view. Corrections are added as addenda; a signed report is not
   edited in place.

5. `PLANNED: RESULTS-WEB-LIVE` — **Follow the result.** Screen: **Results**. Review the
   report for your order and acknowledge it when it needs action. You should
   see the review state change while the delivery state stays separate.

6. `PLANNED: RESTORE-ORDERS-WEB` — **Ask for clarification.** Screen: **Order detail**.
   Press clarify and give a reason when the order is not clear. You should see
   the reason recorded in the timeline and the task state updated.

Use the [Clinician](clinician.md) guide for chart work that is available today.
