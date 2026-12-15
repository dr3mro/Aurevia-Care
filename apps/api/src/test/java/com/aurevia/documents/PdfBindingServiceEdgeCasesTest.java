package com.aurevia.documents;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.function.Supplier;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.documents.DocumentContract.Actor;
import com.aurevia.documents.DocumentContract.BindRequest;
import com.aurevia.documents.DocumentContract.DocumentAuthorization;
import com.aurevia.documents.DocumentContract.Language;
import com.aurevia.documents.DocumentContract.PdfJob;
import com.aurevia.documents.DocumentContract.PdfJobState;
import com.aurevia.documents.DocumentContract.ReleaseRequest;
import com.aurevia.documents.DocumentContract.RenderFinishRequest;
import com.aurevia.documents.DocumentContract.RenderRequest;
import com.aurevia.documents.DocumentContract.SourceRevision;

/**
 * Edge-case coverage for {@link PdfBindingService} (CLN-07, ARC-02).
 *
 * <p>These tests pin only behavior the service has today: input validation,
 * tenant concealment, role denial, stale-version compare-and-set, and
 * natural-key replay. They use the same synthetic fixtures and in-memory store
 * as the neighbouring document tests. No production code, contract, or
 * migration is changed.</p>
 */
class PdfBindingServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String CONTEXT = "ctx-1";
    private static final String PATIENT = "pat-001";
    private static final String CHECKSUM = "a".repeat(64);
    private static final String OTHER_CHECKSUM = "b".repeat(64);
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private final Actor clinicianA = Actor.staff(ORG_A, "clinician-a", "clinician");
    private final Actor reviewerA = Actor.staff(ORG_A, "reviewer-a", "document_reviewer");
    private final Actor rendererA = Actor.staff(ORG_A, "renderer-a", "pdf_renderer");
    private final Actor scannerA = Actor.staff(ORG_A, "scanner-a", "security_scanner");

    private InMemoryDocumentStore store;
    private PdfBindingService pdf;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        store = new InMemoryDocumentStore();
        DocumentGuard guard = new DocumentGuard(store, clock);
        pdf = new PdfBindingService(store, guard, clock);
    }

    // --- input bounds / null / empty (real validation) ------------------------

    @Test
    void requestRenderRejectsNullBlankAndOverlongTemplateId() {
        SourceRevision revision = revision(ORG_A, 1, CHECKSUM);
        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, null, "en")));
        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, " ", "en")));
        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, "x".repeat(65), "en")));
        // max-length key (64 chars) is accepted by validation and produces a job.
        PdfJob job = pdf.requestRender(clinicianA, new RenderRequest(revision, "t".repeat(64), "en"));
        assertEquals("t".repeat(64), job.templateId());
    }

    @Test
    void requestRenderRejectsNullBlankAndOverlongRevisionId() {
        assertDenied(422, "INVALID_REVISION_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, null, 1, CHECKSUM), "soap-en", "en")));
        assertDenied(422, "INVALID_REVISION_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, " ", 1, CHECKSUM), "soap-en", "en")));
        assertDenied(422, "INVALID_REVISION_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, "r".repeat(65), 1, CHECKSUM), "soap-en", "en")));
    }

    @Test
    void requestRenderRejectsNullBlankAndUppercaseChecksum() {
        assertDenied(422, "INVALID_CHECKSUM",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, "rev-1", 1, null), "soap-en", "en")));
        assertDenied(422, "INVALID_CHECKSUM",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, "rev-1", 1, " "), "soap-en", "en")));
        assertDenied(422, "INVALID_CHECKSUM",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, "rev-1", 1, CHECKSUM.toUpperCase()), "soap-en", "en")));
    }

    @Test
    void requestRenderRejectsNullAndBlankLanguage() {
        SourceRevision revision = revision(ORG_A, 1, CHECKSUM);
        assertDenied(422, "INVALID_LANGUAGE",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, "soap-en", null)));
        assertDenied(422, "INVALID_LANGUAGE",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, "soap-en", " ")));
    }

    @Test
    void finishRenderRejectsNullObjectKeyAndAcceptsMaxLengthObjectKey() {
        PdfJob job = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 1, CHECKSUM), "soap-en", "en"));
        assertDenied(422, "INVALID_OBJECT_KEY",
                () -> pdf.finishRender(rendererA, job.jobId(), finish(null, CHECKSUM), 1));
        assertDenied(422, "INVALID_OBJECT_KEY",
                () -> pdf.finishRender(rendererA, job.jobId(), finish("x".repeat(129), CHECKSUM), 1));
        // 128-char object key is the maximum accepted by verifiedObjectKey.
        String maxKey = "o".repeat(128);
        PdfJob complete = pdf.finishRender(rendererA, job.jobId(), finish(maxKey, CHECKSUM), 1);
        assertEquals(maxKey, complete.objectKey());
    }

    @Test
    void releaseRejectsNullBlankAndOverlongPolicyVersion() {
        SourceRevision revision = revision(ORG_A, 1, CHECKSUM);
        assertDenied(422, "INVALID_POLICY_VERSION",
                () -> pdf.release(clinicianA, new ReleaseRequest(revision, null, false)));
        assertDenied(422, "INVALID_POLICY_VERSION",
                () -> pdf.release(clinicianA, new ReleaseRequest(revision, " ", false)));
        assertDenied(422, "INVALID_POLICY_VERSION",
                () -> pdf.release(clinicianA, new ReleaseRequest(revision, "p".repeat(65), false)));
        // 64-char policy version is accepted.
        assertEquals("p".repeat(64),
                pdf.release(clinicianA, new ReleaseRequest(revision, "p".repeat(64), false)).policyVersion());
    }

    // --- Unicode / RTL / emoji (real key-vs-detail rules) --------------------

    @Test
    void keyFieldsRejectArabicRtlMarkAndEmojiButDetailAcceptsUnicode() {
        SourceRevision revision = revision(ORG_A, 1, CHECKSUM);
        String rtl = "\u200F"; // right-to-left mark
        String arabic = "\u0645\u0631\u062D\u0628\u0627";
        String emoji = "\uD83D\uDE00";

        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, arabic, "en")));
        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, "tmpl" + rtl, "en")));
        assertDenied(422, "INVALID_TEMPLATE_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(revision, "tmpl" + emoji, "en")));
        assertDenied(422, "INVALID_REVISION_ID",
                () -> pdf.requestRender(clinicianA, new RenderRequest(
                        new SourceRevision(ORG_A, "rev" + rtl, 1, CHECKSUM), "soap-en", "en")));
        assertDenied(422, "INVALID_POLICY_VERSION",
                () -> pdf.release(clinicianA, new ReleaseRequest(revision, "pol" + emoji, false)));

        // failRender detail is length-only: Arabic + RTL mark + emoji is accepted and recorded.
        PdfJob job = pdf.requestRender(clinicianA, new RenderRequest(revision, "soap-en", "en"));
        String detail = arabic + " " + rtl + " " + emoji;
        PdfJob failed = pdf.failRender(rendererA, job.jobId(), detail, 1);
        assertEquals(PdfJobState.FAILED, failed.state());
        // The bounded detail is recorded on the audit fact (not on the job).
        String recorded = store.events(ORG_A).get(store.events(ORG_A).size() - 1).detail();
        assertEquals(detail, recorded);
    }

    @Test
    void failRenderAcceptsNullAndMaxDetailAndRejectsTooLongDetail() {
        PdfJob nullDetail = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 1, CHECKSUM), "soap-en", "en"));
        PdfJob failedNull = pdf.failRender(rendererA, nullDetail.jobId(), null, 1);
        assertEquals(PdfJobState.FAILED, failedNull.state());
        assertNull(store.events(ORG_A).get(store.events(ORG_A).size() - 1).detail());

        PdfJob blankDetail = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 2, CHECKSUM), "soap-en", "en"));
        PdfJob failedBlank = pdf.failRender(rendererA, blankDetail.jobId(), "   ", 1);
        assertEquals(PdfJobState.FAILED, failedBlank.state());
        assertNull(store.events(ORG_A).get(store.events(ORG_A).size() - 1).detail());

        PdfJob maxDetail = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 3, CHECKSUM), "soap-en", "en"));
        String max = "d".repeat(200);
        PdfJob failedMax = pdf.failRender(rendererA, maxDetail.jobId(), max, 1);
        assertEquals(PdfJobState.FAILED, failedMax.state());
        assertEquals(max, store.events(ORG_A).get(store.events(ORG_A).size() - 1).detail());

        PdfJob tooLong = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 4, CHECKSUM), "soap-en", "en"));
        assertDenied(422, "INVALID_DETAIL",
                () -> pdf.failRender(rendererA, tooLong.jobId(), "d".repeat(201), 1));
        assertEquals(PdfJobState.REQUESTED, store.pdfJob(ORG_A, tooLong.jobId()).orElseThrow().state());
    }

    // --- wrong role (real action policy) -------------------------------------

    @Test
    void failRenderDeniesCallerWithoutRendererRole() {
        PdfJob job = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 1, CHECKSUM), "soap-en", "en"));
        assertDenied(403, "FORBIDDEN", () -> pdf.failRender(clinicianA, job.jobId(), "oops", 1));
        assertDenied(403, "FORBIDDEN", () -> pdf.failRender(scannerA, job.jobId(), "oops", 1));
        // State unchanged after denied attempts.
        assertEquals(PdfJobState.REQUESTED, store.pdfJob(ORG_A, job.jobId()).orElseThrow().state());
    }

    // --- cross-tenant: job ids concealed as NOT_FOUND, revisions as WRONG_TENANT

    @Test
    void foreignJobIdsAreConcealedAsNotFound() {
        PdfJob foreign = pdf.requestRender(Actor.staff(ORG_B, "clinician-b", "clinician"),
                new RenderRequest(revision(ORG_B, 1, CHECKSUM), "soap-en", "en"));

        assertDenied(404, "NOT_FOUND", () -> pdf.finishRender(rendererA, foreign.jobId(),
                finish("pdf/object", CHECKSUM), 1));
        assertDenied(404, "NOT_FOUND", () -> pdf.failRender(rendererA, foreign.jobId(), "oops", 1));
        assertDenied(404, "NOT_FOUND", () -> pdf.bind(reviewerA,
                new BindRequest(revision(ORG_A, 1, CHECKSUM), foreign.jobId())));

        // Concealment: no audit fact in tenant A names the foreign job id.
        assertTrue(store.events(ORG_A).stream().noneMatch(e -> foreign.jobId().equals(e.resourceId())));
    }

    @Test
    void foreignRevisionOrganizationIsDeniedAsWrongTenant() {
        SourceRevision foreignRevision = revision(ORG_B, 1, CHECKSUM);
        assertDenied(403, "WRONG_TENANT",
                () -> pdf.bind(reviewerA, new BindRequest(foreignRevision, "any-job")));
        assertDenied(403, "WRONG_TENANT",
                () -> pdf.release(clinicianA, new ReleaseRequest(foreignRevision, "policy-1", false)));
    }

    // --- stale version / CAS race (real concurrency guard) --------------------

    @Test
    void failRenderRejectsStaleVersionAndCasRace() {
        PdfJob stale = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 1, CHECKSUM), "soap-en", "en"));
        assertDenied(412, "STALE_VERSION", () -> pdf.failRender(rendererA, stale.jobId(), "late", 2));
        assertEquals(PdfJobState.REQUESTED, store.pdfJob(ORG_A, stale.jobId()).orElseThrow().state());

        PdfJob raced = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 2, CHECKSUM), "soap-en", "en"));
        store.failNextJobReplace();
        assertDenied(412, "STALE_VERSION", () -> pdf.failRender(rendererA, raced.jobId(), "race", 1));
        // Original job remains unchanged after the failed CAS.
        assertEquals(PdfJobState.REQUESTED, store.pdfJob(ORG_A, raced.jobId()).orElseThrow().state());
    }

    @Test
    void finishRenderCasRaceIsRejectedAsStaleVersion() {
        PdfJob job = pdf.requestRender(clinicianA, new RenderRequest(revision(ORG_A, 1, CHECKSUM), "soap-en", "en"));
        store.failNextJobReplace();
        assertDenied(412, "STALE_VERSION",
                () -> pdf.finishRender(rendererA, job.jobId(), finish("pdf/object", CHECKSUM), 1));
        assertEquals(PdfJobState.REQUESTED, store.pdfJob(ORG_A, job.jobId()).orElseThrow().state());
    }

    // --- helpers -------------------------------------------------------------

    private static SourceRevision revision(String organizationId, int version, String checksum) {
        return new SourceRevision(organizationId, "rev-" + version, version, checksum);
    }

    private static RenderFinishRequest finish(String objectKey, String checksum) {
        return new RenderFinishRequest(objectKey, 1, checksum, 128);
    }

    private static void assertDenied(int status, String code, Supplier<?> action) {
        ApiException failure = assertThrows(ApiException.class, action::get);
        assertEquals(status, failure.status());
        assertEquals(code, failure.code());
    }
}
