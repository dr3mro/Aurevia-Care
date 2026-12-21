/**
 * Durable event delivery, consumption, replay and dead-letter handling.
 *
 * <p>This package owns the delivery contract values, input validation, action
 * matrix, domain service, persistence boundary and HTTP adapter for outbox
 * publication, partner event consumption, retries, dead-letter review, replay
 * and audit. It does not own clinical payload storage, partner transport
 * clients, or the business workflows that emit domain events.</p>
 */
package com.aurevia.events;
