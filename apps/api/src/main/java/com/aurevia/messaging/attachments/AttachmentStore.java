package com.aurevia.messaging.attachments;

import java.util.List;
import java.util.Optional;

import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentEvent;
import com.aurevia.messaging.attachments.AttachmentContract.ChartFiling;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.EventType;

/**
 * Tenant-scoped persistence boundary for attachments.
 *
 * <p>Every method takes the active organization explicitly so a caller can
 * never read another tenant's row by guessing a local identifier. The
 * authoritative adapter is the JDBC implementation with forced row-level
 * security; in-memory fakes are test-only.</p>
 */
public interface AttachmentStore {

    /**
     * Read a verified connection grant by its tenant-local identifier.
     *
     * @param organizationId active organization
     * @param connectionId   tenant-local connection identifier
     * @return the grant when it exists in this tenant
     */
    Optional<ConnectionGrant> grant(String organizationId, String connectionId);

    /**
     * Seed or replace a synthetic connection grant.
     *
     * @param grant grant to store in its owning organization
     */
    void putGrant(ConnectionGrant grant);

    /**
     * Read one attachment by its tenant-local identifier.
     *
     * @param organizationId active organization
     * @param id             tenant-local attachment identifier
     * @return the attachment when it exists in this tenant
     */
    Optional<Attachment> attachment(String organizationId, String id);

    /**
     * Insert or replace one attachment in its owning organization.
     *
     * @param attachment attachment to store
     */
    void putAttachment(Attachment attachment);

    /**
     * List every attachment owned by one organization.
     *
     * @param organizationId active organization
     * @return immutable snapshot of this tenant's attachments
     */
    List<Attachment> attachments(String organizationId);

    /**
     * Append one immutable fact to the tenant's ledger.
     *
     * @param event fact to append
     */
    void appendEvent(AttachmentEvent event);

    /**
     * Persist one chart-filing provenance row at most once per attachment.
     *
     * @param filing provenance to insert
     * @return {@code true} when this call inserted the row
     */
    boolean insertChartFilingIfAbsent(ChartFiling filing);

    /**
     * Append one filing fact at most once per attachment.
     *
     * @param event filing fact to append
     * @return {@code true} when this call appended the fact
     */
    boolean appendFilingFactIfAbsent(AttachmentEvent event);

    /**
     * Read every recorded fact for one organization in recorded order.
     *
     * @param organizationId active organization
     * @return immutable snapshot of this tenant's facts
     */
    List<AttachmentEvent> events(String organizationId);

    /**
     * Check whether one attachment was already filed in the active tenant.
     *
     * <p>The default implementation reads the append-only ledger through
     * {@link com.aurevia.messaging.attachments.AttachmentStore#events(String)}.
     * Durable implementations override it with an indexed existence probe so a
     * filing request does not load the whole tenant ledger.</p>
     *
     * @param organizationId active organization
     * @param attachmentId   tenant-local attachment identifier
     * @return {@code true} when a filing fact already exists for this file
     */
    default boolean hasFilingFact(String organizationId, String attachmentId) {
        return events(organizationId).stream()
                .anyMatch(fact -> fact.eventType() == EventType.FILED_TO_CHART
                        && attachmentId.equals(fact.attachmentId()));
    }
}
