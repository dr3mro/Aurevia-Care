package com.aurevia.catalog.dictionary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;

import org.junit.jupiter.api.Test;

/**
 * Edge-case coverage for {@link DiagnosisCatalogService} (ADM-01, ARC-02).
 *
 * <p>These tests assert only behavior the in-memory service has today. Cases
 * requested by the task that have no service input (caller role, tenant
 * identifier, idempotency key, version precondition token, timezone-aware
 * date/time field, or concurrency contract) are mapped in the task notes to the
 * nearest real protection instead of being fabricated here. All fixtures are
 * synthetic.</p>
 */
class DiagnosisCatalogServiceEdgeCasesTest {

    private static final String KEY = "diagnosis_catalog";

    private DiagnosisCode code(String code, String text, String lang) {
        return new DiagnosisCode(code, new LocalizedText(text, lang), null, null);
    }

    private List<DiagnosisCode> codes() {
        return List.of(code("R51", "Headache", "en"), code("R42", "Dizziness", "en"));
    }

    /**
     * Covers key input boundaries (ADM-01): the maximum valid key length (32
     * characters, pattern {@code [a-z][a-z0-9_]{1,31}}) is accepted through
     * define, effective and search, while null, empty and overlong keys are
     * rejected by the same real guard.
     */
    @Test
    void maxLengthKeyAcceptedAndInvalidKeysRejected() {
        DiagnosisCatalogService service = new DiagnosisCatalogService();
        String maxLengthKey = "a2345678901234567890123456789012";
        assertEquals(32, maxLengthKey.length());

        int version = service.define(maxLengthKey, codes(), "author-1");
        service.approve(maxLengthKey, version, new Approval("reviewer-1", "2026-01-01T00:00:00Z", null));

        assertEquals(1, service.effective(maxLengthKey).version());
        assertEquals("R51", service.search(maxLengthKey, "R51").get(0).code());

        IllegalArgumentException nullKey = assertThrows(IllegalArgumentException.class,
                () -> service.define(null, codes(), "author-1"));
        assertEquals("invalid catalogue key", nullKey.getMessage());
        assertThrows(IllegalArgumentException.class, () -> service.define("", codes(), "author-1"));
        assertThrows(IllegalArgumentException.class,
                () -> service.define("a23456789012345678901234567890123", codes(), "author-1"));
        assertThrows(IllegalArgumentException.class, () -> service.effective(null));
        assertThrows(IllegalArgumentException.class, () -> service.search(null, "R51"));
    }

    /**
     * Covers Unicode preservation and search (UX-01/CLN-03 data shape): Arabic
     * text, an RTL mark and an emoji are stored as exact code points and remain
     * searchable without mutating the original value.
     */
    @Test
    void arabicRtlMarkAndEmojiPreservedAndSearchable() {
        DiagnosisCatalogService service = new DiagnosisCatalogService();
        String arabicWithRtlAndEmoji = "صداع\u200F🤕";
        DiagnosisCode entry = new DiagnosisCode("R51", new LocalizedText(arabicWithRtlAndEmoji, "ar"), null, null);

        service.define(KEY, List.of(entry), "author-1");
        service.approve(KEY, 1, new Approval("reviewer-1", "2026-01-01T00:00:00Z", null));

        DiagnosisCode stored = service.effective(KEY).entries().get(0);
        assertEquals(arabicWithRtlAndEmoji, stored.originalText().text());
        assertEquals("ar", stored.originalText().languageTag());

        List<DiagnosisCode> byArabic = service.search(KEY, "صداع");
        assertEquals(1, byArabic.size());
        assertEquals(arabicWithRtlAndEmoji, byArabic.get(0).originalText().text());

        List<DiagnosisCode> byEmoji = service.search(KEY, "🤕");
        assertEquals(1, byEmoji.size());
        assertEquals("R51", byEmoji.get(0).code());
    }

    /**
     * Nearest real behavior for a missing idempotency key: defining the same
     * catalogue twice allocates a new version each time (no dedupe). The
     * service has no idempotency-key input and no concurrency contract, so no
     * duplicate-submit or same-time assertion is fabricated.
     */
    @Test
    void repeatedDefineAllocatesNewVersionWithoutIdempotencyKey() {
        DiagnosisCatalogService service = new DiagnosisCatalogService();

        int first = service.define(KEY, codes(), "author-1");
        int second = service.define(KEY, codes(), "author-1");

        assertEquals(1, first);
        assertEquals(2, second);
        assertEquals(2, service.history(KEY).size());
        assertNull(service.effective(KEY));
    }

    /**
     * Nearest real behavior for midnight/DST/facility timezone cases: the
     * service has no date/time field and {@link Approval#approvedAt()} is an
     * opaque non-blank string, so midnight, DST-offset and facility-local
     * offset values are accepted and preserved as supplied.
     */
    @Test
    void approvalTimestampIsOpaqueAndPreservesMidnightDstAndFacilityOffset() {
        DiagnosisCatalogService service = new DiagnosisCatalogService();
        service.define(KEY, codes(), "author-1");
        CatalogVersion<DiagnosisCode> midnight = service.approve(KEY, 1,
                new Approval("reviewer-1", "2026-03-29T00:00:00Z", "midnight UTC"));

        service.define(KEY, codes(), "author-2");
        CatalogVersion<DiagnosisCode> dstOffset = service.approve(KEY, 2,
                new Approval("reviewer-2", "2026-03-29T03:30:00+03:00", "DST offset"));

        service.define(KEY, codes(), "author-3");
        CatalogVersion<DiagnosisCode> facilityLocal = service.approve(KEY, 3,
                new Approval("reviewer-3", "2026-11-01T01:30:00-04:00", "facility local offset"));

        assertEquals("2026-03-29T00:00:00Z", midnight.approval().approvedAt());
        assertEquals("2026-03-29T03:30:00+03:00", dstOffset.approval().approvedAt());
        assertEquals("2026-11-01T01:30:00-04:00", facilityLocal.approval().approvedAt());
        assertEquals(3, service.effective(KEY).version());
        assertEquals("2026-11-01T01:30:00-04:00", service.effective(KEY).approval().approvedAt());
    }
}
