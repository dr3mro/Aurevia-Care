package com.aurevia.lab.accession;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.lab.accession.AccessionCommands.AccessionRequest;
import com.aurevia.lab.accession.AccessionCommands.CollectRequest;
import com.aurevia.lab.accession.AccessionCommands.ReceiveRequest;
import com.aurevia.lab.accession.AccessionCommands.RejectRequest;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Controller-level edge-case tests for {@link LabAccessionController} (LAB-01, ARC-02).
 *
 * <p>These tests pin HTTP mapping and request passthrough at the MVC adapter using a mocked
 * {@link LabAccessionService}. They prove status/error-code mapping and command forwarding only;
 * they do not prove PostgreSQL FORCE RLS or tenant isolation (service/repository tests cover that
 * boundary). All identifiers and text are synthetic.</p>
 */
class LabAccessionControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String SUBJECT = "lab-synthetic-a";
    private static final String SPECIMEN_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String PATIENT_ID = "33333333-3333-3333-3333-333333333333";
    private static final String ISSUER = "LAB-A";
    private static final String ACCESSION_NO = "ACC-EDGE-001";
    private static final String ORDER_REF = "ORD-SYN-001";

    private LabAccessionService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(LabAccessionService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new LabAccessionController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static LabAccession collected(String collector, String collectedAt) {
        return new LabAccession(SPECIMEN_ID, 2, ACCESSION_NO, ISSUER, PATIENT_ID, ORDER_REF,
                AccessionState.COLLECTED, "BLOOD", "ARM", collector, collectedAt, null, null, null, null, null);
    }

    private static LabAccession received(String receivedAt) {
        return new LabAccession(SPECIMEN_ID, 3, ACCESSION_NO, ISSUER, PATIENT_ID, ORDER_REF,
                AccessionState.RECEIVED, "BLOOD", "ARM", "collector-a",
                "2026-11-20T09:00:00Z", receivedAt, "GOOD", null, null, null);
    }

    // --- empty / null input: controller forwards, service validation maps to 422 ---

    @Test
    void accessionWithBlankAccessionNoMapsServiceValidationTo422() throws Exception {
        when(service.accession(any(AccessionRequest.class)))
                .thenThrow(new ApiException(422, "INVALID_ACCESSION", "accessionNo is malformed"));

        mvc.perform(post("/api/v1/lab/accessions")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accessionNo":"","accessionIssuer":"LAB-A","patientId":"%s","sourceOrderRef":"ORD-SYN-001"}
                                """.formatted(PATIENT_ID)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ACCESSION"));
    }

    @Test
    void accessionWithNullPatientIdMapsServiceValidationTo422() throws Exception {
        when(service.accession(any(AccessionRequest.class)))
                .thenThrow(new ApiException(422, "INVALID_PATIENT", "patientId must be a UUID"));

        mvc.perform(post("/api/v1/lab/accessions")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accessionNo":"ACC-EDGE-001","accessionIssuer":"LAB-A","patientId":null,"sourceOrderRef":"ORD-SYN-001"}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENT"));
    }

    // --- max-length / Arabic text accepted and passed through ---

    @Test
    void collectWithMaxLengthArabicCollectorPassesThroughAndReturns200() throws Exception {
        String maxCollector = "عيادة".repeat(40); // 200 chars, Arabic letters (TEXT allowlist)
        String collectedAt = "2026-11-20T09:00:00Z";
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenReturn(collected(maxCollector, collectedAt));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"%s",
                                 "collectedAt":"%s","expectedVersion":1}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER, maxCollector, collectedAt)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.collector").value(maxCollector))
                .andExpect(jsonPath("$.state").value("collected"));

        verify(service).collect(eq(SPECIMEN_ID), eq(new CollectRequest(PATIENT_ID, ACCESSION_NO, ISSUER,
                "BLOOD", "ARM", maxCollector, collectedAt, 1)));
    }

    @Test
    void rejectWithArabicReasonAndNotificationPassesThrough() throws Exception {
        String arabicReason = "عينة تالفة";
        String arabicNotification = "تنبيه المختبر";
        LabAccession rejected = new LabAccession(SPECIMEN_ID, 3, ACCESSION_NO, ISSUER, PATIENT_ID, ORDER_REF,
                AccessionState.REJECTED, "BLOOD", "ARM", "collector-a", "2026-11-20T09:00:00Z",
                "2026-11-20T10:00:00Z", "BAD", arabicReason, arabicNotification, null);
        when(service.reject(eq(SPECIMEN_ID), any(RejectRequest.class))).thenReturn(rejected);

        mvc.perform(post("/api/v1/lab/accessions/{id}/reject", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason":"%s","notification":"%s","expectedVersion":2}
                                """.formatted(arabicReason, arabicNotification)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("rejected"))
                .andExpect(jsonPath("$.rejectionReason").value(arabicReason))
                .andExpect(jsonPath("$.rejectionNotification").value(arabicNotification));

        verify(service).reject(eq(SPECIMEN_ID), eq(new RejectRequest(arabicReason, arabicNotification, 2)));
    }

    // --- RTL mark / emoji rejected by service validation -> 422 mapping ---

    @Test
    void collectWithRtlMarkInCollectorMapsServiceValidationTo422() throws Exception {
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenThrow(new ApiException(422, "INVALID_COLLECTOR", "collector is malformed"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"ab\\u200Fcd",
                                 "collectedAt":"2026-11-20T09:00:00Z","expectedVersion":1}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_COLLECTOR"));
    }

    @Test
    void collectWithEmojiInCollectorMapsServiceValidationTo422() throws Exception {
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenThrow(new ApiException(422, "INVALID_COLLECTOR", "collector is malformed"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"collector😀",
                                 "collectedAt":"2026-11-20T09:00:00Z","expectedVersion":1}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_COLLECTOR"));
    }

    @Test
    void rejectWithEmojiReasonMapsServiceValidationTo422() throws Exception {
        when(service.reject(eq(SPECIMEN_ID), any(RejectRequest.class)))
                .thenThrow(new ApiException(422, "INVALID_REASON", "reason is required and must be bounded text"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/reject", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason":"bad😀reason","notification":"lab-a","expectedVersion":2}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));
    }

    // --- wrong role: service denies -> 403 mapping (ARC-02 action policy) ---

    @Test
    void accessionDeniedByPolicyMapsTo403Forbidden() throws Exception {
        when(service.accession(any(AccessionRequest.class)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing laboratory permission"));

        mvc.perform(post("/api/v1/lab/accessions")
                        .header("X-Synthetic-Subject", "reception-synthetic")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accessionNo":"ACC-EDGE-001","accessionIssuer":"LAB-A","patientId":"%s","sourceOrderRef":"ORD-SYN-001"}
                                """.formatted(PATIENT_ID)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void collectDeniedByPolicyMapsTo403Forbidden() throws Exception {
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing laboratory permission"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", "reception-synthetic")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"collector-a",
                                 "collectedAt":"2026-11-20T09:00:00Z","expectedVersion":1}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    // --- cross-tenant identifier concealed as not found (ARC-02) ---

    @Test
    void getForCrossTenantIdentifierMapsConcealedNotFoundTo404() throws Exception {
        // HTTP mapping only: service conceals cross-tenant/non-owned id as NOT_FOUND.
        // This mock-backed test does not prove PostgreSQL FORCE RLS. Real-PostgreSQL isolation for
        // lab accessions is covered by com.aurevia.it.lab.AccessionListIntegrationTest (cross-tenant
        // list rows are not visible); GET-path concealment is not asserted here.
        when(service.get(SPECIMEN_ID))
                .thenThrow(new ApiException(404, "NOT_FOUND", "accession not found"));

        mvc.perform(get("/api/v1/lab/accessions/{id}", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    // --- stale version -> 412 mapping (LAB-01 optimistic concurrency) ---

    @Test
    void rejectWithStaleVersionMapsTo412() throws Exception {
        when(service.reject(eq(SPECIMEN_ID), any(RejectRequest.class)))
                .thenThrow(new ApiException(412, "STALE_VERSION", "the specimen changed since it was read"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/reject", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason":"clotted","notification":"lab-a","expectedVersion":1}
                                """))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));
    }

    @Test
    void collectWithStaleVersionMapsTo412() throws Exception {
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenThrow(new ApiException(412, "STALE_VERSION", "the specimen changed since it was read"));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"collector-a",
                                 "collectedAt":"2026-11-20T09:00:00Z","expectedVersion":99}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER)))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));
    }

    // --- no idempotency-key input exists; real protection is natural-key duplicate -> 409 ---

    @Test
    void duplicateAccessionSubmissionMapsTo409OnBothAttempts() throws Exception {
        // No Idempotency-Key header/field exists on this controller/service (ARC-03 command has none).
        // Real protection: same issuer+accessionNo is rejected as CONFLICT (natural-key uniqueness).
        // Concurrent race to the same 409 outcome is covered at service level by
        // LabAccessionServiceEdgeCasesTest.concurrentDuplicateInsertRaceIsConflictAndAudited; here we
        // assert only repeated HTTP 409 mapping.
        when(service.accession(any(AccessionRequest.class)))
                .thenThrow(new ApiException(409, "CONFLICT", "accession number already exists for this issuer"));

        String body = """
                {"accessionNo":"ACC-EDGE-001","accessionIssuer":"LAB-A","patientId":"%s","sourceOrderRef":"ORD-SYN-001"}
                """.formatted(PATIENT_ID);

        mvc.perform(post("/api/v1/lab/accessions")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        mvc.perform(post("/api/v1/lab/accessions")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        verify(service, times(2)).accession(any(AccessionRequest.class));
    }

    // --- dates: midnight UTC and DST offset instant pass through (no facility-timezone field) ---

    @Test
    void collectAcceptsMidnightUtcInstantAndPassesThrough() throws Exception {
        String midnightUtc = "2026-11-20T00:00:00Z";
        when(service.collect(eq(SPECIMEN_ID), any(CollectRequest.class)))
                .thenReturn(collected("collector-a", midnightUtc));

        mvc.perform(post("/api/v1/lab/accessions/{id}/collect", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "specimenType":"BLOOD","siteCode":"ARM","collector":"collector-a",
                                 "collectedAt":"%s","expectedVersion":1}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER, midnightUtc)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.collectedAt").value(midnightUtc));

        verify(service).collect(eq(SPECIMEN_ID), eq(new CollectRequest(PATIENT_ID, ACCESSION_NO, ISSUER,
                "BLOOD", "ARM", "collector-a", midnightUtc, 1)));
    }

    @Test
    void receiveAcceptsDstOffsetInstantAndPassesThrough() throws Exception {
        // No facility-timezone field exists; controller passes the string through. Offset normalization
        // is Instant.parse behavior in the service, not facility TZ conversion.
        String dstOffset = "2026-03-29T01:30:00+02:00";
        String canonicalUtc = "2026-03-28T23:30:00Z"; // canonicalized form service would return
        when(service.receive(eq(SPECIMEN_ID), any(ReceiveRequest.class))).thenReturn(received(canonicalUtc));

        mvc.perform(post("/api/v1/lab/accessions/{id}/receive", SPECIMEN_ID)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"patientId":"%s","accessionNo":"%s","accessionIssuer":"%s",
                                 "quality":"GOOD","receivedAt":"%s","expectedVersion":2}
                                """.formatted(PATIENT_ID, ACCESSION_NO, ISSUER, dstOffset)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.receivedAt").value(canonicalUtc));

        verify(service).receive(eq(SPECIMEN_ID), eq(new ReceiveRequest(PATIENT_ID, ACCESSION_NO, ISSUER,
                "GOOD", dstOffset, 2)));
    }
}
