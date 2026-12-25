- [ ] STAFF-MESSAGING-MOUNT · Staff web: real directory, instant messenger, attachments and settings
  - priority: normal
  - attempts: 0
  - requirements: MSG-02, MSG-03, WEB-09
  - scope: apps/staff-web/src/features/staffmsg
  - depends: STAFF-WEB-REAL-SESSION
  - details:
    Evidence: no page mounts `MessengerPanel` or `SettingsPage`. `MailPage` uses fixture people for the sender and recipients, and `DirectoryPage` shows only fixtures. The staff attachment and reference routes have no caller.
    1. Use the session and the directory API for sender and recipients. Mount the messenger with its unread badge, and register settings.
    2. Connect attachment upload, scan state and patient references for mail and instant messages.
    3. Tests: a facility without cross-facility permission, a failed send that keeps the draft, a tenant switch.
    Run `bash apps/staff-web/check.sh`.

