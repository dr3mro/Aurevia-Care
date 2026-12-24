/**
 * Orderable catalog value types for clinical order entry.
 *
 * <p>This package owns the immutable catalog and item descriptors that define
 * which orders can be placed, their kind and their availability status. Catalog
 * values are used by placement and delivery to validate selections against
 * approved configuration.</p>
 *
 * <p>It must not place orders, route delivery or persist tenant-owned order
 * state.</p>
 */
package com.aurevia.orderentry.catalog;
