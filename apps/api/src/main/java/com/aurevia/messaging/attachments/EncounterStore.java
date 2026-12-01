package com.aurevia.messaging.attachments;

import java.util.Optional;

/**
 * Tenant-scoped boundary for the canonical encounter-to-patient ownership fold.
 *
 * <p>An encounter is owned by exactly one patient inside its organization. This
 * store resolves that link so a chart-filing command can verify the encounter
 * belongs to the same patient as the published attachment without trusting any
 * request-supplied binding. Forced row-level security confines every read to the
 * active tenant.</p>
 */
public interface EncounterStore {

    /**
     * Resolve the patient that owns one encounter in the active tenant.
     *
     * @param organizationId active organization
     * @param encounterId    tenant-local encounter identifier
     * @return the owning patient identifier, or empty when the encounter is not
     *         visible in this tenant
     */
    Optional<String> patientId(String organizationId, String encounterId);
}
