/**
 * Radiology imaging order domain kernel and HTTP entry point.
 *
 * <p>This package owns imaging order intake, scheduling, accessioning, external
 * study association, interpretation signing, addenda, critical communication and
 * study-link review. The service is a tenant-scoped domain kernel that keeps
 * append-only order and interpretation revisions and evaluates commands against
 * approved effective configuration; the controller exposes the guarded HTTP
 * routes.</p>
 *
 * <p>It must not fetch or copy imaging pixels, depend on partner PACS storage
 * internals, or expose clinical payloads outside the authorized API contract.</p>
 */
package com.aurevia.radiology;
