# Staff web: visit worklist from check-in to encounter

Task: CLINIC-VISIT-FLOW-WEB
Requirements: CLN-02, CLN-03, WEB-09
Scope: apps/staff-web/src/features/clinicvisit

## Plan

- Add `apps/staff-web/src/features/clinicvisit/` with `routes.ts`, `domain.ts`, `api.ts`, `messages.ts`, `ClinicVisitPage.tsx`, and tests.
- Route `/checkin` is auto-registered by feature route glob (nav entry already exists).
- Worklist: load facility worklist via `GET /api/v1/clinic/worklist?facilityCode=...` (tenant-scoped, uses useApi). Show loading/empty/error/conflict/session-expired states.
- Identity verification: two-identifier form (requires 2 identifiers) or documented alternate path; posts `POST /api/v1/clinic/verifications` with `Idempotency-Key`.
- Check-in: `POST /api/v1/clinic/appointments/{id}/check-in` with `If-Match` (appointment version) after verification; refreshes worklist.
- Walk-in intake: `POST /api/v1/clinic/worklist/intake` with facilityCode, patientId, reason.
- Assign: `POST /api/v1/clinic/worklist/{id}/assign` with `If-Match` (worklist item version) and assigneeSubject.
- Handoff: `POST /api/v1/clinic/worklist/{id}/handoff` with `If-Match`, toSubject, reason; requires active assignee (UI blocks when none; server enforces).
- Vitals: form with measurement kind/value/unit/measuredAt (units and time). Role-gated: `reception` cannot record vitals (only clinical_assistant/clinician per WorklistPolicy VITALS_RECORD). Submit calls typed API function.
- Open encounter: `POST /api/v1/clinic/appointments/{id}/open-encounter` with `If-Match`, then navigate to patient chart `/patients/:patientId/chart` (note editor entry point).
- Appointment actions: complete, no-show, reschedule via `/api/v1/appointments/{id}/...` with reason where required (no-show requires reason, reschedule requires reason/start; complete uses start command body as per contract). UI asks for reason before sending.
- Two users acting on one row: version precondition (If-Match) surfaced as conflict; stale row shows conflict and reload/copy behavior.
- i18n: English and Arabic strings; layout uses existing logical CSS.

## Acceptance mapping

- CLN-02: two-identifier verification, facility worklist ordered, assignment timestamp, handoff requires active assignee, only eligible roles record vitals/open encounter.
- CLN-03: vitals captured with units and measurement time; open encounter leads to note editor/chart.
- WEB-09: loading/empty/error/timeout/offline/forbidden/stale-version conflict/session-expired states handled via StateViews/useApi; conflict preserves typed work.

## Test evidence

(pending)

## Coverage

(pending)

## Review verdicts

(pending)

## Findings

(pending)

## Lessons for workers

(pending)
