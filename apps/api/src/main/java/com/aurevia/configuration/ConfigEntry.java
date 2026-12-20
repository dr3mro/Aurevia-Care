package com.aurevia.configuration;

/**
 * One immutable version of a tenant configuration key, together with its approval facts.
 *
 * <p>A draft entry exists before approval and becomes effective only after a separate named
 * approval and once its effective instant has passed. The author and approver are derived from
 * the authenticated actor by the service and repository; callers do not supply those identities.</p>
 *
 * @param key           tenant-local configuration key
 * @param version       monotonic version allocated by the database for this key
 * @param value         opaque configuration value stored as provided
 * @param status        {@code pending} before approval, {@code approved} afterwards
 * @param effectiveFrom instant from which an approved version may be selected as effective
 * @param createdBy     user identifier of the author, derived from the actor, or {@code null} in projections without it
 * @param approvedBy    user identifier of the named approver, or {@code null} while pending
 * @param approvedAt    approval instant, or {@code null} while pending
 * @param note          approval note supplied by the approver, or {@code null}
 */
public record ConfigEntry(String key, int version, String value, String status, String effectiveFrom,
                          String createdBy, String approvedBy, String approvedAt, String note) {
}
