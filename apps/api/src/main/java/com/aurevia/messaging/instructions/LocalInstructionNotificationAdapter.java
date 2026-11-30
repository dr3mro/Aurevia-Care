package com.aurevia.messaging.instructions;

import org.springframework.stereotype.Component;

import com.aurevia.messaging.instructions.InstructionNotificationPort.Outcome;

/**
 * Local-only delivery boundary for patient instructions.
 *
 * <p>No APNs/FCM provider is part of this delivery, so this adapter accepts the
 * single generic notice without opening a network connection, logging a token or
 * emitting clinical detail. It exists so the dispatch-to-delivery fact chain is
 * testable without a deployment decision. The recorded DELIVERED fact therefore
 * means this boundary accepted the notice; a real provider adapter must replace
 * this bean before patient enablement.</p>
 */
@Component
public final class LocalInstructionNotificationAdapter implements InstructionNotificationPort {

    /** {@inheritDoc} */
    @Override
    public Outcome send(InstructionNotice notice) {
        return Outcome.DELIVERED;
    }
}
