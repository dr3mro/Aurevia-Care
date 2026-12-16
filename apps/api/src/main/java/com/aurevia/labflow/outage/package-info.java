/**
 * Downtime manual laboratory result capture and unmatched-result review.
 *
 * <p>This package owns the HTTP controller, service and model for recording a
 * manual result during a partner or system outage, attaching it to the affected
 * order reference and listing unmatched manual results for later review. Each
 * action records an append-only outage fact for audit and reconciliation.</p>
 *
 * <p>It must not replace the normal electronic result-entry path or own accession,
 * release or partner-delivery state.</p>
 */
package com.aurevia.labflow.outage;
