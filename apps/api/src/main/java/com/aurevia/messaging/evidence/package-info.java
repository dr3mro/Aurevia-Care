/**
 * Gate-evidence evaluation and tamper-evident evidence ledger.
 *
 * <p>This package owns deterministic evaluation of synthetic operational
 * readiness evidence, immutable evidence records, and the append-only hash
 * chain that proves the report was not altered after evaluation.
 *
 * <p>It must not depend on messaging workflow, persistence adapters outside its
 * own boundary, or clinical content models; it consumes only synthetic fixture
 * inputs and produces evidence values.
 */
package com.aurevia.messaging.evidence;
