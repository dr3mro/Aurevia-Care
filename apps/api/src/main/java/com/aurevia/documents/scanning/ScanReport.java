package com.aurevia.documents.scanning;

import java.time.Instant;
import java.util.Objects;

/**
 * Immutable result of scanning one quarantined payload (MSG-03, ARC-06).
 *
 * <p>The report binds the scanner identity data that is recorded with the
 * verdict: engine name, engine version, the checksum of the bytes that were
 * actually scanned and the time the scan completed. The job records only a
 * report whose checksum still matches the quarantined artifact; a replaced file
 * therefore never receives a verdict for different bytes.</p>
 *
 * @param engine        stable scanner engine name
 * @param engineVersion scanner engine/signature version reported by the engine
 * @param checksum      SHA-256 checksum of the scanned bytes
 * @param clean         {@code true} when the engine found no threat
 * @param scannedAt     time the scan completed
 * @param detail        bounded, non-sensitive engine detail
 */
public record ScanReport(String engine, String engineVersion, String checksum, boolean clean,
                         Instant scannedAt, String detail) {

    /**
     * Validates the report so a recorded verdict always carries its provenance.
     *
     * @throws NullPointerException when a required field is missing
     * @throws IllegalArgumentException when a required field is blank
     */
    public ScanReport {
        engine = requireText(engine, "engine");
        engineVersion = requireText(engineVersion, "engineVersion");
        checksum = requireText(checksum, "checksum");
        scannedAt = Objects.requireNonNull(scannedAt, "scannedAt");
        detail = detail == null ? "" : detail.trim();
    }

    private static String requireText(String value, String field) {
        String normalized = Objects.requireNonNull(value, field).trim();
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException(field + " must not be blank");
        }
        return normalized;
    }
}
