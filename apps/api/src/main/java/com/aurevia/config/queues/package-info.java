/**
 * Operational queue projections and operator work-item state.
 *
 * <p>This package owns immutable queue item values, action history records and
 * lifecycle state for operational work derived from source facts. It does not
 * own persistence, HTTP endpoints, authorization decisions or the source
 * workflows that produce queue facts.</p>
 */
package com.aurevia.config.queues;
