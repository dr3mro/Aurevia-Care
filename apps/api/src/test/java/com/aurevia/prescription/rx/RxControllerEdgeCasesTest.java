package com.aurevia.prescription.rx;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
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

import java.time.Instant;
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
import com.aurevia.prescription.rx.RxContract.Prescription;
import com.aurevia.prescription.rx.RxContract.State;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * HTTP-level edge-case coverage for {@link RxController} (RX-01, ARC-02).
 *
 * <p>Requests travel through the real controller, {@link RxService}, validation,
 * tenant interceptor and error handler with a mocked repository, audit appender
 * and transaction template. Assertions pin current observable behavior only and
 * use synthetic identifiers/data.</p>
 *
 * <p>Not applicable by contract (no real input exists, so no test is fabricated):
 * Rx commands carry no idempotency-key field and no date/time/facility-timezone
 * field (timestamps are DB/server-generated). The nearest durable duplicate
 * protection is the prescription's natural id / DB constraint, which is not an
 * HTTP input on these routes.</p>
 */
class RxControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String CLINICIAN = "clinician-1";
    private static final String PRESCRIPTION_ID = "aaaaaaaa-0000-0000-0000-000000000001";
    private static final String PATIENT_ID = "bbbbbbbb-0000-0000-0000-000000000001";

    private RxRepository repository;
    private AuditAppender audit;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        repository = mock(RxRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());

        RxService service = new RxService(repository, new RxActions(), transactions, audit);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new RxController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void createRejectsNullMedicationOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson(null, "500 mg", "1 capsule", "oral", "twice daily", 30, CLINICIAN)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_MEDICATION"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
    }

    @Test
    void createRejectsBlankStrengthOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson("amoxicillin", "   ", "1 capsule", "oral", "twice daily", 30, CLINICIAN)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STRENGTH"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
    }

    @Test
    void createRejectsOversizedDoseOverHttp() throws Exception {
        String oversizedDose = "d".repeat(65);

        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson("amoxicillin", "500 mg", oversizedDose, "oral", "twice daily", 30, CLINICIAN)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DOSE"));

        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
    }

    @Test
    void createAcceptsMaxLengthArabicRtlAndEmojiTextOverHttp() throws Exception {
        // 128 UTF-16 code units: Arabic letter + RLM + emoji (surrogate pair) + padding = 1+1+2+124.
        String maxLengthMedication = "ض\u200F💊" + "a".repeat(124);
        assertEquals(128, maxLengthMedication.length());
        String arabicRoute = "فموي\u200F";
        String emojiFrequency = "مرتين يوميا 💊";
        Prescription stored = prescription(State.DRAFT, CLINICIAN, null, false, 1);

        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(true);
        when(repository.find(PRESCRIPTION_ID)).thenReturn(Optional.of(stored));

        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson(maxLengthMedication, "500 mg", "1 capsule", arabicRoute, emojiFrequency, 30, CLINICIAN)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(PRESCRIPTION_ID));

        verify(repository).insert(eq(PRESCRIPTION_ID), eq(PATIENT_ID), eq(maxLengthMedication), eq("500 mg"),
                eq("1 capsule"), eq(arabicRoute), eq(emojiFrequency), eq(30), eq(CLINICIAN), isNull());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("SUCCESS"));
    }

    @Test
    void createRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("pharmacy_staff"));

        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30, CLINICIAN)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void createConcealsCrossTenantPatientAsNotFoundOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(false);

        mvc.perform(post("/api/v1/prescriptions")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createJson("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30, CLINICIAN)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void getConcealsCrossTenantIdentifierAsNotFoundOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.find(PRESCRIPTION_ID)).thenReturn(Optional.empty());

        mvc.perform(get("/api/v1/prescriptions/{id}", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(repository, never()).events(any());
        verify(audit).append(any(), eq(RxActions.READ), eq(RxActions.READ),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void attestRejectsStaleVersionOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(PRESCRIPTION_ID))
                .thenReturn(Optional.of(prescription(State.DRAFT, CLINICIAN, null, false, 2)));

        mvc.perform(post("/api/v1/prescriptions/{id}/attest", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"note\":\"synthetic note\"}"))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(repository, never()).attest(any(), anyInt());
        verify(audit).append(any(), eq(RxActions.ATTEST), eq(RxActions.ATTEST),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void attestMissingIfMatchReturnsPreconditionRequiredOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescriptions/{id}/attest", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"note\":\"synthetic note\"}"))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        // If-Match is parsed at the controller boundary before service execution.
        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void attestMalformedIfMatchReturnsInvalidIfMatchOverHttp() throws Exception {
        mvc.perform(post("/api/v1/prescriptions/{id}/attest", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "not-a-version")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"note\":\"synthetic note\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        // If-Match is parsed at the controller boundary before service execution.
        verify(repository, never()).hasActiveMembership(any());
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void cancelRejectsStaleVersionOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(PRESCRIPTION_ID))
                .thenReturn(Optional.of(prescription(State.DRAFT, CLINICIAN, null, false, 3)));

        mvc.perform(post("/api/v1/prescriptions/{id}/cancel", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"patient request\"}"))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(repository, never()).setState(any(), anyInt(), any());
        verify(audit).append(any(), eq(RxActions.CANCEL), eq(RxActions.CANCEL),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void cancelRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("pharmacy_staff"));

        mvc.perform(post("/api/v1/prescriptions/{id}/cancel", PRESCRIPTION_ID)
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"patient request\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).loadForUpdate(any());
        verify(audit).append(any(), eq(RxActions.CANCEL), eq(RxActions.CANCEL),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    private static String createJson(String medication, String strength, String dose, String route,
                                     String frequency, Integer quantity, String prescriberSubject) {
        return """
                {
                  "prescriptionId": "%s",
                  "patientId": "%s",
                  "medication": %s,
                  "strength": %s,
                  "dose": %s,
                  "route": %s,
                  "frequency": %s,
                  "quantity": %d,
                  "prescriberSubject": %s,
                  "destinationPharmacy": null
                }
                """.formatted(PRESCRIPTION_ID, PATIENT_ID, jsonString(medication), jsonString(strength),
                jsonString(dose), jsonString(route), jsonString(frequency), quantity, jsonString(prescriberSubject));
    }

    private static String jsonString(String value) {
        if (value == null) {
            return "null";
        }
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    private static Prescription prescription(State state, String prescriber, String submissionId,
                                             boolean retryAllowed, int version) {
        return new Prescription(PRESCRIPTION_ID, version, PATIENT_ID, "amoxicillin", "500 mg", "1 capsule",
                "oral", "twice daily", 30, prescriber, "pharmacy-x", state, "E_PRESCRIBE", submissionId,
                retryAllowed, Instant.parse("2026-11-20T10:00:00Z"));
    }
}
