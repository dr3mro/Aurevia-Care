/**
 * Patient-facing released report access and release-history persistence.
 *
 * <p>This package owns the immutable report revision model, release decision
 * facts, authorization service, thin HTTP adapter, and persistence boundary for
 * report release state. Every protected read re-derives the active tenant and
 * verified chart link, serves only current effective released revisions, and
 * records access outcomes as audit facts. Withdrawn, held, superseded, and
 * future-effective revisions are never served as current patient access.</p>
 *
 * <p>This package must not expose SQL in the domain service or controller, and
 * it must not bypass tenant scoping, verified-link checks, release-state rules,
 * or audit recording.</p>
 */
package com.aurevia.messaging.reports;
