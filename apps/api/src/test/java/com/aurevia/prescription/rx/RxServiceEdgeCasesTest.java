package com.aurevia.prescription.rx;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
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

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.prescription.rx.RxContract.AttestRequest;
import com.aurevia.prescription.rx.RxContract.CancelRequest;
import com.aurevia.prescription.rx.RxContract.CreateRequest;
import com.aurevia.prescription.rx.RxContract.Prescription;
import com.aurevia.prescription.rx.RxContract.State;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link RxService} command boundaries (RX-01, ARC-02).
 *
 * <p>These tests pin current behavior for invalid/edge inputs and tenant/role
 * denial paths using mocked repository and audit boundaries. They do not change
 * production behavior and use synthetic data only.</p>
 *
 * <p>Non-applicable by current service contract (documented, not faked): no
 * idempotency-key replay/concurrent command dedupe exists in {@link RxService}
 * and no command accepts date/time or facility-timezone input.</p>
 */
class RxServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "clinician-1";
    private static final String OTHER_ACTOR = "clinician-other";
    private static final String PRESCRIPTION_ID = "aaaaaaaa-0000-0000-0000-000000000001";
    private static final String PATIENT_ID = "bbbbbbbb-0000-0000-0000-000000000001";
    private static final String SUBMISSION_ID = "dddddddd-0000-0000-0000-000000000001";

    private RxRepository repository;
    private AuditAppender audit;
    private RxService service;

    @BeforeEach
    void setUp() {
        repository = mock(RxRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        service = new RxService(repository, new RxActions(), transactions, audit);
        TenantContext.set(new TenantContext(ORG, ACTOR, "PRESCRIPTION_TRANSMISSION", "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void createRejectsNullMedication() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request(null, "500 mg", "1 capsule", "oral", "twice daily", 30, ACTOR)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_MEDICATION", failure.code());
    }

    @Test
    void createRejectsBlankStrength() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "   ", "1 capsule", "oral", "twice daily", 30, ACTOR)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_STRENGTH", failure.code());
    }

    @Test
    void createRejectsOversizedDose() {
        String oversizedDose = "d".repeat(65);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", oversizedDose, "oral", "twice daily", 30, ACTOR)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_DOSE", failure.code());
    }

    @Test
    void createAcceptsMaxLengthArabicRtlAndEmojiText() {
        // 128 UTF-16 code units: Arabic letter + RLM + emoji (surrogate pair) + padding = 1+1+2+124.
        String maxLengthMedication = "ض\u200F💊" + "a".repeat(124);
        assertEquals(128, maxLengthMedication.length());
        String arabicRoute = "فموي\u200F";
        String emojiFrequency = "مرتين يوميا 💊";
        Prescription stored = prescription(State.DRAFT, ACTOR, null, false);

        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(true);
        when(repository.find(PRESCRIPTION_ID)).thenReturn(Optional.of(stored));

        Prescription result = service.create(new CreateRequest(PRESCRIPTION_ID, PATIENT_ID,
                maxLengthMedication, "500 mg", "1 capsule", arabicRoute, emojiFrequency, 30, ACTOR, null));

        assertEquals(PRESCRIPTION_ID, result.id());
        verify(repository).insert(eq(PRESCRIPTION_ID), eq(PATIENT_ID), eq(maxLengthMedication), eq("500 mg"),
                eq("1 capsule"), eq(arabicRoute), eq(emojiFrequency), eq(30), eq(ACTOR), isNull());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("SUCCESS"));
    }

    @Test
    void createRejectsNullPrescriptionId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(new CreateRequest(null, PATIENT_ID, "amoxicillin", "500 mg",
                        "1 capsule", "oral", "twice daily", 30, ACTOR, null)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_PRESCRIPTIONID", failure.code());
    }

    @Test
    void createRejectsInvalidPatientId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(new CreateRequest(PRESCRIPTION_ID, "not-a-uuid", "amoxicillin", "500 mg",
                        "1 capsule", "oral", "twice daily", 30, ACTOR, null)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_PATIENTID", failure.code());
    }

    @Test
    void createRejectsInvalidQuantityBoundaries() {
        ApiException nullQuantity = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", null, ACTOR)));
        ApiException zeroQuantity = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 0, ACTOR)));
        ApiException tooLarge = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 1000, ACTOR)));

        assertEquals("INVALID_QUANTITY", nullQuantity.code());
        assertEquals("INVALID_QUANTITY", zeroQuantity.code());
        assertEquals("INVALID_QUANTITY", tooLarge.code());
        assertTrue(nullQuantity.status() == 422 && zeroQuantity.status() == 422 && tooLarge.status() == 422);
    }

    @Test
    void createAcceptsMaximumQuantity() {
        Prescription stored = prescription(State.DRAFT, ACTOR, null, false);
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(true);
        when(repository.find(PRESCRIPTION_ID)).thenReturn(Optional.of(stored));

        Prescription result = service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 999, ACTOR));

        assertEquals(PRESCRIPTION_ID, result.id());
        verify(repository).insert(eq(PRESCRIPTION_ID), eq(PATIENT_ID), eq("amoxicillin"), eq("500 mg"),
                eq("1 capsule"), eq("oral"), eq("twice daily"), eq(999), eq(ACTOR), isNull());
    }

    @Test
    void createRejectsInvalidPrescriberSubject() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30,
                        "Bad Subject!")));

        assertEquals(422, failure.status());
        assertEquals("INVALID_PRESCRIBERSUBJECT", failure.code());
    }

    @Test
    void createDeniesCallerWithoutActiveMembership() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30, ACTOR)));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
    }

    @Test
    void createDeniesCallerWithWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("pharmacy_staff"));

        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30, ACTOR)));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
    }

    @Test
    void createConcealsPatientFromAnotherTenantAsNotFound() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.patientExists(PATIENT_ID)).thenReturn(false);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.create(request("amoxicillin", "500 mg", "1 capsule", "oral", "twice daily", 30, ACTOR)));

        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any());
        verify(audit).append(any(), eq(RxActions.CREATE), eq(RxActions.CREATE),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void getConcealsPrescriptionFromAnotherTenantAsNotFound() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.find(PRESCRIPTION_ID)).thenReturn(Optional.empty());

        ApiException failure = assertThrows(ApiException.class, () -> service.get(PRESCRIPTION_ID));

        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        verify(repository, never()).events(any());
        verify(audit).append(any(), eq(RxActions.READ), eq(RxActions.READ),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void attestRejectsStaleVersion() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(PRESCRIPTION_ID)).thenReturn(Optional.of(prescription(State.DRAFT, ACTOR, null, false)));

        ApiException failure = assertThrows(ApiException.class,
                () -> service.attest(PRESCRIPTION_ID, new AttestRequest("note"), 2));

        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        verify(repository, never()).attest(any(), anyInt());
        verify(audit).append(any(), eq(RxActions.ATTEST), eq(RxActions.ATTEST),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void attestDeniesWrongPrescriberBeforeStateOrVersion() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(PRESCRIPTION_ID)).thenReturn(Optional.of(prescription(State.ATTESTED, OTHER_ACTOR, null, false)));

        ApiException failure = assertThrows(ApiException.class,
                () -> service.attest(PRESCRIPTION_ID, new AttestRequest("note"), 99));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(repository, never()).attest(any(), anyInt());
        verify(audit).append(any(), eq(RxActions.ATTEST), eq(RxActions.ATTEST),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    @Test
    void attestDeniesCallerWithWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("pharmacy_staff"));

        ApiException failure = assertThrows(ApiException.class,
                () -> service.attest(PRESCRIPTION_ID, new AttestRequest("note"), 1));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq(RxActions.ATTEST), eq(RxActions.ATTEST),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
        verify(repository, never()).loadForUpdate(any());
    }

    @Test
    void cancelRejectsStaleVersion() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        when(repository.loadForUpdate(PRESCRIPTION_ID)).thenReturn(Optional.of(prescription(State.DRAFT, ACTOR, null, false)));

        ApiException failure = assertThrows(ApiException.class,
                () -> service.cancel(PRESCRIPTION_ID, new CancelRequest("patient request"), 3));

        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        verify(repository, never()).setState(any(), anyInt(), any());
        verify(audit).append(any(), eq(RxActions.CANCEL), eq(RxActions.CANCEL),
                eq("PRESCRIPTION"), eq("PRESCRIPTION_TRANSMISSION"), eq(PRESCRIPTION_ID), eq("DENIED"));
    }

    private static CreateRequest request(String medication, String strength, String dose, String route,
                                         String frequency, Integer quantity, String prescriberSubject) {
        return new CreateRequest(PRESCRIPTION_ID, PATIENT_ID, medication, strength, dose, route, frequency,
                quantity, prescriberSubject, null);
    }

    private static Prescription prescription(State state, String prescriber, String submissionId, boolean retryAllowed) {
        return new Prescription(PRESCRIPTION_ID, 1, PATIENT_ID, "amoxicillin", "500 mg", "1 capsule", "oral",
                "twice daily", 30, prescriber, "pharmacy-x", state, "E_PRESCRIBE", submissionId, retryAllowed,
                Instant.parse("2026-11-20T10:00:00Z"));
    }
}
