/**
 * Same-tenant duplicate review and chart consolidation domain.
 *
 * <p>This package owns duplicate review tickets, identity conflicts, blocking
 * dependency checks and append-only consolidation/correction events. It must
 * not depend on web framework types outside the thin controller adapter and
 * must not merge charts across organizations; every read and mutation is bound
 * to the active tenant and audited.</p>
 */
package com.aurevia.patient.consolidation;
