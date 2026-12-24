/**
 * Order delivery coordination, routing and partner-channel outcomes.
 *
 * <p>This package owns delivery route selection, manual delivery recording,
 * partner-channel requests and append-only delivery events that describe how a
 * placed order was sent or deferred. Delivery decisions are evaluated against
 * approved channel configuration and recorded without exposing clinical payloads
 * in diagnostics.</p>
 *
 * <p>It must not own order drafting or placement, catalog definition or patient
 * chart access.</p>
 */
package com.aurevia.orderentry.delivery;
