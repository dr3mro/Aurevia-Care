/**
 * HTTP entry point for laboratory result entry, verification and correction.
 *
 * <p>This package owns the controller, request and view types that translate
 * HTTP commands into laboratory result domain commands. The service composes the
 * result domain kernel with tenant-guarded persistence and audit so each command
 * is evaluated against the active tenant and effective configuration.</p>
 *
 * <p>It must not own accession lifecycle, release visibility or partner delivery,
 * and it must not embed clinical payloads in logs or diagnostics.</p>
 */
package com.aurevia.labflow.results;
