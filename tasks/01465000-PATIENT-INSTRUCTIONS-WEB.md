- [-] PATIENT-INSTRUCTIONS-WEB · Staff web: send, replace and withdraw patient instructions
  - agent: swarm-10
  - attempts: 2
  - priority: normal
  - requirements: MSG-04, MSG-05, WEB-09
  - scope: apps/staff-web/src/features/patientinstructions
  - details:
    Evidence: the `/api/v1/patient-instructions` routes and the overdue-acknowledgment list have no staff-web caller, so units cannot send preparation or home-care instructions.
    1. Compose from an approved template or allowed free text, link the appointment, order, referral or prescription, and set an optional due date and acknowledgment request.
    2. Show sent, seen and acknowledged as separate facts, with overdue items for the owning unit.
    Run `bash apps/staff-web/check.sh`.

