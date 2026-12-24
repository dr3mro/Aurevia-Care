package com.aurevia.tenant.importing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.aurevia.tenant.importing.DryRunReport.Counts;

/**
 * OPS-08 edge cases for {@link OnboardingImportService}: null/empty/long inputs, Unicode values,
 * version-envelope edges and deterministic replay. Cases with no matching service input (role,
 * tenant lookup, optimistic-lock precondition, idempotency key, timezone parsing) are documented as
 * not applicable in the task notes rather than asserted as fake behavior.
 */
class OnboardingImportServiceEdgeCasesTest {

    private static final String SHA_A = "a".repeat(64);
    private static final String SHA_B = "b".repeat(64);
    private static final String SHA_C = "c".repeat(64);
    private static final HistoricalSignature SIGNATURE =
            new HistoricalSignature("legacy-issuer", "2019-03-04T05:06:07Z", SHA_A);

    private final OnboardingImportService service = new OnboardingImportService();

    @Test
    void dryRunNullManifestThrowsNullPointerException() {
        assertThrows(NullPointerException.class, () -> service.dryRun(null));
    }

    @Test
    void toImportedRecordsNullManifestThrowsNullPointerException() {
        assertThrows(NullPointerException.class, () -> service.toImportedRecords(null));
    }

    @Test
    void nullEnvelopeStringsAndSyntheticOnlyAreReportedAsErrors() {
        ImportManifest bad = new ImportManifest(null, null, 1, null, null,
                List.of(record("r1", fields("MRN-1"))), mapping(), provenance(),
                List.of(new ImportBatch(1, List.of("r1"), 1, SHA_C)));

        List<String> errors = service.dryRun(bad).errors();

        assertTrue(errors.contains("manifest.schema_version"));
        assertTrue(errors.contains("manifest.requirement"));
        assertTrue(errors.contains("manifest.source"));
        assertTrue(errors.contains("manifest.synthetic_only"));
    }

    @Test
    void emptyEnvelopeStringsAreReportedAsErrors() {
        ImportManifest bad = new ImportManifest("", "", 1, "", true,
                List.of(record("r1", fields("MRN-1"))), mapping(), provenance(),
                List.of(new ImportBatch(1, List.of("r1"), 1, SHA_C)));

        List<String> errors = service.dryRun(bad).errors();

        assertTrue(errors.contains("manifest.schema_version"));
        assertTrue(errors.contains("manifest.requirement"));
        assertTrue(errors.contains("manifest.source"));
    }

    @Test
    void nullSourceIdIsReportedAsInvalid() {
        DryRunReport report = service.dryRun(manifest(List.of(record(null, fields("MRN-1")))));

        assertTrue(report.errors().contains("<invalid>: invalid source_id"));
    }

    @Test
    void emptySourceIdIsReportedAsInvalid() {
        DryRunReport report = service.dryRun(manifest(List.of(record("", fields("MRN-1")))));

        assertTrue(report.errors().contains("<invalid>: invalid source_id"));
    }

    @Test
    void veryLongOpaqueValuesAreAcceptedAndPreserved() {
        String longValue = "A".repeat(10_000);
        String longMrn = "MRN-" + "9".repeat(4_096);
        String longSourceId = "src-" + "x".repeat(512);
        Map<String, String> longFields = new LinkedHashMap<>();
        longFields.put("mrn_no", longMrn);
        longFields.put("issuer", longValue);
        longFields.put("first", longValue);
        longFields.put("last", longValue);
        longFields.put("dob", "1815-12-10");
        // Only opaque/non-blank fields are stretched; equality-constrained envelope/mapping values
        // (schemaVersion, requirement, manifestVersion, mapping/provenance booleans/strategy) are not.
        ImportProvenance longProvenance = new ImportProvenance(longValue, longValue, true, false);
        ImportRecord longRecord = new ImportRecord(longSourceId, longFields,
                List.of(presentAttachment()),
                new HistoricalSignature(longValue, "2019-03-04T05:06:07Z", SHA_A));
        ImportManifest input = new ImportManifest("1.0", "OPS-08", 1, longValue, true,
                List.of(longRecord), mapping(), longProvenance,
                List.of(new ImportBatch(1, List.of(longSourceId), 1, SHA_C)));

        DryRunReport report = service.dryRun(input);

        Counts counts = report.counts();
        assertEquals(0, counts.errors());
        assertEquals(0, counts.unsupportedFields());
        assertEquals(0, counts.duplicateRisk());
        assertEquals(0, counts.missingAttachments());
        assertTrue(report.errors().isEmpty());

        ImportedRecord projected = service.toImportedRecords(input).get(0);
        assertEquals(longSourceId, projected.sourceId());
        assertEquals(longValue, projected.sourceSystem());
        assertEquals(longValue, projected.sourceVersion());
        assertEquals(longValue, projected.historicalSignature().issuer());
    }

    @Test
    void unicodeArabicRtlMarkAndEmojiArePreservedAndDeterministic() {
        String arabicName = "مريض تجريبي";
        String rtlMarked = "Ada\u200Fلوفليس";
        String emojiNote = "note-🧪-🙂";
        String arabicSource = "مصدر-قديم";
        Map<String, String> values = new LinkedHashMap<>();
        values.put("mrn_no", "MRN-عربي-١");
        values.put("issuer", "جهة-" + emojiNote);
        values.put("first", arabicName);
        values.put("last", rtlMarked);
        values.put("dob", "1815-12-10");
        values.put("note", emojiNote);
        FieldMapping withIgnored = new FieldMapping(true, "canonical_sha256", targetMap(),
                List.of("mrn", "mrnIssuer"), List.of("note"));
        ImportProvenance unicodeProvenance = new ImportProvenance(arabicSource, "v١", true, false);
        HistoricalSignature unicodeSignature =
                new HistoricalSignature("موقع-قديم", "2019-03-04T05:06:07Z", SHA_A);
        ImportRecord unicodeRecord = new ImportRecord("سجل-1", values,
                List.of(presentAttachment()), unicodeSignature);
        ImportManifest input = new ImportManifest("1.0", "OPS-08", 1, "legacy-clinic", true,
                List.of(unicodeRecord), withIgnored, unicodeProvenance,
                List.of(new ImportBatch(1, List.of("سجل-1"), 1, SHA_C)));

        DryRunReport first = service.dryRun(input);
        DryRunReport second = service.dryRun(input);

        assertEquals(first, second);
        assertEquals(0, first.counts().errors());
        assertTrue(first.errors().isEmpty());
        assertTrue(first.unsupportedFields().isEmpty());

        ImportedRecord projected = service.toImportedRecords(input).get(0);
        assertEquals("سجل-1", projected.sourceId());
        assertEquals(arabicSource, projected.sourceSystem());
        assertEquals("v١", projected.sourceVersion());
        assertEquals("موقع-قديم", projected.historicalSignature().issuer());
        assertFalse(projected.newAttestation());
        assertTrue(projected.imported());
    }

    @Test
    void signedAtMidnightDstAndFacilityOffsetStringsAreAcceptedAsOpaque() {
        List<String> signedAtValues = List.of(
                "2024-01-01T00:00:00Z",
                "2024-03-10T02:30:00-05:00",
                "2024-11-03T01:30:00-04:00",
                "2026-03-29T01:30:00+03:00");

        for (int index = 0; index < signedAtValues.size(); index++) {
            String signedAt = signedAtValues.get(index);
            HistoricalSignature signature = new HistoricalSignature("legacy-issuer", signedAt, SHA_A);
            String sourceId = "r" + index;
            ImportRecord record = new ImportRecord(sourceId, fields("MRN-" + index),
                    List.of(presentAttachment()), signature);
            ImportManifest input = new ImportManifest("1.0", "OPS-08", 1, "legacy-clinic", true,
                    List.of(record), mapping(), provenance(),
                    List.of(new ImportBatch(1, List.of(sourceId), 1, SHA_C)));

            DryRunReport report = service.dryRun(input);
            ImportedRecord projected = service.toImportedRecords(input).get(0);

            assertTrue(report.errors().isEmpty(), () -> "unexpected errors for signedAt " + signedAt);
            assertEquals(signedAt, projected.historicalSignature().signedAt());
            assertEquals(SHA_A, projected.historicalSignature().checksum());
        }
    }

    @Test
    void manifestVersionNegativeIsErrorAndMaxIntegerIsAccepted() {
        ImportManifest negative = new ImportManifest("1.0", "OPS-08", -1, "legacy-clinic", true,
                List.of(record("r1", fields("MRN-1"))), mapping(), provenance(),
                List.of(new ImportBatch(1, List.of("r1"), 1, SHA_C)));
        ImportManifest maxValue = new ImportManifest("1.0", "OPS-08", Integer.MAX_VALUE,
                "legacy-clinic", true, List.of(record("r1", fields("MRN-1"))), mapping(), provenance(),
                List.of(new ImportBatch(1, List.of("r1"), 1, SHA_C)));

        assertTrue(service.dryRun(negative).errors().contains("manifest.manifest_version"));
        assertFalse(service.dryRun(maxValue).errors().contains("manifest.manifest_version"));
        assertEquals(0, service.dryRun(maxValue).counts().errors());
    }

    @Test
    void sameManifestEvaluatedTwiceProducesSameDryRunAndProjection() {
        ImportManifest input = manifest(List.of(record("r1", fields("MRN-1"))));

        DryRunReport firstReport = service.dryRun(input);
        DryRunReport secondReport = service.dryRun(input);
        List<ImportedRecord> firstProjection = service.toImportedRecords(input);
        List<ImportedRecord> secondProjection = service.toImportedRecords(input);

        assertEquals(firstReport, secondReport);
        assertEquals(firstProjection, secondProjection);
        assertEquals(0, firstReport.counts().errors());
    }

    @Test
    void blankSignedAtIsRejectedButNonBlankOffsetIsAccepted() {
        HistoricalSignature blankSignedAt = new HistoricalSignature("legacy-issuer", "   ", SHA_A);
        ImportRecord bad = new ImportRecord("r1", fields("MRN-1"), List.of(presentAttachment()),
                blankSignedAt);
        HistoricalSignature offsetSignedAt =
                new HistoricalSignature("legacy-issuer", "2024-11-03T01:30:00-04:00", SHA_A);
        ImportRecord good = new ImportRecord("r2", fields("MRN-2"), List.of(presentAttachment()),
                offsetSignedAt);

        DryRunReport report = service.dryRun(manifest(List.of(bad, good)));

        assertTrue(report.errors().contains("r1: invalid historical signature"));
        assertFalse(report.errors().contains("r2: invalid historical signature"));
    }

    @Test
    void emptyRequiredFieldValueIsReportedAsMissing() {
        Map<String, String> values = new LinkedHashMap<>(fields("MRN-1"));
        values.put("first", "");

        DryRunReport report = service.dryRun(manifest(List.of(record("r1", values))));

        assertTrue(report.errors().contains("r1: missing required field givenName"));
    }

    private static ImportAttachment presentAttachment() {
        return new ImportAttachment("doc-1", SHA_B, "pdf", true);
    }

    private static ImportRecord record(String sourceId, Map<String, String> fields) {
        return new ImportRecord(sourceId, fields, List.of(presentAttachment()), SIGNATURE);
    }

    private static Map<String, String> fields(String mrn) {
        Map<String, String> values = new LinkedHashMap<>();
        values.put("mrn_no", mrn);
        values.put("issuer", "clinic-a");
        values.put("first", "Ada");
        values.put("last", "Lovelace");
        values.put("dob", "1815-12-10");
        return values;
    }

    private static Map<String, String> targetMap() {
        Map<String, String> targets = new LinkedHashMap<>();
        targets.put("mrn_no", "mrn");
        targets.put("issuer", "mrnIssuer");
        targets.put("first", "givenName");
        targets.put("last", "familyName");
        targets.put("dob", "birthDate");
        return targets;
    }

    private static FieldMapping mapping() {
        return new FieldMapping(true, "canonical_sha256", targetMap(),
                List.of("mrn", "mrnIssuer"), List.of());
    }

    private static ImportProvenance provenance() {
        return new ImportProvenance("legacy-clinic", "1", true, false);
    }

    private static ImportManifest manifest(List<ImportRecord> records) {
        return manifest(records, mapping(), provenance());
    }

    private static ImportManifest manifest(List<ImportRecord> records, FieldMapping mapping,
            ImportProvenance provenance) {
        return new ImportManifest("1.0", "OPS-08", 1, "legacy-clinic", true,
                records, mapping, provenance,
                List.of(new ImportBatch(1, List.of("r1"), 1, SHA_C)));
    }
}
