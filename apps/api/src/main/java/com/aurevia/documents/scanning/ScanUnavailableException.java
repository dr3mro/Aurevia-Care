package com.aurevia.documents.scanning;

/**
 * Signals that the malware scanner could not produce a verdict (OPS-02).
 *
 * <p>A timeout, connection failure or missing scanner is not a clean scan. The
 * quarantine-scan job catches this exception and leaves the artifact in
 * quarantine so an unscanned payload never becomes reachable.</p>
 */
public final class ScanUnavailableException extends RuntimeException {

    /**
     * Creates an unavailable-scan failure.
     *
     * @param message bounded, non-sensitive reason
     * @param cause   underlying transport or timeout cause, possibly {@code null}
     */
    public ScanUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }

    /**
     * Creates an unavailable-scan failure without a cause.
     *
     * @param message bounded, non-sensitive reason
     */
    public ScanUnavailableException(String message) {
        super(message);
    }
}
