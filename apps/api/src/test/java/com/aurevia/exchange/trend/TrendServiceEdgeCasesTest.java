package com.aurevia.exchange.trend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case tests for {@link TrendService} covering XCH-01 provenance/validation
 * boundaries and ARC-02 tenant/role fail-closed behavior. Only current service
 * behavior is asserted; cases with no real service input are documented in notes.
 */
class TrendServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "22222222-2222-2222-2222-222222222222";
    private static final String AT = "2026-09-10T00:00:00Z";

    private TrendRepository repository;
    private AuditAppender audit;
    private TransactionTemplate transactions;
    private TrendService service;

    @BeforeEach
    void setUp() {
        repository = mock(TrendRepository.class);
        audit = mock(AuditAppender.class);
        transactions = mock(TransactionTemplate.class);
        service = new TrendService(repository, new TrendActionPolicy(), transactions, audit,
                new TrendAnalyzer());
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void context(String subject) {
        TenantContext.set(new TenantContext(ORG, subject, "TRENDING", "corr-1"));
    }

    private void authorized(String subject, String role) {
        context(subject);
        when(repository.hasActiveMembership(subject)).thenReturn(true);
        when(repository.activeRoles(subject)).thenReturn(List.of(role));
    }

    private static ObservationRequest request(String patientId, String testCode, String effectiveAt) {
        return new ObservationRequest(patientId, testCode, "Synthetic HBA1C", "LAB-HPLC",
                TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", effectiveAt, "high", null,
                "SYNTHETIC_LAB", "v1");
    }

    private static ObservationRequest validRequest() {
        return request(PATIENT, "HBA1C", AT);
    }

    @Test
    void recordObservationRejectsNullAndBlankPatientIdBeforeTransaction() {
        authorized("clinician-a", "clinician");

        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.recordObservation(request(null, "HBA1C", AT)));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_INPUT", nullPatient.code());

        ApiException emptyPatient = assertThrows(ApiException.class,
                () -> service.recordObservation(request("", "HBA1C", AT)));
        assertEquals(422, emptyPatient.status());
        assertEquals("INVALID_INPUT", emptyPatient.code());

        ApiException blankPatient = assertThrows(ApiException.class,
                () -> service.recordObservation(request("   ", "HBA1C", AT)));
        assertEquals(422, blankPatient.status());
        assertEquals("INVALID_INPUT", blankPatient.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
    }

    @Test
    void recordObservationRejectsNullAndBlankEffectiveAtBeforeTransaction() {
        authorized("clinician-a", "clinician");

        ApiException nullTime = assertThrows(ApiException.class,
                () -> service.recordObservation(request(PATIENT, "HBA1C", null)));
        assertEquals(422, nullTime.status());
        assertEquals("INVALID_INPUT", nullTime.code());

        ApiException blankTime = assertThrows(ApiException.class,
                () -> service.recordObservation(request(PATIENT, "HBA1C", "   ")));
        assertEquals(422, blankTime.status());
        assertEquals("INVALID_INPUT", blankTime.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
    }

    @Test
    void recordObservationRejectsNullAndBlankTestCodeBeforeTransaction() {
        authorized("clinician-a", "clinician");

        ApiException nullCode = assertThrows(ApiException.class,
                () -> service.recordObservation(request(PATIENT, null, AT)));
        assertEquals(422, nullCode.status());
        assertEquals("INVALID_TEST_CODE", nullCode.code());

        ApiException blankCode = assertThrows(ApiException.class,
                () -> service.recordObservation(request(PATIENT, "   ", AT)));
        assertEquals(422, blankCode.status());
        assertEquals("INVALID_TEST_CODE", blankCode.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
    }

    @Test
    void recordObservationRejectsNullAndBlankComparabilityGroupAndRevisionStatus() {
        authorized("clinician-a", "clinician");

        ObservationRequest nullGroup = new ObservationRequest(PATIENT, "HBA1C", "Synthetic HBA1C", null,
                TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, "high", null,
                "SYNTHETIC_LAB", "v1");
        ApiException nullGroupFailure = assertThrows(ApiException.class,
                () -> service.recordObservation(nullGroup));
        assertEquals(422, nullGroupFailure.status());
        assertEquals("INVALID_COMPARABILITY_GROUP", nullGroupFailure.code());

        ObservationRequest blankGroup = new ObservationRequest(PATIENT, "HBA1C", "Synthetic HBA1C", " ",
                TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, "high", null,
                "SYNTHETIC_LAB", "v1");
        ApiException blankGroupFailure = assertThrows(ApiException.class,
                () -> service.recordObservation(blankGroup));
        assertEquals(422, blankGroupFailure.status());
        assertEquals("INVALID_COMPARABILITY_GROUP", blankGroupFailure.code());

        ObservationRequest nullRevision = new ObservationRequest(PATIENT, "HBA1C", "Synthetic HBA1C", "LAB-HPLC",
                null, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, "high", null,
                "SYNTHETIC_LAB", "v1");
        ApiException nullRevisionFailure = assertThrows(ApiException.class,
                () -> service.recordObservation(nullRevision));
        assertEquals(422, nullRevisionFailure.status());
        assertEquals("INVALID_REVISION_STATUS", nullRevisionFailure.code());

        ObservationRequest blankRevision = new ObservationRequest(PATIENT, "HBA1C", "Synthetic HBA1C", "LAB-HPLC",
                "   ", new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, "high", null,
                "SYNTHETIC_LAB", "v1");
        ApiException blankRevisionFailure = assertThrows(ApiException.class,
                () -> service.recordObservation(blankRevision));
        assertEquals(422, blankRevisionFailure.status());
        assertEquals("INVALID_REVISION_STATUS", blankRevisionFailure.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
    }

    @Test
    void defineComparabilityRejectsNullAndBlankInputsBeforeTransaction() {
        context("admin-a");

        ApiException nullTestCode = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest(null, "mmol/mol", "LAB-HPLC", true, AT)));
        assertEquals(422, nullTestCode.status());
        assertEquals("INVALID_INPUT", nullTestCode.code());

        ApiException blankTestCode = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest("  ", "mmol/mol", "LAB-HPLC", true, AT)));
        assertEquals(422, blankTestCode.status());
        assertEquals("INVALID_INPUT", blankTestCode.code());

        ApiException blankUnit = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest("HBA1C", " ", "LAB-HPLC", true, AT)));
        assertEquals(422, blankUnit.status());
        assertEquals("INVALID_INPUT", blankUnit.code());

        ApiException nullUnit = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest("HBA1C", null, "LAB-HPLC", true, AT)));
        assertEquals(422, nullUnit.status());
        assertEquals("INVALID_INPUT", nullUnit.code());

        ApiException blankGroup = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest("HBA1C", "mmol/mol", "", true, AT)));
        assertEquals(422, blankGroup.status());
        assertEquals("INVALID_INPUT", blankGroup.code());

        ApiException nullGroup = assertThrows(ApiException.class,
                () -> service.defineComparability(new ComparabilityRequest("HBA1C", "mmol/mol", null, true, AT)));
        assertEquals(422, nullGroup.status());
        assertEquals("INVALID_INPUT", nullGroup.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).nextComparabilityVersion(anyString());
    }

    @Test
    void readTrendRejectsNullAndBlankInputsBeforeTransaction() {
        context("clinician-a");

        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.readTrend(null, "HBA1C"));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_INPUT", nullPatient.code());

        ApiException blankPatient = assertThrows(ApiException.class,
                () -> service.readTrend("   ", "HBA1C"));
        assertEquals(422, blankPatient.status());
        assertEquals("INVALID_INPUT", blankPatient.code());

        ApiException blankTestCode = assertThrows(ApiException.class,
                () -> service.readTrend(PATIENT, ""));
        assertEquals(422, blankTestCode.status());
        assertEquals("INVALID_INPUT", blankTestCode.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).findComparability(anyString());
    }

    @Test
    void recordObservationAcceptsUnicodeRtlAndEmojiTextFields() {
        authorized("clinician-a", "clinician");
        when(repository.patientExists(PATIENT)).thenReturn(true);

        String arabicDisplay = "اختبار HbA1c \u200F طويل \u202Bنص\u202C";
        String emojiInterpretation = "مرتفع 🔬🧪";
        String qualitative = "نتيجة \u200E مختلطة 😀";
        String sourceSystem = "نظام-المختبر-🌍";
        String sourceVersion = "إصدار-١٢٣-✅";
        ObservationRequest request = new ObservationRequest(PATIENT, "HBA1C", arabicDisplay,
                "LAB-HPLC", TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, emojiInterpretation,
                qualitative, sourceSystem, sourceVersion);

        ArgumentCaptor<TrendObservation> captor = ArgumentCaptor.forClass(TrendObservation.class);
        when(repository.insertObservation(anyString(), captor.capture())).thenReturn(1);
        when(repository.findObservation(anyString())).thenAnswer(invocation -> Optional.of(captor.getValue()));

        TrendObservation result = service.recordObservation(request);

        assertEquals(arabicDisplay, result.testDisplay());
        assertTrue(result.testDisplay().contains("\u200F"));
        assertTrue(result.testDisplay().contains("\u202B"));
        assertEquals(emojiInterpretation, result.interpretation());
        assertEquals(qualitative, result.qualitativeValue());
        assertEquals(sourceSystem, result.sourceSystem());
        assertEquals(sourceVersion, result.sourceVersion());
        assertEquals(PATIENT, result.patientId());
        TrendObservation inserted = captor.getValue();
        assertEquals(arabicDisplay, inserted.testDisplay());
        assertEquals(sourceVersion, inserted.sourceVersion());
        verify(audit).append(any(), eq("OBSERVATION_RECORD"), eq("OBSERVATION_RECORD"),
                eq("OBSERVATION"), eq("TRENDING"), anyString(), eq("SUCCESS"));
    }

    @Test
    void recordObservationAcceptsMaximumLengthTextFields() {
        authorized("clinician-a", "clinician");
        when(repository.patientExists(PATIENT)).thenReturn(true);

        String longText = "س".repeat(512) + "A".repeat(512); // 1024 chars, mixed Unicode/ASCII
        ObservationRequest request = new ObservationRequest(PATIENT, "HBA1C", longText,
                "LAB-HPLC", TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", "none",
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", AT, longText, longText,
                longText, longText);

        ArgumentCaptor<TrendObservation> captor = ArgumentCaptor.forClass(TrendObservation.class);
        when(repository.insertObservation(anyString(), captor.capture())).thenReturn(1);
        when(repository.findObservation(anyString())).thenAnswer(invocation -> Optional.of(captor.getValue()));

        TrendObservation result = service.recordObservation(request);

        assertEquals(1024, result.testDisplay().length());
        assertEquals(longText, result.testDisplay());
        assertEquals(longText, result.interpretation());
        assertEquals(longText, result.qualitativeValue());
        assertEquals(longText, result.sourceSystem());
        assertEquals(longText, result.sourceVersion());
        assertEquals(longText, captor.getValue().testDisplay());
    }

    @Test
    void recordObservationRejectsNonClinicalRoleAndAuditsDenial() {
        authorized("auditor-a", "privacy_auditor");

        ApiException failure = assertThrows(ApiException.class,
                () -> service.recordObservation(validRequest()));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq("OBSERVATION_RECORD"), eq("OBSERVATION_RECORD"),
                eq("OBSERVATION"), eq("TRENDING"), eq(PATIENT), eq("DENIED"));
        verify(repository, never()).patientExists(anyString());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
    }

    @Test
    void readTrendRejectsNonClinicalRoleAndAuditsDenial() {
        authorized("auditor-a", "privacy_auditor");

        ApiException failure = assertThrows(ApiException.class,
                () -> service.readTrend(PATIENT, "HBA1C"));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq("TREND_READ"), eq("TREND_READ"), eq("TREND"),
                eq("TRENDING"), eq(PATIENT), eq("DENIED"));
        verify(repository, never()).patientExists(anyString());
        verify(repository, never()).observationsForPatient(anyString());
    }

    @Test
    void defineComparabilityRejectsNonAdminRoleAndAuditsDenial() {
        authorized("auditor-a", "privacy_auditor");

        ApiException failure = assertThrows(ApiException.class,
                () -> service.defineComparability(
                        new ComparabilityRequest("HBA1C", "mmol/mol", "LAB-HPLC", true, AT)));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), eq("COMPARABILITY_DEFINE"), eq("COMPARABILITY_DEFINE"),
                eq("COMPARABILITY"), eq("TRENDING"), eq("HBA1C"), eq("DENIED"));
        verify(repository, never()).nextComparabilityVersion(anyString());
        verify(repository, never()).insertComparability(any(ComparabilityRule.class), any(Instant.class));
    }

    @Test
    void recordObservationConcealsCrossTenantPatientAsNotFound() {
        // Mock-backed empty lookup proves only the service concealment decision (404/NOT_FOUND,
        // no insert/success audit), never PostgreSQL FORCE RLS. Real tenant isolation is proven by
        // the HTTP + real-PostgreSQL integration test
        // com.aurevia.it.exchangetrend.TrendingTest#tenantsStayIsolatedAndRolesAreEnforced.
        authorized("clinician-a", "clinician");
        String crossTenantPatient = "33333333-3333-3333-3333-333333333333";
        when(repository.patientExists(crossTenantPatient)).thenReturn(false);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.recordObservation(request(crossTenantPatient, "HBA1C", AT)));

        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        verify(repository, never()).insertObservation(anyString(), any(TrendObservation.class));
        verify(audit, never()).append(any(), eq("OBSERVATION_RECORD"), eq("OBSERVATION_RECORD"),
                eq("OBSERVATION"), eq("TRENDING"), anyString(), eq("SUCCESS"));
    }

    @Test
    void recordObservationAcceptsMidnightAndOffsetInstantsAndNormalizesThem() {
        authorized("clinician-a", "clinician");
        when(repository.patientExists(PATIENT)).thenReturn(true);
        ArgumentCaptor<TrendObservation> captor = ArgumentCaptor.forClass(TrendObservation.class);
        when(repository.insertObservation(anyString(), captor.capture())).thenReturn(1);
        when(repository.findObservation(anyString())).thenAnswer(invocation -> Optional.of(captor.getValue()));

        // Midnight UTC (facility-local midnight represented as a UTC instant).
        TrendObservation midnight = service.recordObservation(
                request(PATIENT, "HBA1C", "2026-09-10T00:00:00Z"));
        assertEquals(Instant.parse("2026-09-10T00:00:00Z"), midnight.effectiveAt());

        // Facility timezone offset +03:00 (DST-spring local clock) normalizes to UTC.
        TrendObservation eastOffset = service.recordObservation(
                request(PATIENT, "HBA1C", "2026-03-29T00:30:00+03:00"));
        assertEquals(Instant.parse("2026-03-28T21:30:00Z"), eastOffset.effectiveAt());

        // Different facility timezone offset -05:00 normalizes to UTC.
        TrendObservation westOffset = service.recordObservation(
                request(PATIENT, "HBA1C", "2026-09-10T00:00:00-05:00"));
        assertEquals(Instant.parse("2026-09-10T05:00:00Z"), westOffset.effectiveAt());

        // DST-fall style offset (+02:00) is also accepted and normalized.
        TrendObservation dstFallOffset = service.recordObservation(
                request(PATIENT, "HBA1C", "2026-10-25T01:30:00+02:00"));
        assertEquals(Instant.parse("2026-10-24T23:30:00Z"), dstFallOffset.effectiveAt());

        verify(repository, org.mockito.Mockito.times(4))
                .insertObservation(anyString(), any(TrendObservation.class));
    }
}
