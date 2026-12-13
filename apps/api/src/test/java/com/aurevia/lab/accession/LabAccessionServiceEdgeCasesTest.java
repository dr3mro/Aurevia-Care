package com.aurevia.lab.accession;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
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

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.lab.accession.AccessionCommands.AccessionRequest;
import com.aurevia.lab.accession.AccessionCommands.CollectRequest;
import com.aurevia.lab.accession.AccessionCommands.ReceiveRequest;
import com.aurevia.lab.accession.AccessionCommands.RecollectRequest;
import com.aurevia.lab.accession.AccessionCommands.RejectRequest;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case unit tests for {@link LabAccessionService} (LAB-01, ARC-02).
 *
 * <p>These tests pin validation, authorization/audit, tenant concealment,
 * stale-version conflict and duplicate/race behavior using mocked boundaries.
 * All identifiers and text are synthetic.</p>
 */
class LabAccessionServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String OTHER_PATIENT = "44444444-4444-4444-4444-444444444444";
    private static final String ACTOR = "lab-user-a";
    private static final String SPECIMEN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ACCESSION_NO = "ACC-EDGE-001";
    private static final String ISSUER = "LAB-A";
    private static final String ORDER_REF = "ORD-SYN-001";

    private LabAccessionRepository repository;
    private AuditAppender audit;
    private TransactionTemplate transactions;
    private LabAccessionService service;

    @BeforeEach
    void setUp() {
        repository = mock(LabAccessionRepository.class);
        audit = mock(AuditAppender.class);
        transactions = mock(TransactionTemplate.class);
        service = new LabAccessionService(repository, new LabActionPolicy(), transactions, audit);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "LAB_ACCESSION", "corr-edge-1"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorizeAsCollector() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("lab_collector"));
    }

    private void authorizeAsVerifier() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("lab_verifier"));
    }

    private static LabAccession accessioned() {
        return new LabAccession(SPECIMEN, 1, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.ACCESSIONED, null, null, null, null, null, null, null, null, null);
    }

    private static LabAccession collected() {
        return new LabAccession(SPECIMEN, 2, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.COLLECTED, "BLOOD", "ARM", "collector-a",
                "2026-11-20T09:00:00Z", null, null, null, null, null);
    }

    private static LabAccession rejected() {
        return new LabAccession(SPECIMEN, 3, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.REJECTED, "BLOOD", "ARM", "collector-a",
                "2026-11-20T09:00:00Z", "2026-11-20T10:00:00Z", "BAD", "clotted", "lab-a", null);
    }

    // --- null/empty input validation (before transaction) ---

    @Test
    void accessionRejectsNullAccessionNoBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(null, ISSUER, PATIENT, ORDER_REF)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_ACCESSION", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void accessionRejectsEmptyAccessionNoBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest("", ISSUER, PATIENT, ORDER_REF)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_ACCESSION", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void accessionRejectsNullPatientIdBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, null, ORDER_REF)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_PATIENT", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void accessionRejectsEmptyPatientIdBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, "", ORDER_REF)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_PATIENT", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void collectRejectsNullCollectorBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", null, "2026-11-20T09:00:00Z", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_COLLECTOR", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void collectRejectsEmptyCollectorBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", "", "2026-11-20T09:00:00Z", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_COLLECTOR", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void rejectRejectsNullReasonBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.reject(SPECIMEN, new RejectRequest(null, "lab-a", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_REASON", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void rejectRejectsEmptyReasonBeforeTransaction() {
        ApiException ex = assertThrows(ApiException.class,
                () -> service.reject(SPECIMEN, new RejectRequest("", "lab-a", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_REASON", ex.code());
        verify(transactions, never()).execute(any());
    }

    // --- maximum-length accepted boundaries ---

    @Test
    void accessionAcceptsMaxLengthAccessionNoAndSourceOrderRef() {
        String maxAccession = "A".repeat(64);
        String maxOrderRef = "B".repeat(128);
        authorizeAsCollector();
        when(repository.accessionExists(ISSUER, maxAccession)).thenReturn(false);
        when(repository.patientExists(PATIENT)).thenReturn(true);
        when(repository.insert(eq(ORG), anyString(), eq(maxAccession), eq(ISSUER), eq(PATIENT),
                eq(maxOrderRef), eq(AccessionState.ACCESSIONED), isNull())).thenReturn(1);
        LabAccession created = new LabAccession(SPECIMEN, 1, maxAccession, ISSUER, PATIENT, maxOrderRef,
                AccessionState.ACCESSIONED, null, null, null, null, null, null, null, null, null);
        when(repository.findById(anyString())).thenReturn(Optional.of(created));

        LabAccession result = service.accession(new AccessionRequest(maxAccession, ISSUER, PATIENT, maxOrderRef));

        assertEquals(maxAccession, result.accessionNo());
        assertEquals(maxOrderRef, result.sourceOrderRef());
    }

    @Test
    void collectAcceptsMaxLengthCollectorAndArabicText() {
        // 200 chars total, includes Arabic letters (\\p{L}) and allowed punctuation/digits.
        String maxCollector = "عيادة".repeat(40); // 200 Arabic letters
        authorizeAsCollector();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(1), eq(AccessionState.COLLECTED),
                eq("BLOOD"), eq("ARM"), eq(maxCollector), eq("2026-11-20T09:00:00Z"),
                isNull(), isNull(), isNull(), isNull())).thenReturn(1);
        LabAccession updated = new LabAccession(SPECIMEN, 2, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.COLLECTED, "BLOOD", "ARM", maxCollector,
                "2026-11-20T09:00:00Z", null, null, null, null, null);
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()), Optional.of(updated));

        LabAccession result = service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                "BLOOD", "ARM", maxCollector, "2026-11-20T09:00:00Z", 1));

        assertEquals(maxCollector, result.collector());
    }

    @Test
    void rejectAcceptsMaxLengthArabicReasonAndNotification() {
        String maxReason = "س".repeat(200); // 200 Arabic letters
        String maxNotification = "تنبيه".repeat(40); // 200 Arabic letters
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(2), eq(AccessionState.REJECTED),
                eq("BLOOD"), eq("ARM"), eq("collector-a"), eq("2026-11-20T09:00:00Z"),
                isNull(), isNull(), eq(maxReason), eq(maxNotification))).thenReturn(1);
        LabAccession updated = new LabAccession(SPECIMEN, 3, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.REJECTED, "BLOOD", "ARM", "collector-a",
                "2026-11-20T09:00:00Z", null, null, maxReason, maxNotification, null);
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()), Optional.of(updated));

        LabAccession result = service.reject(SPECIMEN, new RejectRequest(maxReason, maxNotification, 2));

        assertEquals(maxReason, result.rejectionReason());
        assertEquals(maxNotification, result.rejectionNotification());
    }

    // --- Arabic text accepted, RTL mark / emoji rejected (TEXT boundary) ---

    @Test
    void collectAcceptsArabicCollectorText() {
        String arabicCollector = "جامع العينة";
        authorizeAsCollector();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(1), eq(AccessionState.COLLECTED),
                eq("BLOOD"), eq("ARM"), eq(arabicCollector), eq("2026-11-20T09:00:00Z"),
                isNull(), isNull(), isNull(), isNull())).thenReturn(1);
        LabAccession updated = new LabAccession(SPECIMEN, 2, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.COLLECTED, "BLOOD", "ARM", arabicCollector,
                "2026-11-20T09:00:00Z", null, null, null, null, null);
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()), Optional.of(updated));

        LabAccession result = service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                "BLOOD", "ARM", arabicCollector, "2026-11-20T09:00:00Z", 1));

        assertEquals(arabicCollector, result.collector());
    }

    @Test
    void collectRejectsRtlMarkInCollector() {
        // U+200F RIGHT-TO-LEFT MARK is not allowed by TEXT allowlist.
        String rtlCollector = "ab\u200Fcd";
        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", rtlCollector, "2026-11-20T09:00:00Z", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_COLLECTOR", ex.code());
        verify(transactions, never()).execute(any());
    }

    @Test
    void collectRejectsEmojiInCollector() {
        String emojiCollector = "collector😀";
        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", emojiCollector, "2026-11-20T09:00:00Z", 1)));
        assertEquals(422, ex.status());
        assertEquals("INVALID_COLLECTOR", ex.code());
        verify(transactions, never()).execute(any());
    }

    // --- wrong role / inactive membership (ARC-02, LAB-01) ---

    @Test
    void accessionDeniedForWrongRoleIsForbiddenAuditedAndNoMutation() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, PATIENT, ORDER_REF)));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_CREATE",
                "ACCESSION", "LAB", ACCESSION_NO, "DENIED");
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    @Test
    void getDeniedForWrongRoleIsForbiddenAuditedWithoutRead() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException ex = assertThrows(ApiException.class, () -> service.get(SPECIMEN));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_READ",
                "ACCESSION", "LAB", SPECIMEN, "DENIED");
        verify(repository, never()).findById(anyString());
        verify(repository, never()).history(anyString());
    }

    @Test
    void collectDeniedForWrongRoleIsForbiddenAuditedAndNoMutation() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", "collector-a", "2026-11-20T09:00:00Z", 1)));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_SPECIMEN_COLLECT",
                "ACCESSION", "LAB", SPECIMEN, "DENIED");
        verify(repository, never()).findById(anyString());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    @Test
    void inactiveMembershipIsForbiddenAndAudited() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, PATIENT, ORDER_REF)));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_CREATE",
                "ACCESSION", "LAB", ACCESSION_NO, "DENIED");
        verify(repository, never()).activeRoles(anyString());
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
    }

    // --- cross-tenant / missing resource concealment (ARC-02) ---

    @Test
    void getConcealsMissingOrCrossTenantAccessionAsNotFound() {
        authorizeAsCollector();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.get(SPECIMEN));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_READ",
                "ACCESSION", "LAB", SPECIMEN, "NOT_FOUND");
    }

    @Test
    void accessionConcealsMissingPatientAsNotFound() {
        authorizeAsCollector();
        when(repository.accessionExists(ISSUER, ACCESSION_NO)).thenReturn(false);
        when(repository.patientExists(PATIENT)).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, PATIENT, ORDER_REF)));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_CREATE",
                "ACCESSION", "LAB", ACCESSION_NO, "NOT_FOUND");
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
    }

    // --- stale version (LAB-01 optimistic concurrency) ---

    @Test
    void collectRejectsStaleVersionMismatch() {
        authorizeAsCollector();
        // Current version is 1 but caller presents expectedVersion 2.
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", "collector-a", "2026-11-20T09:00:00Z", 2)));

        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    @Test
    void rejectRejectsStaleVersionMismatch() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.reject(SPECIMEN, new RejectRequest("clotted", "lab-a", 1)));

        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
    }

    @Test
    void rejectReportsStaleVersionWhenCompareAndSetUpdateReturnsZero() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(2), eq(AccessionState.REJECTED),
                eq("BLOOD"), eq("ARM"), eq("collector-a"), eq("2026-11-20T09:00:00Z"),
                isNull(), isNull(), eq("clotted"), eq("lab-a"))).thenReturn(0);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.reject(SPECIMEN, new RejectRequest("clotted", "lab-a", 2)));

        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    // --- duplicate sent twice / concurrent race (mapped to existing service behavior) ---

    @Test
    void duplicateAccessionNumberIsConflictAndAudited() {
        authorizeAsCollector();
        when(repository.accessionExists(ISSUER, ACCESSION_NO)).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, PATIENT, ORDER_REF)));

        assertEquals(409, ex.status());
        assertEquals("CONFLICT", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_CREATE",
                "ACCESSION", "LAB", ACCESSION_NO, "CONFLICT");
        verify(repository, never()).patientExists(anyString());
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
    }

    @Test
    void concurrentDuplicateInsertRaceIsConflictAndAudited() {
        authorizeAsCollector();
        when(repository.accessionExists(ISSUER, ACCESSION_NO)).thenReturn(false);
        when(repository.patientExists(PATIENT)).thenReturn(true);
        when(repository.insert(eq(ORG), anyString(), eq(ACCESSION_NO), eq(ISSUER), eq(PATIENT),
                eq(ORDER_REF), eq(AccessionState.ACCESSIONED), isNull()))
                .thenThrow(new DuplicateKeyException("duplicate accession"));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.accession(new AccessionRequest(ACCESSION_NO, ISSUER, PATIENT, ORDER_REF)));

        assertEquals(409, ex.status());
        assertEquals("CONFLICT", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_ACCESSION_CREATE",
                "ACCESSION", "LAB", ACCESSION_NO, "CONFLICT");
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    // --- dates: midnight and DST/offset instant accepted as parsed (LAB-01) ---

    @Test
    void collectAcceptsMidnightUtcInstant() {
        String midnight = "2026-11-20T00:00:00Z";
        authorizeAsCollector();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(1), eq(AccessionState.COLLECTED),
                eq("BLOOD"), eq("ARM"), eq("collector-a"), eq(midnight),
                isNull(), isNull(), isNull(), isNull())).thenReturn(1);
        LabAccession updated = new LabAccession(SPECIMEN, 2, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.COLLECTED, "BLOOD", "ARM", "collector-a", midnight,
                null, null, null, null, null);
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()), Optional.of(updated));

        LabAccession result = service.collect(SPECIMEN, new CollectRequest(PATIENT, ACCESSION_NO, ISSUER,
                "BLOOD", "ARM", "collector-a", midnight, 1));

        assertEquals(midnight, result.collectedAt());
    }

    @Test
    void receiveAcceptsOffsetDstZoneInstantAsParsed() {
        // Offset instant (DST spring-forward zone +02:00) is accepted by Instant.parse and stored as canonical UTC.
        String offsetInstant = "2026-03-29T01:30:00+02:00";
        String canonicalUtc = Instant.parse(offsetInstant).toString();
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(2), eq(AccessionState.RECEIVED),
                eq("BLOOD"), eq("ARM"), eq("collector-a"), eq("2026-11-20T09:00:00Z"),
                eq(canonicalUtc), eq("OK"), isNull(), isNull())).thenReturn(1);
        LabAccession updated = new LabAccession(SPECIMEN, 3, ACCESSION_NO, ISSUER, PATIENT, ORDER_REF,
                AccessionState.RECEIVED, "BLOOD", "ARM", "collector-a",
                "2026-11-20T09:00:00Z", canonicalUtc, "OK", null, null, null);
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()), Optional.of(updated));

        LabAccession result = service.receive(SPECIMEN, new ReceiveRequest(PATIENT, ACCESSION_NO, ISSUER,
                "OK", offsetInstant, 2));

        assertEquals(canonicalUtc, result.receivedAt());
    }

    // --- patient/accession mismatch (LAB-01 identity check) ---

    @Test
    void collectRejectsPatientAccessionMismatch() {
        authorizeAsCollector();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(accessioned()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.collect(SPECIMEN, new CollectRequest(OTHER_PATIENT, ACCESSION_NO, ISSUER,
                        "BLOOD", "ARM", "collector-a", "2026-11-20T09:00:00Z", 1)));

        assertEquals(422, ex.status());
        assertEquals("PATIENT_ACCESSION_MISMATCH", ex.code());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    @Test
    void receiveRejectsPatientAccessionMismatch() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.receive(SPECIMEN, new ReceiveRequest(OTHER_PATIENT, ACCESSION_NO, ISSUER,
                        "OK", "2026-11-20T10:00:00Z", 2)));

        assertEquals(422, ex.status());
        assertEquals("PATIENT_ACCESSION_MISMATCH", ex.code());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    // --- recollect edge cases (LAB-01) ---

    @Test
    void recollectDeniedForWrongRoleIsForbiddenAuditedAndNoMutation() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("lab_collector"));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 3)));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_SPECIMEN_RECOLLECT",
                "ACCESSION", "LAB", SPECIMEN, "DENIED");
        verify(repository, never()).findById(anyString());
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
    }

    @Test
    void recollectRejectsStaleExpectedVersion() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(rejected()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 2)));

        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
    }

    @Test
    void recollectRejectsNonRejectedStateAsInvalidTransition() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(collected()));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 2)));

        assertEquals(409, ex.status());
        assertEquals("INVALID_TRANSITION", ex.code());
        verify(repository, never()).accessionExists(anyString(), anyString());
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
    }

    @Test
    void recollectDuplicateAccessionNumberIsConflictAndAudited() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(rejected()));
        when(repository.accessionExists(ISSUER, "ACC-NEW-001")).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 3)));

        assertEquals(409, ex.status());
        assertEquals("CONFLICT", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_SPECIMEN_RECOLLECT",
                "ACCESSION", "LAB", SPECIMEN, "CONFLICT");
        verify(repository, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), any());
    }

    @Test
    void recollectConcurrentDuplicateInsertRaceIsConflictAndAudited() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(rejected()));
        when(repository.accessionExists(ISSUER, "ACC-NEW-001")).thenReturn(false);
        when(repository.insert(eq(ORG), anyString(), eq("ACC-NEW-001"), eq(ISSUER), eq(PATIENT),
                eq(ORDER_REF), eq(AccessionState.ACCESSIONED), eq(SPECIMEN)))
                .thenThrow(new DuplicateKeyException("duplicate accession"));

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 3)));

        assertEquals(409, ex.status());
        assertEquals("CONFLICT", ex.code());
        verify(audit).append(TenantContext.current(), "LAB_ACCESSION", "LAB_SPECIMEN_RECOLLECT",
                "ACCESSION", "LAB", SPECIMEN, "CONFLICT");
        verify(repository, never()).update(anyString(), anyString(), anyInt(), any(), anyString(),
                anyString(), anyString(), anyString(), any(), any(), any(), any());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }

    @Test
    void recollectReportsStaleVersionWhenCompareAndSetUpdateReturnsZero() {
        authorizeAsVerifier();
        when(repository.findById(SPECIMEN)).thenReturn(Optional.of(rejected()));
        when(repository.accessionExists(ISSUER, "ACC-NEW-001")).thenReturn(false);
        when(repository.insert(eq(ORG), anyString(), eq("ACC-NEW-001"), eq(ISSUER), eq(PATIENT),
                eq(ORDER_REF), eq(AccessionState.ACCESSIONED), eq(SPECIMEN))).thenReturn(1);
        when(repository.update(eq(ORG), eq(SPECIMEN), eq(3), eq(AccessionState.RECOLLECTED),
                eq("BLOOD"), eq("ARM"), eq("collector-a"), eq("2026-11-20T09:00:00Z"),
                eq("2026-11-20T10:00:00Z"), eq("BAD"), eq("clotted"), eq("lab-a"))).thenReturn(0);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.recollect(SPECIMEN, new RecollectRequest("ACC-NEW-001", ISSUER, 3)));

        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), any(), any(), any(), any());
    }
}
