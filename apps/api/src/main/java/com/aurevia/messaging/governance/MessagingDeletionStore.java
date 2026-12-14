package com.aurevia.messaging.governance;

import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;

/**
 * Atomic retention-deletion boundary for tenant-owned messaging resources.
 *
 * <p>This is a deliberately narrow interface: the read-only governance store
 * is unchanged, and the runtime role receives only the DELETE privilege this
 * command needs (V106). The delete and its evidence append share one
 * tenant-guarded transaction so a deletion can never be left unrecorded, and
 * the database's unique key makes a repeated command a no-op. Implementations
 * must name the organization on every statement because forced row-level
 * security is the tenant boundary, not an application-side filter.</p>
 */
public interface MessagingDeletionStore {

    /**
     * Remove one resource and append its immutable deletion evidence atomically.
     *
     * @param evidence tenant-scoped attribution of the deletion; a blank reason
     *                 or approver fails the write and rolls the DELETE back
     * @return {@code true} when a resource was removed and evidence was appended,
     *         {@code false} when the resource was already gone (a replay)
     */
    boolean deleteResourceWithEvidence(DeletionEvidence evidence);
}
