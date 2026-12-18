package com.aurevia.tenant.importing;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/**
 * OPS-08/OPS-07 controller edge cases for {@link ImportController#dryRun(ImportManifest)}.
 *
 * <p>Exercises the real HTTP adapter (standalone {@link MockMvc}) with a real
 * {@link OnboardingImportService} to confirm deterministic validation and projection behavior
 * for edge inputs the happy-path controller test does not cover.</p>
 *
 * <p>Not applicable to this endpoint (no matching input/behavior exists in code): wrong-role
 * caller (no auth/role annotation or check), other-tenant identifier (no tenant context, lookup
 * or store; pure computation so ARC-02 tenant isolation is not exercised here), stale version
 * (no {@code If-Match}/optimistic precondition; nearest real case is {@code manifest_version}
 * boundary), idempotency key sent twice/concurrently (no idempotency key input; nearest real
 * protection is identical report for the same manifest posted twice), and facility time zones
 * (no timezone field; {@code signed_at} is accepted as opaque text, including midnight/DST/offset
 * strings). Null/empty JSON request bodies are not asserted because record compact constructors
 * use {@link java.util.List#copyOf(java.util.Collection)}/{@link java.util.Map#copyOf(java.util.Map)}
 * on missing collections and would NPE before service validation; that would be a bug, not a
 * contract to cement.</p>
 */
class ImportControllerEdgeCasesTest {

    private static final String SHA = "a".repeat(64);

    private final MockMvc mvc = MockMvcBuilders
            .standaloneSetup(new ImportController(new OnboardingImportService()))
            .build();

    @Test
    void dryRunReportsNullAndBlankFieldValuesAsErrors() throws Exception {
        // Null source_id, blank required field, and blank signed_at are validated by the service;
        // the controller returns the deterministic 200 report (no commit path exists).
        String json = """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": 1,
                  "source": "legacy-clinic",
                  "synthetic_only": true,
                  "records": [{
                    "source_id": null,
                    "fields": {
                      "mrn_no": "MRN-1", "issuer": "clinic-a", "first": "",
                      "last": "Lovelace", "dob": "1815-12-10"
                    },
                    "attachments": [{"key": "doc-1", "sha256": "%1$s", "type": "pdf", "present": true}],
                    "historical_signature": {"issuer": "legacy", "signed_at": "   ", "checksum": "%1$s"}
                  }],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": []
                  },
                  "provenance": {
                    "source_system": "legacy-clinic", "source_version": "1",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": [{"sequence": 1, "record_ids": ["r1"], "expected_count": 1, "sha256": "%1$s"}]
                }
                """.formatted(SHA);

        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.total_records").value(1))
                .andExpect(jsonPath("$.errors[?(@=='<invalid>: invalid source_id')]").exists())
                .andExpect(jsonPath("$.errors[?(@=='<invalid>: missing required field givenName')]").exists())
                // Signature validation uses the raw sourceId (null -> "null") rather than the
                // normalized "<invalid>" label used by other checks; assert actual behavior.
                .andExpect(jsonPath("$.errors[?(@=='null: invalid historical signature')]").exists())
                .andExpect(jsonPath("$.counts.errors").value(3));
    }

    @Test
    void dryRunReportsEmptyRecordListAsError() throws Exception {
        // Empty input is a real boundary: service reports non-empty dataset error with zero records.
        String json = """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": 1,
                  "source": "legacy-clinic",
                  "synthetic_only": true,
                  "records": [],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": []
                  },
                  "provenance": {
                    "source_system": "legacy-clinic", "source_version": "1",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": []
                }
                """;

        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.total_records").value(0))
                .andExpect(jsonPath("$.counts.batch_count").value(0))
                .andExpect(jsonPath("$.errors[?(@=='dataset.records must be non-empty')]").exists())
                .andExpect(jsonPath("$.counts.errors").value(1));
    }

    @Test
    void dryRunAcceptsMaxLengthUnicodeRtlAndEmojiValuesDeterministically() throws Exception {
        // Max-length opaque strings and Unicode (Arabic, RTL mark, emoji) are accepted as-is.
        // The report does not echo field values; correctness is asserted via no errors/counts and
        // deterministic replay of the same response.
        String longValue = "A".repeat(4096);
        String arabicName = "\u0645\u0631\u064A\u0636 \u062A\u062C\u0631\u064A\u0628\u064A";
        String rtlMarked = "Ada\u200F\u0644\u0648\u0641\u0644\u064A\u0633";
        String emoji = "note-\uD83E\uDDEA-\uD83D\uDE42";
        String json = """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": 1,
                  "source": "%1$s",
                  "synthetic_only": true,
                  "records": [{
                    "source_id": "src-\u0633\u062C\u0644-1",
                    "fields": {
                      "mrn_no": "MRN-%2$s", "issuer": "%3$s", "first": "%4$s",
                      "last": "%5$s", "dob": "1815-12-10", "note": "%6$s"
                    },
                    "attachments": [{"key": "doc-1", "sha256": "%7$s", "type": "pdf", "present": true}],
                    "historical_signature": {"issuer": "\u0645\u0648\u0642\u0639-\u0642\u062F\u064A\u0645", "signed_at": "2019-03-04T05:06:07Z", "checksum": "%7$s"}
                  }],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": ["note"]
                  },
                  "provenance": {
                    "source_system": "%1$s", "source_version": "v\u0661",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": [{"sequence": 1, "record_ids": ["src-\u0633\u062C\u0644-1"], "expected_count": 1, "sha256": "%7$s"}]
                }
                """.formatted(longValue, longValue, emoji, arabicName, rtlMarked, emoji, SHA);

        MvcResult first = mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.total_records").value(1))
                .andExpect(jsonPath("$.counts.errors").value(0))
                .andExpect(jsonPath("$.counts.unsupported_fields").value(0))
                .andExpect(jsonPath("$.counts.duplicate_risk").value(0))
                .andExpect(jsonPath("$.errors").isEmpty())
                .andExpect(jsonPath("$.unsupported_fields").isEmpty())
                .andReturn();

        // Same request posted again yields identical report (nearest real replay protection;
        // no idempotency-key input exists on this endpoint).
        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(content().json(first.getResponse().getContentAsString(), true));
    }

    @Test
    void dryRunRejectsNegativeManifestVersionAndAcceptsMaxInteger() throws Exception {
        // manifest_version is the nearest real "version" boundary (no If-Match/stale precondition).
        String negative = manifestWithVersion(-1);
        String maxValue = manifestWithVersion(Integer.MAX_VALUE);

        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(negative))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.errors[?(@=='manifest.manifest_version')]").exists());

        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(maxValue))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.errors[?(@=='manifest.manifest_version')]").doesNotExist())
                .andExpect(jsonPath("$.counts.errors").value(0));
    }

    @Test
    void dryRunAcceptsMidnightDstAndOffsetSignedAtAsOpaqueStrings() throws Exception {
        // No facility-time-zone field exists; signed_at is preserved as opaque non-blank text.
        assertSignedAtAccepted("2024-01-01T00:00:00Z");
        assertSignedAtAccepted("2024-03-10T02:30:00-05:00");
        assertSignedAtAccepted("2024-11-03T01:30:00-04:00");
        assertSignedAtAccepted("2026-03-29T01:30:00+03:00");
    }

    @Test
    void dryRunSameManifestPostedTwiceReturnsIdenticalReport() throws Exception {
        // Nearest real protection for "same idempotency key twice/concurrently": the dry-run is a
        // pure computation with no idempotency key, so the same manifest yields the same report.
        String json = manifest("extra_field");

        MvcResult first = mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.errors").value(0))
                .andReturn();

        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(content().json(first.getResponse().getContentAsString(), true));
    }

    private void assertSignedAtAccepted(String signedAt) throws Exception {
        mvc.perform(post("/api/v1/tenant/imports/dry-run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(manifestWithSignedAt(signedAt)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.errors[?(@=='r1: invalid historical signature')]").doesNotExist())
                .andExpect(jsonPath("$.counts.errors").value(0));
    }

    private static String manifest(String extraField) {
        return """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": 1,
                  "source": "legacy-clinic",
                  "synthetic_only": true,
                  "records": [{
                    "source_id": "r1",
                    "fields": {
                      "mrn_no": "MRN-1", "issuer": "clinic-a", "first": "Ada",
                      "last": "Lovelace", "dob": "1815-12-10", "%s": "X"
                    },
                    "attachments": [{"key": "doc-1", "sha256": "%s", "type": "pdf", "present": true}],
                    "historical_signature": {"issuer": "legacy", "signed_at": "2019-01-01T00:00:00Z", "checksum": "%s"}
                  }],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": []
                  },
                  "provenance": {
                    "source_system": "legacy-clinic", "source_version": "1",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": [{"sequence": 1, "record_ids": ["r1"], "expected_count": 1, "sha256": "%s"}]
                }
                """.formatted(extraField, SHA, SHA, SHA);
    }

    private static String manifestWithVersion(int manifestVersion) {
        return """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": %d,
                  "source": "legacy-clinic",
                  "synthetic_only": true,
                  "records": [{
                    "source_id": "r1",
                    "fields": {
                      "mrn_no": "MRN-1", "issuer": "clinic-a", "first": "Ada",
                      "last": "Lovelace", "dob": "1815-12-10"
                    },
                    "attachments": [{"key": "doc-1", "sha256": "%s", "type": "pdf", "present": true}],
                    "historical_signature": {"issuer": "legacy", "signed_at": "2019-01-01T00:00:00Z", "checksum": "%s"}
                  }],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": []
                  },
                  "provenance": {
                    "source_system": "legacy-clinic", "source_version": "1",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": [{"sequence": 1, "record_ids": ["r1"], "expected_count": 1, "sha256": "%s"}]
                }
                """.formatted(manifestVersion, SHA, SHA, SHA);
    }

    private static String manifestWithSignedAt(String signedAt) {
        return """
                {
                  "schema_version": "1.0",
                  "requirement": "OPS-08",
                  "manifest_version": 1,
                  "source": "legacy-clinic",
                  "synthetic_only": true,
                  "records": [{
                    "source_id": "r1",
                    "fields": {
                      "mrn_no": "MRN-1", "issuer": "clinic-a", "first": "Ada",
                      "last": "Lovelace", "dob": "1815-12-10"
                    },
                    "attachments": [{"key": "doc-1", "sha256": "%s", "type": "pdf", "present": true}],
                    "historical_signature": {"issuer": "legacy", "signed_at": "%s", "checksum": "%s"}
                  }],
                  "mapping": {
                    "deterministic": true,
                    "strategy": "canonical_sha256",
                    "source_to_target": {
                      "mrn_no": "mrn", "issuer": "mrnIssuer", "first": "givenName",
                      "last": "familyName", "dob": "birthDate"
                    },
                    "identity_fields": ["mrn", "mrnIssuer"],
                    "ignored_fields": []
                  },
                  "provenance": {
                    "source_system": "legacy-clinic", "source_version": "1",
                    "preserve_historical_signatures": true, "creates_new_attestation": false
                  },
                  "batches": [{"sequence": 1, "record_ids": ["r1"], "expected_count": 1, "sha256": "%s"}]
                }
                """.formatted(SHA, signedAt, SHA, SHA);
    }
}
