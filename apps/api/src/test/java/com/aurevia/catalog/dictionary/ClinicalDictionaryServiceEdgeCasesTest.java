package com.aurevia.catalog.dictionary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

/**
 * Edge-case coverage for {@link ClinicalDictionaryService} (ADM-01, ARC-02).
 *
 * <p>These tests pin current validation and pass-through behavior only. Cases
 * with no real service input (role/tenant identity, idempotency key, stale
 * version precondition, timezone parsing) are documented as not applicable in
 * the task notes rather than fabricated as passing tests.</p>
 */
class ClinicalDictionaryServiceEdgeCasesTest {

    private static final String KEY = "intake_dictionary";

    private DictionaryField field(String code) {
        return new DictionaryField(code, new LocalizedText("Label " + code, "en"),
                Requiredness.REQUIRED, List.of());
    }

    private List<DictionaryField> fields() {
        return List.of(field("chief_concern"), field("history"));
    }

    /**
     * Empty string key is rejected by the same key validation as null/malformed keys.
     *
     * <p>Covers the empty-string branch of the real blank/pattern guard.</p>
     */
    @Test
    void defineRejectsEmptyKey() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> svc.define("", fields(), "author"));

        assertEquals("invalid catalogue key", error.getMessage());
    }

    /**
     * Maximum-length key (32 characters, the upper bound of the key pattern) is accepted.
     *
     * <p>This covers the upper boundary missing from existing tests, which only assert
     * invalid keys.</p>
     */
    @Test
    void defineAcceptsMaxLengthKey() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        String maxLengthKey = "a2345678901234567890123456789012";
        assertEquals(32, maxLengthKey.length());

        int version = svc.define(maxLengthKey, fields(), "author");

        assertEquals(1, version);
        assertEquals(1, svc.history(maxLengthKey).size());
        assertEquals(1, svc.history(maxLengthKey).get(0).version());
        assertNull(svc.effective(maxLengthKey), "a draft version must not be effective");
    }

    /**
     * A null entry inside the entries list is rejected before a version is allocated.
     *
     * <p>Existing tests cover null/empty lists and duplicate codes, but not a null element.</p>
     */
    @Test
    void defineRejectsNullEntry() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        List<DictionaryField> entriesWithNull = Arrays.asList(field("chief_concern"), null);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> svc.define(KEY, entriesWithNull, "author"));

        assertEquals("entry must not be null", error.getMessage());
    }

    /**
     * Empty string author is rejected by the same blank guard as null/whitespace.
     *
     * <p>Pins the explicit empty-string case named by the task.</p>
     */
    @Test
    void defineRejectsEmptyAuthor() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> svc.define(KEY, fields(), ""));

        assertEquals("author is required", error.getMessage());
    }

    /**
     * Arabic text, a right-to-left mark and emoji are preserved verbatim in text fields.
     *
     * <p>{@link ClinicalDictionaryService} and its value objects do not normalize or
     * transliterate text; they only reject blank values. This asserts current
     * pass-through/preservation behavior for label text, language tag and author.</p>
     */
    @Test
    void definePreservesUnicodeArabicRtlAndEmoji() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        String arabicRtlEmoji = "الشكوى الرئيسية \u200F🤕";
        String author = "مؤلف-1 🩺";
        DictionaryField unicodeField = new DictionaryField("chief_concern",
                new LocalizedText(arabicRtlEmoji, "ar"), Requiredness.REQUIRED, List.of());

        svc.define(KEY, List.of(unicodeField), author);
        CatalogVersion<DictionaryField> approved = svc.approve(KEY, 1,
                new Approval("مراجع-2 ✅", "2026-11-20T00:00:00Z", "ملاحظة \u200F"));

        DictionaryField stored = svc.history(KEY).get(0).entries().get(0);
        assertEquals(arabicRtlEmoji, stored.label().text());
        assertEquals("ar", stored.label().languageTag());
        assertEquals(author, svc.history(KEY).get(0).author());
        assertEquals("مراجع-2 ✅", approved.approval().approver());
        assertEquals("ملاحظة \u200F", approved.approval().note());
    }

    /**
     * Empty string approver is rejected by the approval validation.
     */
    @Test
    void approveRejectsEmptyApprover() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        svc.define(KEY, fields(), "author");

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> svc.approve(KEY, 1, new Approval("", "2026-11-20T00:00:00Z", null)));

        assertEquals("approver is required", error.getMessage());
    }

    /**
     * Empty string approvedAt is rejected by the approval validation.
     */
    @Test
    void approveRejectsEmptyApprovedAt() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        svc.define(KEY, fields(), "author");

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> svc.approve(KEY, 1, new Approval("reviewer", "", null)));

        assertEquals("approvedAt is required", error.getMessage());
    }

    /**
     * DST-offset and midnight approvedAt values are preserved verbatim.
     *
     * <p>{@code approvedAt} is an opaque string in {@link Approval}; the service performs no
     * timezone parsing or normalization. This maps the templated midnight/DST/facility-time-zone
     * case to the real input present on this service.</p>
     */
    @Test
    void approvePreservesDstOffsetAndMidnightApprovedAtVerbatim() {
        ClinicalDictionaryService svc = new ClinicalDictionaryService();
        svc.define(KEY, fields(), "author-1");
        svc.define(KEY, fields(), "author-2");

        String dstOffset = "2026-03-29T01:30:00+02:00";
        String midnightUtc = "2026-11-20T00:00:00Z";

        CatalogVersion<DictionaryField> dstApproved = svc.approve(KEY, 1,
                new Approval("reviewer-1", dstOffset, "DST spring forward"));
        CatalogVersion<DictionaryField> midnightApproved = svc.approve(KEY, 2,
                new Approval("reviewer-2", midnightUtc, null));

        assertEquals(dstOffset, dstApproved.approval().approvedAt());
        assertEquals(midnightUtc, midnightApproved.approval().approvedAt());
        assertEquals(dstOffset, svc.history(KEY).get(0).approval().approvedAt());
        assertEquals(midnightUtc, svc.history(KEY).get(1).approval().approvedAt());
    }
}
