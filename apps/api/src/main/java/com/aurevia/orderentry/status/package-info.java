/**
 * Order status ledger and read projections for placed orders.
 *
 * <p>This package owns the status value types, append-only status events and the
 * ledger that derives the current order status view, including linked result
 * references. Status transitions are recorded as facts so callers can explain how
 * an order reached its current state.</p>
 *
 * <p>It must not own order placement, catalog configuration or delivery-channel
 * transport.</p>
 */
package com.aurevia.orderentry.status;
