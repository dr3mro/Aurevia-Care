/**
 * Clinical note authoring, signature, amendment, and audit lifecycle.
 *
 * <p>This package owns note revision value types, validation, checksum and state
 * rules, repository contracts, and the tenant-guarded service/controller boundary.
 * It must not depend on document binary storage or PDF rendering internals, catalog
 * dictionary administration, or user-interface components.</p>
 */
package com.aurevia.clinical.notes;
