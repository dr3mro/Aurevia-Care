/**
 * Read-model projection of an order journey timeline.
 *
 * <p>This package owns the canonical journey vocabulary and the pure projector
 * that turns normalized workflow facts into an ordered, tenant-scoped,
 * viewer-filtered timeline. It does not own source workflow ledgers,
 * persistence, authorization decisions, or HTTP transport.</p>
 */
package com.aurevia.journey;
