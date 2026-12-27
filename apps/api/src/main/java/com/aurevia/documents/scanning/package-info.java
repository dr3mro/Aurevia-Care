/**
 * Malware-scanning port and adapters for quarantined document uploads (MSG-03,
 * ARC-06, OPS-02).
 *
 * <p>This package owns the scanner contract, a ClamAV network adapter and the
 * background quarantine-scan job. It decides scan outcomes from bytes it reads,
 * never from a caller-supplied verdict, and it records a verdict only through a
 * scanner identity. A missing or timed-out scanner leaves the artifact in
 * quarantine so an unscanned payload never becomes reachable.</p>
 */
package com.aurevia.documents.scanning;
