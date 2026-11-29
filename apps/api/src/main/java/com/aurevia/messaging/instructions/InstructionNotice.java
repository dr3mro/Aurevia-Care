package com.aurevia.messaging.instructions;

/**
 * The only notification payload the instruction slice may emit.
 *
 * <p>The factory accepts no patient, clinician, facility, revision or time value,
 * so a notice cannot carry clinical detail even by accident. The patient
 * retrieves the instruction only after authenticating. This is a separate type
 * from {@link com.aurevia.messaging.appointments.GenericPushNotice}: appointment
 * delivery is bound to a device token and has a different outcome vocabulary,
 * while an instruction delivery outcome is recorded as a typed fact here.</p>
 *
 * @param title    fixed generic title
 * @param body     fixed generic body without numbers or identifiers
 * @param deepLink fixed in-app route containing no resource identifier
 * @return this record
 */
public record InstructionNotice(String title, String body, String deepLink) {

    /** Fixed generic title; no patient or instruction data. */
    public static final String GENERIC_TITLE = "Instruction update";
    /** Fixed generic body; no patient or instruction data. */
    public static final String GENERIC_BODY =
            "You have an update about your instructions. Open the app to view details.";
    /** Fixed in-app route; no instruction identifier is placed in a notification. */
    public static final String GENERIC_LINK = "aurevia://instructions";

    /**
     * Return the single allowed instruction-update notification.
     *
     * @return the generic notice
     */
    public static InstructionNotice instructionUpdate() {
        return new InstructionNotice(GENERIC_TITLE, GENERIC_BODY, GENERIC_LINK);
    }

    /**
     * Report whether a caller-supplied detail would be exposed by this notice.
     *
     * <p>Callers and tests use this to prove that patient, clinician, facility,
     * time and clinical text values never appear in a notification.</p>
     *
     * @param detail candidate sensitive value, possibly {@code null}
     * @return {@code true} when the value appears in the title, body or link
     */
    public boolean reveals(String detail) {
        if (detail == null || detail.isBlank()) {
            return false;
        }
        return title.contains(detail) || body.contains(detail) || deepLink.contains(detail);
    }
}
