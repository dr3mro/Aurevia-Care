/**
 * Drafting, placing and reading clinical orders.
 *
 * <p>This package owns the HTTP controller, service, request and projection types
 * for saving an order draft, editing it with a version precondition, placing it
 * and reading the placed order. Placement validates selections against the
 * orderable catalog and records the resulting order state through the
 * order-entry services.</p>
 *
 * <p>It must not own catalog definitions, downstream delivery transport or
 * result interpretation.</p>
 */
package com.aurevia.orderentry.place;
