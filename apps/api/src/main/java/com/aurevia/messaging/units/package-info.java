/**
 * Care-unit directory and verified patient-unit connections.
 *
 * <p>This package owns the directory/connection domain contract, validation,
 * action matrix, service, HTTP adapter, and persistence boundary. The service
 * derives tenant and subject from request context, re-checks active membership
 * and roles, and resolves connections only through verified chart links and
 * eligible relationships in the active organization. A directory listing is not
 * an authorization grant; protected messaging actions require an active
 * connection to the resolved unit.</p>
 *
 * <p>This package must not expose SQL or HTTP concerns from domain types, and
 * it must not infer connections from demographics or bypass tenant scoping,
 * verified-link checks, or connection-state checks.</p>
 */
package com.aurevia.messaging.units;
