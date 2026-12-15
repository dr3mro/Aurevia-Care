package com.aurevia.documents;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.function.Supplier;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.documents.DocumentContract.Actor;
import com.aurevia.documents.DocumentContract.Artifact;
import com.aurevia.documents.DocumentContract.ArtifactState;
import com.aurevia.documents.DocumentContract.CompleteRequest;
import com.aurevia.documents.DocumentContract.DocumentAuthorization;
import com.aurevia.documents.DocumentContract.MediaType;
import com.aurevia.documents.DocumentContract.RemoveRequest;
import com.aurevia.documents.DocumentContract.ScanRequest;
import com.aurevia.documents.DocumentContract.ScanVerdict;
import com.aurevia.documents.DocumentContract.UploadRequest;

/**
 * Edge-case characterization for {@link QuarantineService} (CLN-07, ARC-02).
 *
 * <p>These tests pin behavior that already exists today for missing inputs,
 * role boundaries, cross-tenant concealment and compare-and-set races. They use
 * the same synthetic fixtures and in-memory store style as
 * {@link DocumentArtifactTest}. Cases from the templated edge-case list that
 * have no matching QuarantineService input (idempotency key, time-zone/date
 * field) are recorded as not applicable in the task notes, not fabricated.</p>
 */
class QuarantineServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String CONTEXT = "ctx-1";
    private static final String PATIENT = "pat-001";
    private static final String CHECKSUM = "a".repeat(64);
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private final Actor patientA = Actor.patient(ORG_A, "patient-a", PATIENT);
    private final Actor receptionA = Actor.staff(ORG_A, "reception-a", "reception");
    private final Actor reviewerA = Actor.staff(ORG_A, "reviewer-a", "document_reviewer");
    private final Actor clinicianA = Actor.staff(ORG_A, "clinician-a", "clinician");
    private final Actor scannerA = Actor.staff(ORG_A, "scanner-a", "security_scanner");

    private InMemoryDocumentStore store;
    private QuarantineService quarantine;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        store = new InMemoryDocumentStore();
        DocumentGuard guard = new DocumentGuard(store, clock);
        quarantine = new QuarantineService(store, guard, clock);
        store.putAuthorization(new DocumentAuthorization(ORG_A, CONTEXT, PATIENT, true));
        store.putAuthorization(new DocumentAuthorization(ORG_B, CONTEXT, PATIENT, true));
    }

    // --- upload: null / empty / max-length / unicode file name and fields ----

    @Test
    void uploadRejectsNullAndBlankAndOverlongFileNames() {
        assertDenied(422, "INVALID_FILE_NAME", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, null, "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_FILE_NAME", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, "", "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_FILE_NAME", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, "   ", "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_FILE_NAME", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, "a".repeat(201) + ".pdf", "application/pdf", "25504446", 8, CHECKSUM)));
    }

    @Test
    void uploadAcceptsMaxLengthAndUnicodeFileNames() {
        // 200-char name is the UploadValidation.FILE_NAME upper bound.
        String maxName = "a".repeat(196) + ".pdf";
        assertEquals(200, maxName.length());
        Artifact max = quarantine.upload(patientA,
                new UploadRequest(CONTEXT, maxName, "application/pdf", "25504446", 8, CHECKSUM));
        assertEquals(maxName, max.fileName());

        // Arabic text, right-to-left mark and emoji are allowed by the path-free pattern.
        String unicodeName = "تقرير-\u200F-report-\uD83D\uDCC4.pdf";
        Artifact unicode = quarantine.upload(patientA,
                new UploadRequest(CONTEXT, unicodeName, "application/pdf", "25504446", 8, CHECKSUM));
        assertEquals(unicodeName, unicode.fileName());
    }

    @Test
    void uploadRejectsNullMagicChecksumAndContextId() {
        assertDenied(422, "INVALID_MAGIC_HEX", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, "notes.pdf", "application/pdf", null, 8, CHECKSUM)));
        assertDenied(422, "INVALID_CHECKSUM", () -> quarantine.upload(patientA,
                new UploadRequest(CONTEXT, "notes.pdf", "application/pdf", "25504446", 8, null)));
        assertDenied(422, "INVALID_CONTEXT_ID", () -> quarantine.upload(patientA,
                new UploadRequest(null, "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_CONTEXT_ID", () -> quarantine.upload(patientA,
                new UploadRequest("", "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM)));
    }

    @Test
    void uploadAcceptsMaxLengthContextId() {
        // UploadValidation.KEY allows 2-64 chars; seed authorization for the 64-char context.
        String maxContext = "c".repeat(64);
        store.putAuthorization(new DocumentAuthorization(ORG_A, maxContext, PATIENT, true));
        Artifact uploaded = quarantine.upload(patientA,
                new UploadRequest(maxContext, "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM));
        assertEquals(maxContext, uploaded.contextId());
    }

    // --- wrong role / null actor --------------------------------------------

    @Test
    void scanRejectsWrongRoleAndNullActor() {
        String id = uploadPdf();
        assertDenied(403, "FORBIDDEN", () -> quarantine.scan(patientA, id, new ScanRequest("clean", null), 1));
        assertDenied(403, "FORBIDDEN", () -> quarantine.scan(clinicianA, id, new ScanRequest("clean", null), 1));
        assertDenied(403, "FORBIDDEN", () -> quarantine.scan(null, id, new ScanRequest("clean", null), 1));
    }

    @Test
    void completeRejectsWrongRoleAndNullActor() {
        String id = cleanArtifactId();
        assertDenied(403, "FORBIDDEN", () -> quarantine.complete(patientA, id, new CompleteRequest("ok"), 2));
        assertDenied(403, "FORBIDDEN", () -> quarantine.complete(scannerA, id, new CompleteRequest("ok"), 2));
        assertDenied(403, "FORBIDDEN", () -> quarantine.complete(null, id, new CompleteRequest("ok"), 2));
    }

    @Test
    void removeRejectsWrongRoleAndNullActor() {
        String id = uploadPdf();
        assertDenied(403, "FORBIDDEN", () -> quarantine.remove(scannerA, id, new RemoveRequest("no"), 1));
        assertDenied(403, "FORBIDDEN", () -> quarantine.remove(reviewerA, id, new RemoveRequest("no"), 1));
        assertDenied(403, "FORBIDDEN", () -> quarantine.remove(null, id, new RemoveRequest("no"), 1));
    }

    @Test
    void downloadAndViewRejectWrongRoleAndNullActor() {
        String id = completedArtifactId();
        assertDenied(403, "FORBIDDEN", () -> quarantine.download(scannerA, id, 3));
        assertDenied(403, "FORBIDDEN", () -> quarantine.download(null, id, 3));
        assertDenied(403, "FORBIDDEN", () -> quarantine.view(scannerA, id));
        assertDenied(403, "FORBIDDEN", () -> quarantine.view(null, id));
    }

    // --- cross-tenant same-id must look like not found -----------------------

    @Test
    void crossTenantArtifactIsConcealedAsNotFound() {
        // Same local id exists in ORG_B; ORG_A actor must get NOT_FOUND (no existence leak).
        store.putArtifact(new Artifact(ORG_B, "same-id", 3, "uploader-b", CONTEXT, PATIENT,
                "notes.pdf", MediaType.PDF, 128, CHECKSUM,
                "quarantine/" + ORG_B + "/same-id/v1", 1,
                ScanVerdict.CLEAN, ArtifactState.COMPLETED, NOW));
        store.putObject(ORG_B, "quarantine/" + ORG_B + "/same-id/v1", 1, CHECKSUM, 128);

        assertDenied(404, "NOT_FOUND", () -> quarantine.scan(scannerA, "same-id", new ScanRequest("clean", null), 3));
        assertDenied(404, "NOT_FOUND", () -> quarantine.complete(reviewerA, "same-id", new CompleteRequest("ok"), 3));
        assertDenied(404, "NOT_FOUND", () -> quarantine.remove(receptionA, "same-id", new RemoveRequest("no"), 3));
        assertDenied(404, "NOT_FOUND", () -> quarantine.download(clinicianA, "same-id", 3));
        assertDenied(404, "NOT_FOUND", () -> quarantine.view(reviewerA, "same-id"));
    }

    // --- concurrent/stale CAS race (maps "same time" templated case) ---------

    @Test
    void concurrentScanReplaceIsRejectedAsStaleVersion() {
        String id = uploadPdf();
        store.failNextArtifactReplace();
        assertDenied(412, "STALE_VERSION", () -> quarantine.scan(scannerA, id, new ScanRequest("clean", null), 1));
    }

    @Test
    void concurrentRemoveReplaceIsRejectedAsStaleVersion() {
        String id = uploadPdf();
        store.failNextArtifactReplace();
        assertDenied(412, "STALE_VERSION", () -> quarantine.remove(patientA, id, new RemoveRequest("wrong upload"), 1));
    }

    // --- helpers -------------------------------------------------------------

    private String uploadPdf() {
        return quarantine.upload(patientA, new UploadRequest(CONTEXT, "notes.pdf",
                "application/pdf", "25504446", 128, CHECKSUM)).id();
    }

    private String cleanArtifactId() {
        String id = uploadPdf();
        quarantine.scan(scannerA, id, new ScanRequest("clean", null), 1);
        return id;
    }

    private String completedArtifactId() {
        String id = cleanArtifactId();
        Artifact artifact = store.artifact(ORG_A, id).orElseThrow();
        store.putObject(ORG_A, artifact.objectKey(), artifact.objectVersion(), artifact.checksum(), artifact.sizeBytes());
        return quarantine.complete(reviewerA, id, new CompleteRequest("ok"), 2).id();
    }

    private static void assertDenied(int status, String code, Supplier<?> action) {
        ApiException failure = assertThrows(ApiException.class, action::get);
        assertEquals(status, failure.status());
        assertEquals(code, failure.code());
    }
}
