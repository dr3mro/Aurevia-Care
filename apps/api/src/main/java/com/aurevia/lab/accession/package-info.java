/**
 * Tenant-owned laboratory specimen accession lifecycle and its projections.
 *
 * <p>This package owns accession creation, collection, receipt, rejection and
 * recollection commands, the append-only accession event trail, the current
 * accession projection and the role policy for each action. The controller
 * exposes the HTTP routes and delegates to the service, which loads and persists
 * accessions through the repository inside the tenant-guarded transaction.</p>
 *
 * <p>It must not own order placement, result entry, report release or clinical
 * interpretation decisions; those belong to the order-entry, lab-result and
 * lab-flow packages.</p>
 */
package com.aurevia.lab.accession;
