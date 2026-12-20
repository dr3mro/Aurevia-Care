/**
 * Typed patient instructions: definition, send, replace, withdraw, and read.
 *
 * <p>This package owns the instruction domain contract, validation, action
 * matrix, service, HTTP adapter, and persistence boundary for versioned
 * instruction revisions and append-only facts. Authorization, tenant isolation,
 * active verified patient-unit connection checks, and version preconditions are
 * enforced in the service and store boundaries; sent content is immutable and
 * later changes are represented by linked revisions and facts. Notification
 * delivery uses a separate generic port that carries no clinical detail.</p>
 *
 * <p>This package must not expose SQL or transport concerns from domain types,
 * and it must not bypass tenant scoping, connection verification, or audit and
 * delivery outcome recording.</p>
 */
package com.aurevia.messaging.instructions;
