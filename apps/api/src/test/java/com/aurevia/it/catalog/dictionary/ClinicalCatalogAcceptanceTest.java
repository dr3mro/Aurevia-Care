package com.aurevia.it.catalog.dictionary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.aurevia.catalog.dictionary.Approval;
import com.aurevia.catalog.dictionary.CatalogVersion;
import com.aurevia.catalog.dictionary.ClinicalCatalogController;
import com.aurevia.catalog.dictionary.DiagnosisCode;
import com.aurevia.catalog.dictionary.DictionaryField;
import com.aurevia.catalog.dictionary.Direction;
import com.aurevia.catalog.dictionary.LocalizedExport;
import com.aurevia.catalog.dictionary.LocalizedName;
import com.aurevia.catalog.dictionary.LocalizedText;
import com.aurevia.catalog.dictionary.MixedScriptRun;
import com.aurevia.catalog.dictionary.MixedScriptSupport;
import com.aurevia.catalog.dictionary.Requiredness;
import com.aurevia.catalog.dictionary.RunDirection;
import com.aurevia.catalog.dictionary.UiLocale;

/**
 * Acceptance-level backend evidence for CLN-03, CLN-04, PRD-05 and UX-01.
 *
 * <p>All fixtures are synthetic. This class covers the domain value-object and
 * contract rules that do not require Spring wiring: market mapping preservation,
 * locale/direction, mixed-script isolation, measurement/time formatting and
 * catalog-version invariants. The service-backed governance, null-entry rejection
 * and no-allocation-on-reject acceptance cases are proven through
 * {@link com.aurevia.catalog.dictionary.ClinicalCatalogController} with Spring
 * wiring, RLS and a real PostgreSQL store in
 * {@link ClinicalCatalogHttpIntegrationTest}.</p>
 */
class ClinicalCatalogAcceptanceTest {

    private final MixedScriptSupport mixedScript = new MixedScriptSupport();

    // --- CLN-03 / CLN-04: market mapping preserves original code and text ---

    @Test
    void marketMappingAddsAnEntryWithoutRewritingTheOriginalCodeOrText() {
        DiagnosisCode original = new DiagnosisCode("R51", new LocalizedText("الصداع", "ar"), null, null);
        DiagnosisCode mapped = original.withMapping("G43.9", new LocalizedText("Migraine", "en"));

        assertNotEquals(original, mapped);
        assertEquals("R51", mapped.code());
        assertEquals("الصداع", mapped.originalText().text());
        assertEquals("ar", mapped.originalText().languageTag());
        assertEquals("G43.9", mapped.mappedCode());
        assertEquals("en", mapped.mappedText().languageTag());
        assertTrue(mapped.isMapped());
        assertFalse(original.isMapped());
    }

    @Test
    void defineDictionaryRequestRejectsNullListAndDefensivelyCopies() {
        IllegalArgumentException nullList = assertThrows(IllegalArgumentException.class,
                () -> new ClinicalCatalogController.DefineDictionaryRequest(null));
        assertEquals("fields are required", nullList.getMessage());

        List<DictionaryField> entries = new java.util.ArrayList<>();
        entries.add(new DictionaryField("chief_concern", new LocalizedText("Chief concern", "en"),
                Requiredness.REQUIRED, List.of()));
        ClinicalCatalogController.DefineDictionaryRequest request =
                new ClinicalCatalogController.DefineDictionaryRequest(entries);
        entries.clear();
        assertEquals(1, request.fields().size());
        assertEquals("chief_concern", request.fields().get(0).code());
        assertThrows(UnsupportedOperationException.class, () -> request.fields().clear());

        List<DictionaryField> nullEntry = new java.util.ArrayList<>();
        nullEntry.add(null);
        ClinicalCatalogController.DefineDictionaryRequest nullRequest =
                new ClinicalCatalogController.DefineDictionaryRequest(nullEntry);
        nullEntry.set(0, new DictionaryField("mutated", new LocalizedText("mutated", "en"),
                Requiredness.OPTIONAL, List.of()));
        assertEquals(1, nullRequest.fields().size());
        assertNull(nullRequest.fields().get(0));
        assertThrows(UnsupportedOperationException.class, () -> nullRequest.fields().clear());
    }

    @Test
    void defineDiagnosisRequestRejectsNullListAndDefensivelyCopies() {
        IllegalArgumentException nullList = assertThrows(IllegalArgumentException.class,
                () -> new ClinicalCatalogController.DefineDiagnosisRequest(null));
        assertEquals("codes are required", nullList.getMessage());

        List<DiagnosisCode> entries = new java.util.ArrayList<>();
        entries.add(new DiagnosisCode("R51", new LocalizedText("Headache", "en"), null, null));
        ClinicalCatalogController.DefineDiagnosisRequest request =
                new ClinicalCatalogController.DefineDiagnosisRequest(entries);
        entries.clear();
        assertEquals(1, request.codes().size());
        assertEquals("R51", request.codes().get(0).code());
        assertThrows(UnsupportedOperationException.class, () -> request.codes().clear());

        List<DiagnosisCode> nullEntry = new java.util.ArrayList<>();
        nullEntry.add(null);
        ClinicalCatalogController.DefineDiagnosisRequest nullRequest =
                new ClinicalCatalogController.DefineDiagnosisRequest(nullEntry);
        nullEntry.set(0, new DiagnosisCode("X99", new LocalizedText("mutated", "en"), null, null));
        assertEquals(1, nullRequest.codes().size());
        assertNull(nullRequest.codes().get(0));
        assertThrows(UnsupportedOperationException.class, () -> nullRequest.codes().clear());
    }

    // --- PRD-05 / UX-01: RTL direction, mixed-script text, measurement and time ---

    @Test
    void rtlDirectionAndLocalNameDisplayAreDerivedFromTheInterfaceLocale() {
        assertEquals(Direction.LTR, mixedScript.directionFor(UiLocale.EN));
        assertEquals(Direction.RTL, mixedScript.directionFor(UiLocale.AR));
        assertEquals("rtl", UiLocale.AR.direction().attribute());

        LocalizedName name = new LocalizedName("John Smith", "جون سميث");
        assertEquals("جون سميث", mixedScript.displayLocalName(name, UiLocale.AR, false));
        assertEquals("John Smith", mixedScript.displayLocalName(name, UiLocale.EN, false));
        assertTrue(name.displayBoth(UiLocale.AR).startsWith("جون سميث"));
        assertTrue(name.displayBoth(UiLocale.EN).startsWith("John Smith"));
    }

    @Test
    void mixedScriptRunIsIsolationMetadataAndKeepsStoredCodePointsExactly() {
        String stored = "قيمة (5 mg) / 37.5 °C - صداع";
        LocalizedText text = new LocalizedText(stored, "ar-EG");

        MixedScriptRun freeText = mixedScript.annotateRun(text, false);
        assertEquals(stored, freeText.text());
        assertEquals("ar-EG", freeText.languageTag());
        assertEquals(RunDirection.AUTO, freeText.direction());
        assertEquals("auto", freeText.direction().attribute());
        assertEquals(stored.length(), freeText.text().length());
        for (int i = 0; i < freeText.text().length(); i++) {
            char c = freeText.text().charAt(i);
            assertFalse((c >= '\u202A' && c <= '\u202E') || (c >= '\u2066' && c <= '\u2069'),
                    "isolation metadata must never alter the stored value");
        }

        assertEquals(RunDirection.LTR, mixedScript.annotateRun(text, true).direction());
        assertEquals("ltr", RunDirection.LTR.attribute());
    }

    @Test
    void measurementAndExportPreserveSourceUnitsAndLanguageWithoutConversion() {
        assertEquals("<\u00A00.5\u00A0mg/L",
                mixedScript.formatMeasurement("0.5", "mg/L", "<"));
        assertEquals("5\u00A0mg", mixedScript.formatMeasurement("5", "mg", " "));

        LocalizedExport export = mixedScript.export(new LocalizedText("قيمة", "ar-EG"), "mg/L");
        assertEquals("ar-EG", export.languageTag());
        assertEquals("قيمة", export.text());
        assertEquals("mg/L", export.unit());
    }

    @Test
    void utcInstantsKeepTheirIdentityAcrossDstAndCivilDatesNeverShift() {
        ZonedDateTime spring = mixedScript.instantWithZone("2026-03-08T07:00:00Z", "America/New_York");
        assertEquals(Instant.parse("2026-03-08T07:00:00Z"), spring.toInstant());
        assertEquals(ZoneId.of("America/New_York"), spring.getZone());
        assertEquals(3, spring.getHour());

        ZonedDateTime fall = mixedScript.instantWithZone("2026-11-01T06:00:00Z", "America/New_York");
        assertEquals(Instant.parse("2026-11-01T06:00:00Z"), fall.toInstant());
        assertTrue(fall.getHour() == 1 || fall.getHour() == 2);

        assertEquals(LocalDate.of(2026, 1, 1), mixedScript.civilDate("2026-01-01"));
    }

    @Test
    void versionRejectsNullEntriesWithoutLeakingANullPointerException() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> new CatalogVersion<DictionaryField>(1, null, "author-1", null));
        assertEquals("entries are required", error.getMessage());
    }

    @Test
    void approvingAVersionRequiresANamedApprovalAndFailsClosed() {
        CatalogVersion<DictionaryField> draft = new CatalogVersion<>(1,
                List.of(new DictionaryField("chief_concern",
                        new LocalizedText("Chief concern", "en"),
                        Requiredness.REQUIRED, List.of())),
                "author-1", null);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> draft.approve(null));
        assertEquals("approval is required", error.getMessage());
        assertFalse(draft.isApproved());
    }

    @Test
    void malformedTimeAndZoneInputsAreRejectedWithDomainErrors() {
        IllegalArgumentException instantError = assertThrows(IllegalArgumentException.class,
                () -> mixedScript.instantWithZone("not-an-instant", "UTC"));
        assertTrue(instantError.getMessage().contains("UTC instant"));

        IllegalArgumentException zoneError = assertThrows(IllegalArgumentException.class,
                () -> mixedScript.instantWithZone("2026-01-01T00:00:00Z", "Not/AZone"));
        assertTrue(zoneError.getMessage().contains("IANA zone"));

        IllegalArgumentException dateError = assertThrows(IllegalArgumentException.class,
                () -> mixedScript.civilDate("2026-13-45"));
        assertTrue(dateError.getMessage().contains("civil date"));
    }
}
