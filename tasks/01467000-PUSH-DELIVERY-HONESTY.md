- [-] PUSH-DELIVERY-HONESTY · Record a push notification as delivered only when a provider confirms it
  - agent: swarm-1
  - attempts: 1
  - priority: high
  - requirements: PAT-01, MSG-05, OPS-05
  - scope: apps/api/src/main/java/com/aurevia/messaging/appointments, apps/api/src/main/java/com/aurevia/messaging/instructions, apps/api/src/test/java/com/aurevia/messaging/push
  - details:
    Evidence: `PatientAppointmentPushGateway` and `LocalInstructionNotificationAdapter` return `DELIVERED` without sending anything. Staff would believe a patient was told.
    1. Without a configured provider, record "not sent: no provider" and raise the failed-notification queue. Refuse to start the production profile with a local adapter.
    2. Put one provider port behind both flows, with an HTTP adapter for APNs and FCM that is disabled until credentials exist. Send only the generic text.
    3. Tests: provider accept, reject, invalid token (device deactivated) and timeout. The owner supplies provider accounts; never commit a key.
    Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

