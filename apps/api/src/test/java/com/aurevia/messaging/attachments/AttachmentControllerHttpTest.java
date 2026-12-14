package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.messaging.attachments.EncounterStore;
import com.aurevia.messaging.acknowledgment.InstructionFactStore;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentEvent;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.EventType;
import com.aurevia.messaging.attachments.AttachmentContract.FileRequest;
import com.aurevia.messaging.attachments.AttachmentContract.FileType;
import com.aurevia.messaging.attachments.AttachmentContract.ScanVerdict;
import com.aurevia.staff.StaffRepository;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/** MSG-03 HTTP entry point: protected multipart upload, scan, publish and mediated retrieval. */
class AttachmentControllerHttpTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PEER = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-a";
    private static final String SCANNER = "scanner-a";
    private static final String CLINICIAN = "clinician-a";
    private static final String OTHER_CLINICIAN = "clinician-other";
    private static final String RECEPTION = "reception-a";
    private static final String CONNECTION = "connection-a";
    private static final String UNIT = "unit-a";
    private static final String PATIENT = "patient-1";
    private static final String CHART = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String FOREIGN_CHART = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String FIXED_KEY = "11111111-2222-3333-4444-555555555555";
    private static final String FILE_NAME = "consent.pdf";
    private static final byte[] PDF = "%PDF-1.4 synthetic attachment".getBytes(StandardCharsets.UTF_8);

    private AttachmentController controller;
    private AttachmentFilingController filing;
    private InMemoryAttachmentStore store;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        store = new InMemoryAttachmentStore();
        StaffRepository staff = mock(StaffRepository.class);
        when(staff.activeRoles(SUBJECT)).thenReturn(List.of("patient"));
        when(staff.activeRoles(SCANNER)).thenReturn(List.of("security_scanner"));
        when(staff.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(staff.activeRoles(OTHER_CLINICIAN)).thenReturn(List.of("clinician"));
        when(staff.activeRoles(RECEPTION)).thenReturn(List.of("reception"));
        InstructionFactStore assignments = mock(InstructionFactStore.class);
        when(assignments.isStaffAssignedToUnit(ORG, CLINICIAN, UNIT)).thenReturn(true);
        when(assignments.isStaffAssignedToUnit(ORG, OTHER_CLINICIAN, UNIT)).thenReturn(false);
        EncounterStore subjects = mock(EncounterStore.class);
        when(subjects.patientId(ORG, CHART)).thenReturn(java.util.Optional.of(PATIENT));
        when(subjects.patientId(ORG, FOREIGN_CHART)).thenReturn(java.util.Optional.empty());
        when(subjects.patientId(PEER, CHART)).thenReturn(java.util.Optional.empty());
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));
        AttachmentService service = new AttachmentService(store, clock);
        controller = new AttachmentController(service, store, staff, transactions);
        filing = new AttachmentFilingController(service, store, staff, assignments, subjects, transactions);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(controller, filing)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
        store.putGrant(new ConnectionGrant(ORG, CONNECTION, UNIT, PATIENT, true));
        store.putAttachment(attachment("published-1", 3, ScanVerdict.CLEAN,
                AttachmentState.PUBLISHED, "message-1"));
        store.putAttachment(attachment("draft-1", 1, ScanVerdict.PENDING,
                AttachmentState.QUARANTINED, null));
        store.putAttachment(attachment("clean-1", 2, ScanVerdict.CLEAN,
                AttachmentState.CLEAN, null));
    }

    private static Attachment attachment(String id, int version, ScanVerdict verdict,
                                         AttachmentState state, String messageId) {
        return new Attachment(ORG, id, version, SUBJECT, CONNECTION, UNIT, PATIENT, FILE_NAME,
                FileType.PDF, PDF.length, checksumValue(), "object-" + id, 1,
                verdict, state, messageId, UNIT, Instant.parse("2026-11-20T09:00:00Z"));
    }

    private MockHttpServletRequestBuilder fileRequest(String id, String subject, String org,
                                                       String ifMatch, String key, String encounter) {
        MockHttpServletRequestBuilder builder = post("/api/v1/patient/files/{id}/file", id)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"encounterId\":\"" + encounter + "\",\"note\":\"reviewed\"}");
        if (subject != null) {
            builder.header("X-Synthetic-Subject", subject);
        }
        if (org != null) {
            builder.header("X-Active-Organization", org);
        }
        if (ifMatch != null) {
            builder.header("If-Match", ifMatch);
        }
        if (key != null) {
            builder.header("Idempotency-Key", key);
        }
        return builder;
    }

    private long filedFacts(String org, String id) {
        return store.events(org).stream()
                .filter(fact -> fact.eventType() == EventType.FILED_TO_CHART)
                .filter(fact -> id.equals(fact.attachmentId()))
                .count();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static MockMultipartFile file() {
        return new MockMultipartFile("file", FILE_NAME, "application/pdf", PDF);
    }

    private static String checksum() {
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

    private static String checksumValue() {
        return checksum();
    }

    @Test
    void uploadsThroughMultipartScansAndDownloads() throws Exception {
        String response = mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(file())
                        .param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.state").value("quarantined"))
                .andExpect(jsonPath("$.unitId").value(UNIT))
                .andReturn().getResponse().getContentAsString();
        String id = new ObjectMapper().readTree(response).get("id").asString();

        mvc.perform(post("/api/v1/patient/files/{id}/scan", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("clean"));

        mvc.perform(get("/api/v1/patient/files/{id}/download", "published-1")
                        .header("If-Match", "3")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checksum").value(checksum()))
                .andExpect(jsonPath("$.contentType").value("application/pdf"));
    }

    @Test
    void multipartUploadWithoutLoginReturns401() throws Exception {
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(file()).param("connectionId", CONNECTION)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unknownConnectionReturns404() throws Exception {
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(file()).param("connectionId", "unknown")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void missingTenantContextFailsClosed() {
        TenantContext.clear();
        assertThrows(ApiException.class, () -> controller.download("file-1", "1"));
    }

    @Test
    void emptyPayloadReturns422() throws Exception {
        MockMultipartFile empty = new MockMultipartFile("file", FILE_NAME, "application/pdf", new byte[0]);
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(empty).param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_UPLOAD"));
    }

    @Test
    void unknownAttachmentScanReturns404() throws Exception {
        mvc.perform(post("/api/v1/patient/files/{id}/scan", "missing")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"ok\"}")
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SCANNER)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void unknownAttachmentDownloadReturns404() throws Exception {
        mvc.perform(get("/api/v1/patient/files/{id}/download", "missing")
                        .header("If-Match", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void unreadablePayloadReturns422() throws Exception {
        MockMultipartFile broken = new MockMultipartFile("file", FILE_NAME, "application/pdf", PDF) {
            @Override
            public byte[] getBytes() throws java.io.IOException {
                throw new java.io.IOException("synthetic read failure");
            }
        };
        mvc.perform(multipart("/api/v1/patient/files/upload")
                        .file(broken).param("connectionId", CONNECTION)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_UPLOAD"));
    }

    // --- filing through the real HTTP adapter -------------------------------

    @Test
    void clinicianFilesPublishedAttachmentAndAppendsOneFiledFact() throws Exception {
        Attachment before = store.attachment(ORG, "published-1").orElseThrow();
        String body = mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3", FIXED_KEY, CHART))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(3))
                .andExpect(jsonPath("$.state").value("published"))
                .andExpect(jsonPath("$.checksum").value(checksum()))
                .andExpect(jsonPath("$.objectKey").value("object-published-1"))
                .andExpect(jsonPath("$.messageId").value("message-1"))
                .andReturn().getResponse().getContentAsString();
        assertNotNull(body);
        assertEquals(before, store.attachment(ORG, "published-1").orElseThrow());
        assertEquals(1L, filedFacts(ORG, "published-1"));
        AttachmentEvent fact = store.events(ORG).stream()
                .filter(event -> event.eventType() == EventType.FILED_TO_CHART)
                .filter(event -> "published-1".equals(event.attachmentId()))
                .findFirst().orElseThrow();
        assertEquals(CLINICIAN, fact.actorSubject());
        assertEquals("success", fact.outcome());
    }

    @Test
    void quarantinedAndCleanUnpublishedAttachmentsCannotBeFiled() throws Exception {
        mvc.perform(fileRequest("draft-1", CLINICIAN, ORG, "1", UUID.randomUUID().toString(), CHART))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("NOT_PUBLISHED"));
        mvc.perform(fileRequest("clean-1", CLINICIAN, ORG, "2", UUID.randomUUID().toString(), CHART))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("NOT_PUBLISHED"));
        assertEquals(0L, filedFacts(ORG, "draft-1"));
        assertEquals(0L, filedFacts(ORG, "clean-1"));
    }

    @Test
    void clinicianOfUnrelatedUnitCannotFile() throws Exception {
        mvc.perform(fileRequest("published-1", OTHER_CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("WRONG_UNIT"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
        assertEquals("published-1",
                store.attachment(ORG, "published-1").orElseThrow().id());
    }

    @Test
    void peerTenantCannotFileAnotherTenantsAttachment() throws Exception {
        mvc.perform(fileRequest("published-1", CLINICIAN, PEER, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
        assertEquals(0L, filedFacts(PEER, "published-1"));
    }

    @Test
    void patientAndReceptionCannotFile() throws Exception {
        mvc.perform(fileRequest("published-1", SUBJECT, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(fileRequest("published-1", RECEPTION, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void staleIfMatchIsRefusedWithPreconditionFailed() throws Exception {
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "9",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void sameKeyRetryReturnsTheOriginalBodyAndOneFact() throws Exception {
        String first = mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3", FIXED_KEY, CHART))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String retry = mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3", FIXED_KEY, CHART))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(first, retry);
        assertEquals(1L, filedFacts(ORG, "published-1"));
        assertEquals(3, store.attachment(ORG, "published-1").orElseThrow().version());
    }

    @Test
    void filingWithoutAuthenticatedSubjectReturns401() throws Exception {
        mvc.perform(fileRequest("published-1", null, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void malformedEncounterIdIsRefusedBeforeTheChartProbe() throws Exception {
        for (String malformed : new String[] {"!", "not-a-uuid"}) {
            mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3",
                            UUID.randomUUID().toString(), malformed))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.code").value("INVALID_ENCOUNTER_ID"));
        }
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void chartSubjectOwnedByAnotherTenantCannotBeFiled() throws Exception {
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), FOREIGN_CHART))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void unknownAttachmentFileReturns404() throws Exception {
        mvc.perform(fileRequest("missing", CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertEquals(0L, filedFacts(ORG, "missing"));
    }

    @Test
    void missingOrMalformedIfMatchIsRefused() throws Exception {
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, null,
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "not-a-version",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
        assertEquals(0L, filedFacts(ORG, "published-1"));
    }

    @Test
    void filingWithoutBoundTenantContextFailsClosed() {
        TenantContext.clear();
        ApiException failure = assertThrows(ApiException.class,
                () -> filing.file("published-1", new FileRequest(CHART, "reviewed"), "3", FIXED_KEY));
        assertEquals(401, failure.status());
        assertEquals("UNAUTHENTICATED", failure.code());
    }

    @Test
    void filingOneAttachmentIgnoresFactsOfOtherAttachments() throws Exception {
        store.appendEvent(new AttachmentEvent(UUID.randomUUID().toString(), ORG, "other-file",
                EventType.ACCESS_DENIED, CLINICIAN, "denied", "WRONG_UNIT", Instant.now()));
        store.appendEvent(new AttachmentEvent(UUID.randomUUID().toString(), ORG, "other-file",
                EventType.FILED_TO_CHART, CLINICIAN, "success", null, Instant.now()));
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isOk());
        assertEquals(1L, filedFacts(ORG, "published-1"));
        assertEquals(1L, filedFacts(ORG, "other-file"));
    }

    @Test
    void deniedCallerAfterPriorFilingStillGetsForbidden() throws Exception {
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isOk());
        mvc.perform(fileRequest("published-1", OTHER_CLINICIAN, ORG, "3",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("WRONG_UNIT"));
        mvc.perform(fileRequest("published-1", CLINICIAN, ORG, "9",
                        UUID.randomUUID().toString(), CHART))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));
        assertEquals(1L, filedFacts(ORG, "published-1"));
    }
}
