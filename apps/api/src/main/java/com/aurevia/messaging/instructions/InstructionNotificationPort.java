package com.aurevia.messaging.instructions;

/**
 * Instruction-owned boundary for delivering a patient notification.
 *
 * <p>Dispatch and delivery are different durable facts: the service requests a
 * dispatch before calling this port, then records the returned outcome as a
 * separate typed fact. The notice is deliberately generic so no title, body,
 * reason, identifier or time can cross this boundary. The local adapter in this
 * delivery does not contact a provider, so DELIVERED means the generic boundary
 * accepted the notice, not that a device received it.</p>
 */
public interface InstructionNotificationPort {

    /** Provider-independent disposition of one instruction notice. */
    enum Outcome {
        /** The generic delivery boundary accepted the notice. */
        DELIVERED,
        /** The boundary refused the notice or failed while sending it. */
        FAILED
    }

    /**
     * Deliver one generic notice through this boundary.
     *
     * @param notice fixed PHI-free notice; never carries clinical detail
     * @return the delivery outcome
     */
    Outcome send(InstructionNotice notice);
}
