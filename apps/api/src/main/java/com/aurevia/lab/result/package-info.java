/**
 * Laboratory result domain kernel for draft, verification and correction.
 *
 * <p>This package owns append-only report revisions, observation values, unit
 * conversion and policy evaluation for result entry, verification, correction
 * and entered-in-error decisions. The service is a tenant-scoped domain kernel
 * that evaluates commands against approved effective configuration and returns
 * revisions and facts for a caller to persist atomically.</p>
 *
 * <p>It must not depend on HTTP, persistence or outbox wiring, and it must not
 * own accession state, release visibility or partner delivery.</p>
 */
package com.aurevia.lab.result;
