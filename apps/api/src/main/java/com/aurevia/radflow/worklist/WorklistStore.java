package com.aurevia.radflow.worklist;

import java.util.List;

/**
 * Durable read and append port for the performing-site radiology worklist.
 *
 * <p>Every operation is scoped to the active tenant. Revisions are append-only: a receive inserts
 * version one and later commands insert the next version only when the expected current version still
 * exists. An implementation must survive process restarts and be visible to every replica, and must not
 * expose another tenant's or site's rows.</p>
 */
public interface WorklistStore {

    /**
     * Read the current (highest-version) revision of one worklist order in a tenant.
     *
     * @param organizationId active tenant identifier
     * @param orderId        tenant-local order identifier
     * @return the current revision, or {@code null} when this tenant has no such order
     */
    WorklistOrder findCurrent(String organizationId, String orderId);

    /**
     * Read the append-only revision history of one worklist order in a tenant.
     *
     * @param organizationId active tenant identifier
     * @param orderId        tenant-local order identifier
     * @return revisions oldest first, or an empty list when this tenant has no such order
     */
    List<WorklistOrder> listHistory(String organizationId, String orderId);

    /**
     * List the current revision of every order owned by one performing site in a tenant.
     *
     * @param organizationId   active tenant identifier
     * @param performingSiteId performing site whose current orders are requested
     * @return current revisions for the site, in no guaranteed order
     */
    List<WorklistOrder> listCurrentBySite(String organizationId, String performingSiteId);

    /**
     * Insert one revision. The first revision (version 1) conflicts when the order already exists; a
     * later revision conflicts when that version was already appended.
     *
     * @param revision revision to persist
     * @return the persisted revision, or {@code null} when the revision version already exists
     */
    WorklistOrder insertRevision(WorklistOrder revision);

    /**
     * Append one immutable domain fact.
     *
     * @param event fact to persist
     */
    void appendEvent(WorklistEvent event);

    /**
     * List immutable domain facts emitted for one tenant in emission order.
     *
     * @param organizationId active tenant identifier
     * @return tenant events in emission order, or an empty list
     */
    List<WorklistEvent> listEvents(String organizationId);

    /**
     * List immutable domain facts emitted for one performing site in a tenant in emission order.
     *
     * @param organizationId   active tenant identifier
     * @param performingSiteId performing site whose facts are requested
     * @return site events in emission order, or an empty list
     */
    List<WorklistEvent> listEventsForSite(String organizationId, String performingSiteId);
}
