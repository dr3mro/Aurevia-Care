/**
 * Specimen rejection and recollection commands for laboratory accessions.
 *
 * <p>This package owns the HTTP controller, service, request and outcome types
 * for rejecting a specimen and recording a recollection. It delegates state
 * changes to the accession service and applies the rejection notification policy
 * without exposing clinical content in transport-facing facts.</p>
 *
 * <p>It must not own result entry, report release or order placement.</p>
 */
package com.aurevia.labflow.rejection;
