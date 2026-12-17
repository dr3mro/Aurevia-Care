package com.aurevia.prescription;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.audit.AuditAppender;
import com.aurevia.prescription.PrescriptionContract.Draft;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * HTTP-level edge-case coverage for {@link PrescriptionController} (RX-01, ARC-02).
 *
 * <p>Requests travel through the real controller, {@link PrescriptionService}, request
 * validation, tenant interceptor and error handler with a mocked repository, audit appender
 * and transaction template. Assertions pin current observable behavior only and use synthetic
 * identifiers/data.</p>
 *
 * <p>Not applicable by contract (no real input exists, so no test is fabricated): these
 * endpoints carry no idempotency-key field and no date/time/facility-timezone request field.
 * HTTP replay/duplicate protection is covered by {@link PrescriptionNegativePathsTest}; clock
 * boundary behavior is covered by {@link PrescriptionServiceEdgeCasesTest}. Mock-empty lookups
 * below prove the service concealment decision only; real PostgreSQL FORCE RLS isolation is
 * proven by
 * {@code PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing}.</p>
 */
class PrescriptionControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String CLINICIAN = "clinician-1";
    private static final String DRAFT_ID = "aaaaaaaa-0000-0000-0000-000000000001";
    private static final String PATIENT_ID = "cccccccc-0000-0000-0000-000000000001";
    private static final String ENTRY_ID = "bbbbbbbb-0000-0000-0000-000000000001";
    private static final Instant AT = Instant.parse("2026-11-19T00:00:00Z");

    private PrescriptionRepository repository;
    private AuditAppender audit;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        repository = mock(PrescriptionRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());

        PrescriptionService service = new PrescriptionService(repository, new PrescriptionActions(), transactions, audit,
                Clock.fixed(AT, ZoneOffset.UTC));
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new PrescriptionController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void createRejectsNullPatientIdOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":null,\"encounterReference\":null,\"destination\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENTID"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
    }

    @Test
    void createRejectsBlankPatientIdOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"   \",\"encounterReference\":null,\"destination\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENTID"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
    }

    @Test
    void createRejectsMalformedPatientIdOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"not-a-uuid\",\"encounterReference\":null,\"destination\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENTID"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
    }

    @Test
    void createRejectsOversizedEncounterReferenceOverHttp() throws Exception {
        String oversized = "e".repeat(129);
        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT_ID + "\",\"encounterReference\":\"" + oversized
                                + "\",\"destination\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ENCOUNTERREFERENCE"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
    }

    @Test
    void createRejectsOversizedDestinationOverHttp() throws Exception {
        String oversized = "d".repeat(129);
        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT_ID + "\",\"encounterReference\":null,"
                                + "\"destination\":\"" + oversized + "\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DESTINATION"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
    }

    @Test
    void createAcceptsMaxLengthOptionalFieldsOverHttp() throws Exception {
        String max128 = "a".repeat(128);
        assertEquals(128, max128.length());
        Draft stored = draft(1);

        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(true);
        when(repository.find(anyString())).thenReturn(Optional.of(stored));

        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT_ID + "\",\"encounterReference\":\"" + max128
                                + "\",\"destination\":\"" + max128 + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(DRAFT_ID));

        verify(repository).insertDraft(anyString(), eq(PATIENT_ID), eq(max128), eq(max128));
        verify(audit).append(any(), eq(PrescriptionActions.CREATE_DRAFT), eq(PrescriptionActions.CREATE_DRAFT),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), anyString(), eq("SUCCESS"));
    }

    @Test
    void createAcceptsArabicRtlAndEmojiTextOverHttp() throws Exception {
        String unicode = "عيادة-الاستقبال\u200F🙂";
        Draft stored = draft(1);

        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(true);
        when(repository.find(anyString())).thenReturn(Optional.of(stored));

        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT_ID + "\",\"encounterReference\":\"" + unicode
                                + "\",\"destination\":\"" + unicode + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(DRAFT_ID));

        verify(repository).insertDraft(anyString(), eq(PATIENT_ID), eq(unicode), eq(unicode));
        verify(audit).append(any(), eq(PrescriptionActions.CREATE_DRAFT), eq(PrescriptionActions.CREATE_DRAFT),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), anyString(), eq("SUCCESS"));
    }

    @Test
    void createRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("tenant_admin"));

        mvc.perform(post("/api/v1/prescription-drafts")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT_ID + "\",\"encounterReference\":null,\"destination\":null}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).patientExists(any());
        verify(repository, never()).insertDraft(any(), any(), any(), any());
        verify(audit).append(any(), eq(PrescriptionActions.CREATE_DRAFT), eq(PrescriptionActions.CREATE_DRAFT),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), anyString(), eq("DENIED"));
    }

    @Test
    void getConcealsMissingDraftAsNotFoundOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.find(DRAFT_ID)).thenReturn(Optional.empty());

        mvc.perform(get("/api/v1/prescription-drafts/{id}", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository, never()).findOverride(any());
        verify(audit).append(any(), eq(PrescriptionActions.READ_DRAFT), eq(PrescriptionActions.READ_DRAFT),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq(DRAFT_ID), eq("DENIED"));
    }

    @Test
    void selectRejectsNullCatalogEntryIdOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(null, "500", "once daily", 1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CATALOGENTRYID"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsBlankCatalogEntryIdOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson("   ", "500", "once daily", 1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CATALOGENTRYID"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsBlankDoseValueOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "   ", "once daily", 1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DOSEVALUE"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsOversizedDoseValueOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "d".repeat(33), "once daily", 1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DOSEVALUE"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsOversizedInstructionsOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "i".repeat(1001))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INSTRUCTIONS"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsNegativeRefillsOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", -1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REFILLS"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectRejectsRefillsAboveMaxOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 13, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REFILLS"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectAcceptsMaxLengthFieldsAndRefillsUpperBoundOverHttp() throws Exception {
        String doseValue = "d".repeat(32);
        String instructions = "i".repeat(1000);
        assertEquals(32, doseValue.length());
        assertEquals(1000, instructions.length());

        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(DRAFT_ID)).thenReturn(Optional.empty());

        // Validation passes; missing draft proves the request reached service lookup.
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, doseValue, "once daily", 12, instructions)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository).loadForUpdate(DRAFT_ID);
    }

    @Test
    void selectAcceptsRefillsLowerBoundAndUnicodeTextOverHttp() throws Exception {
        String unicodeInstructions = "تناول بعد الأكل \u200F🙂";

        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(DRAFT_ID)).thenReturn(Optional.empty());

        // Refills 0 and Arabic/RTL/emoji instructions pass validation and reach service lookup.
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "مرة يوميا\u200F🙂", 0, unicodeInstructions)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository).loadForUpdate(DRAFT_ID);
    }

    @Test
    void selectRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("privacy_auditor"));

        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "ok")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).loadForUpdate(any());
        verify(repository, never()).selectMedication(any(), anyInt(), any(), anyInt(), any(), any(), any(), any(),
                any(), any(), any(), any(), any(), anyInt());
        verify(audit).append(any(), eq(PrescriptionActions.SELECT_MEDICATION),
                eq(PrescriptionActions.SELECT_MEDICATION), eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"),
                eq(DRAFT_ID), eq("DENIED"));
    }

    @Test
    void selectConcealsMissingDraftAsNotFoundOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(DRAFT_ID)).thenReturn(Optional.empty());

        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "ok")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository, never()).selectMedication(any(), anyInt(), any(), anyInt(), any(), any(), any(), any(),
                any(), any(), any(), any(), any(), anyInt());
        verify(audit).append(any(), eq(PrescriptionActions.SELECT_MEDICATION),
                eq(PrescriptionActions.SELECT_MEDICATION), eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"),
                eq(DRAFT_ID), eq("DENIED"));
    }

    @Test
    void selectRejectsStaleVersionOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(DRAFT_ID)).thenReturn(Optional.of(draft(2)));

        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "ok")))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(repository, never()).selectMedication(any(), anyInt(), any(), anyInt(), any(), any(), any(), any(),
                any(), any(), any(), any(), any(), anyInt());
        verify(repository, never()).insertOverride(any(), anyInt(), any(), any());
        verify(audit).append(any(), eq(PrescriptionActions.SELECT_MEDICATION),
                eq(PrescriptionActions.SELECT_MEDICATION), eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"),
                eq(DRAFT_ID), eq("DENIED"));
    }

    @Test
    void selectMissingIfMatchReturnsPreconditionRequiredOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "ok")))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        // If-Match is parsed at the controller boundary before service execution.
        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void selectMalformedIfMatchReturnsInvalidIfMatchOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescription-drafts/{id}/select-medication", DRAFT_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "not-a-version")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(selectJson(ENTRY_ID, "500", "once daily", 1, "ok")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        // If-Match is parsed at the controller boundary before service execution.
        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    private static Draft draft(int version) {
        return new Draft(DRAFT_ID, version, PATIENT_ID, "draft", null, null, null,
                null, null, null, null, null, null, null, null, null, null, CLINICIAN, AT);
    }

    private static String selectJson(String catalogEntryId, String doseValue, String frequency, Integer refills,
                                     String instructions) {
        String catalog = catalogEntryId == null ? "null" : "\"" + catalogEntryId + "\"";
        String dose = doseValue == null ? "null" : "\"" + doseValue + "\"";
        String freq = frequency == null ? "null" : "\"" + frequency + "\"";
        String inst = instructions == null ? "null" : "\"" + instructions + "\"";
        return "{"
                + "\"catalogEntryId\":" + catalog + ","
                + "\"doseValue\":" + dose + ","
                + "\"doseUnit\":\"mg\","
                + "\"route\":\"oral\","
                + "\"frequency\":" + freq + ","
                + "\"quantity\":\"10\","
                + "\"quantityUnit\":\"tablet\","
                + "\"refills\":" + refills + ","
                + "\"instructions\":" + inst + ","
                + "\"overrideReason\":null"
                + "}";
    }
}
