package com.aurevia.documents.scanning;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Instant;

import org.junit.jupiter.api.Test;

/**
 * Verifies scan report validation.
 */
final class ScanReportTest {

    private static final Instant NOW = Instant.parse("2026-12-27T10:00:00Z");

    /**
     * Required fields are validated and detail is normalized.
     */
    @Test
    void validatesAndNormalizesFields() {
        ScanReport report = new ScanReport(" clamav ", " 1.4.3 ", "abc", true, NOW, "  ok  ");
        assertEquals("clamav", report.engine());
        assertEquals("1.4.3", report.engineVersion());
        assertEquals("abc", report.checksum());
        assertEquals("ok", report.detail());
        assertEquals("", new ScanReport("c", "v", "h", false, NOW, null).detail());
    }

    /**
     * Missing or blank required fields are rejected.
     */
    @Test
    void rejectsMissingOrBlankFields() {
        assertThrows(NullPointerException.class, () -> new ScanReport(null, "v", "h", true, NOW, ""));
        assertThrows(NullPointerException.class, () -> new ScanReport("e", null, "h", true, NOW, ""));
        assertThrows(NullPointerException.class, () -> new ScanReport("e", "v", null, true, NOW, ""));
        assertThrows(NullPointerException.class, () -> new ScanReport("e", "v", "h", true, null, ""));
        assertThrows(IllegalArgumentException.class, () -> new ScanReport(" ", "v", "h", true, NOW, ""));
        assertThrows(IllegalArgumentException.class, () -> new ScanReport("e", " ", "h", true, NOW, ""));
        assertThrows(IllegalArgumentException.class, () -> new ScanReport("e", "v", " ", true, NOW, ""));
    }
}
