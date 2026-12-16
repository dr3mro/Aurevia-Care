package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.FileType;
import com.aurevia.messaging.attachments.AttachmentContract.ScanVerdict;
import com.aurevia.staff.StaffRepository;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * Controller-level edge cases for the attachment HTTP adapter (MSG-01, ARC-02).
 *
 * <p>These tests pin behavior that exists today at the real controller boundary:
 * multipart upload validation, role refusals, tenant concealment (other-tenant
 * identifiers look like not found), and If-Match precondition handling. They
 * use the same standalone MockMvc, in-memory store, mocked staff/transaction
 * wiring and synthetic-auth headers as
 * {@link com.aurevia.messaging.attachments.AttachmentControllerHttpTest}.
 * No production code, contract or migration is changed. Synthetic identifiers
 * only; no PHI or secrets.</p>
 */
class AttachmentControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PEER = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-a";
    private static final String SCANNER = "scanner-a";
    private static final String CONNECTION = "connection-a";
    private static final String PEER_CONNECTION = "connection-peer";
    private static final String UNIT = "unit-a";
    private static final String PATIENT = "patient-1";
    private static final String FILE_NAME = "consent.pdf";
    private static final byte[] PDF = "%PDF-1.4 synthetic attachment".getBytes(StandardCharsets.UTF_8);

    private InMemoryAttachmentStore store;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        store = new InMemoryAttachmentStore();
        StaffRepository staff = mock(StaffRepository.class);
        when(staff.activeRoles(SUBJECT)).thenReturn(List.of("patient"));
        when(staff.activeRoles(SCANNER)).thenReturn(List.of("security_scanner"));

        TransactionTemplate transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));

        AttachmentService service = new AttachmentService(store, clock);
        AttachmentController controller = new AttachmentController(service, store, staff, transactions);

        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();

        store.putGrant(new ConnectionGrant(ORG, CONNECTION, UNIT, PATIENT, true));
        store.putGrant(new ConnectionGrant(PEER, PEER_CONNECTION, UNIT, PATIENT, true));

        store.putAttachment(attachment("published-1", 3, ScanVerdict.CLEAN,
                AttachmentState.PUBLISHED, "message-1"));
        store.putAttachment(attachment("draft-1", 1, ScanVerdict.PENDING,
                AttachmentState.QUARANTINED, null));
        store.putAttachment(attachment("clean-1", 2, ScanVerdict.CLEAN,
                AttachmentState.CLEAN, null));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static Attachment attachment(String id, int version, ScanVerdict verdict,
                                         AttachmentState state, String messageId) {
        return new Attachment(ORG, id, version, SUBJECT, CONNECTION, UNIT, PATIENT, FILE_NAME,
                FileType.PDF, PDF.length, checksumValue(), "object-" + id, 1,
                verdict, state, messageId, UNIT, Instant.parse("2026-11-20T09:00:00Z"));
    }

    private static MockMultipartFile pdfFile(String name) {
        return new MockMultipartFile("file", name, "application/pdf", PDF);
    }

    private static String checksumValue() {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(PDF);
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    /**
     * A blank or whitespace-only connectionId that does not match a stored grant
     * is concealed as not found at the controller boundary (the controller looks up
     * the grant before the service validates the key format).
     */
    @Test
    void uploadBlankOrWhitespaceConnectionIdLooksNotFound() throws Exception {
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(FILE_NAME))
                        .param("connectionId", "   ")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(FILE_NAME))
                        .param("connectionId", "")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * A Unicode file name containing Arabic, a right-to-left mark and an emoji is
     * accepted through the real controller and stored unchanged.
     */
    @Test
    void uploadAcceptsUnicodeFileName() throws Exception {
        String unicodeName = "تقرير-\u200F-\uD83D\uDCC4.pdf";
        String response = mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(unicodeName))
                        .param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fileName").value(unicodeName))
                .andExpect(jsonPath("$.state").value("quarantined"))
                .andReturn().getResponse().getContentAsString();

        String id = new ObjectMapper().readTree(response).get("id").asString();
        Attachment stored = store.attachment(ORG, id).orElseThrow();
        assertEquals(unicodeName, stored.fileName());
    }

    /**
     * A maximum-length (200 char) PDF file name is accepted by the upload boundary.
     */
    @Test
    void uploadAcceptsMaximumLengthFileName() throws Exception {
        String maxLengthName = "a".repeat(196) + ".pdf";
        assertEquals(200, maxLengthName.length());

        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(maxLengthName))
                        .param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fileName").value(maxLengthName));
    }

    /**
     * A caller whose active role is not permitted to upload (security scanner) is
     * denied by the action matrix.
     */
    @Test
    void uploadWrongRoleIsForbidden() throws Exception {
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(FILE_NAME))
                        .param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * A connection that belongs to another tenant is concealed: lookup is scoped
     * to the active organization and returns not found (ARC-02).
     */
    @Test
    void uploadCrossTenantConnectionLooksNotFound() throws Exception {
        // CONNECTION exists in ORG only; requesting it under PEER tenant is concealed.
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(pdfFile(FILE_NAME))
                        .param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", PEER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * A patient role cannot issue a scan verdict; only the scanner role is allowed.
     */
    @Test
    void scanWrongRoleIsForbidden() throws Exception {
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * A scan against an attachment id owned by another tenant is concealed as not
     * found (ARC-02); the controller does not leak cross-tenant existence.
     */
    @Test
    void scanCrossTenantAttachmentLooksNotFound() throws Exception {
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", PEER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * A stale If-Match version on scan is rejected as a conflict with STALE_VERSION.
     */
    @Test
    void scanStaleIfMatchIsConflict() throws Exception {
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "2")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));
    }

    /**
     * Missing or malformed If-Match on scan is rejected at the precondition boundary.
     */
    @Test
    void scanMissingOrMalformedIfMatchIsRejected() throws Exception {
        // Missing If-Match -> 428
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        // Malformed If-Match -> 422
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "not-a-version")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
    }

    /**
     * Scan detail accepts Unicode (Arabic, RTL mark, emoji) and max-length (200 chars);
     * an overlong detail is rejected as INVALID_DETAIL.
     */
    @Test
    void scanDetailAcceptsUnicodeAndMaxLengthButRejectsOverlong() throws Exception {
        String unicodeDetail = "تفاصيل \u200F\uD83D\uDCC4 ملاحظة";
        String unicodeBody = new ObjectMapper().writeValueAsString(
                java.util.Map.of("verdict", "clean", "detail", unicodeDetail));

        mvc.perform(post("/api/v1/patient/files/{id}/scan", "draft-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(unicodeBody)
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("clean"));

        String maxDetail = "d".repeat(200);
        String maxBody = new ObjectMapper().writeValueAsString(
                java.util.Map.of("verdict", "clean", "detail", maxDetail));
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "clean-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(maxBody)
                        .header("If-Match", "2")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("clean"));

        String overlongDetail = "d".repeat(201);
        String overlongBody = new ObjectMapper().writeValueAsString(
                java.util.Map.of("verdict", "clean", "detail", overlongDetail));
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "clean-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(overlongBody)
                        .header("If-Match", "3")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DETAIL"));
    }

    /**
     * A download for an attachment owned by another tenant is concealed as not found.
     */
    @Test
    void downloadCrossTenantAttachmentLooksNotFound() throws Exception {
        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("If-Match", "3")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", PEER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * A scanner role cannot download patient attachments; download is limited to
     * message-participant roles.
     */
    @Test
    void downloadWrongRoleIsForbidden() throws Exception {
        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("If-Match", "3")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * Download rejects stale, missing or malformed If-Match preconditions.
     */
    @Test
    void downloadRejectsStaleMissingOrMalformedIfMatch() throws Exception {
        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("If-Match", "2")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("If-Match", "abc")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
    }
}
