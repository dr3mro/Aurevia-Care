package com.aurevia.patient.consolidation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.patient.Patient;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link ConsolidationService} validation, authorization and
 * tenant-concealment behavior (START-125, ARC-02). Assertions pin current service behavior only.
 *
 * <p>Not expressible at this seam (documented in notes, no fake tests): idempotency-key
 * replay/concurrency (service has no idempotency key parameter/store) and midnight/DST/facility
 * time-zone cases (service has no date/time inputs).</p>
 */
class ConsolidationServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String SURVIVOR = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String DUPLICATE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String REVIEW = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String REVIEWER_A = "reviewer-a";
    private static final String REVIEWER_B = "reviewer-b";
    private static final String ADMIN = "tenant-admin-a";

    private DuplicateRepository repository;
    private ConsolidationService service;

    @BeforeEach
    void setUp() {
        repository = mock(DuplicateRepository.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        service = new ConsolidationService(repository, new DuplicatePolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        when(repository.effectivePatientId(anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        TenantContext.set(new TenantContext(ORG, REVIEWER_B, "IDENTITY_ADMIN", "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void bind(String subject) {
        TenantContext.set(new TenantContext(ORG, subject, "IDENTITY_ADMIN", "corr-edge"));
    }

    private void authorized(String subject, String... roles) {
        when(repository.hasActiveMembership(subject)).thenReturn(true);
        when(repository.activeRoles(subject)).thenReturn(List.of(roles));
    }

    private List<String> validConfirmation() {
        return List.of("MRN-1@CLINIC-A", "MRN-2@CLINIC-B");
    }

    private Patient survivor() {
        return new Patient(SURVIVOR, 1, "MRN-1", "CLINIC-A", "Amina Khan", "amina khan",
                "1988-03-03", null, "en", "{}", "[]", "[]");
    }

    private Patient duplicate() {
        return new Patient(DUPLICATE, 2, "MRN-2", "CLINIC-B", "Amina  Khan", "amina khan",
                null, "not_disclosed", "ar", "{\"phone\":\"x\"}", "[{\"type\":\"MRN\"}]", "[]");
    }

    private DuplicateReview openReview() {
        return new DuplicateReview(REVIEW, SURVIVOR, DUPLICATE, REVIEWER_A, 1, "OPEN");
    }

    private void stubConsolidationReady() {
        bind(REVIEWER_B);
        authorized(REVIEWER_B, "tenant_admin");
        when(repository.findReviewById(REVIEW)).thenReturn(Optional.of(openReview()));
        when(repository.findCurrentConsolidation(REVIEW)).thenReturn(Optional.empty());
        when(repository.findPatient(SURVIVOR)).thenReturn(Optional.of(survivor()));
        when(repository.findPatient(DUPLICATE)).thenReturn(Optional.of(duplicate()));
        when(repository.lockPair(SURVIVOR, DUPLICATE)).thenReturn(2);
        when(repository.hasUnresolvedBlockers(DUPLICATE)).thenReturn(0);
    }

    private void stubCorrectReady() {
        bind(ADMIN);
        authorized(ADMIN, "tenant_admin");
        Consolidation done = new Consolidation("cons-1", REVIEW, SURVIVOR, DUPLICATE, 1,
                "CONSOLIDATED", REVIEWER_B, REVIEWER_A, "duplicate", null);
        when(repository.findCurrentConsolidation(REVIEW)).thenReturn(Optional.of(done));
        when(repository.findPatient(DUPLICATE)).thenReturn(Optional.of(duplicate()));
        when(repository.lockPair(SURVIVOR, DUPLICATE)).thenReturn(2);
    }

    @Test
    void consolidateRejectsEmptyReason() {
        // Empty string is invalid (pattern requires 3-200 chars); validation happens before transaction.
        ApiException ex = assertThrows(ApiException.class,
                () -> service.consolidate(REVIEW, 2, "", validConfirmation(), null));
        assertEquals(422, ex.status());
        assertEquals("INVALID_REASON", ex.code());
    }

    @Test
    void correctRejectsEmptyReason() {
        ApiException ex = assertThrows(ApiException.class, () -> service.correct(REVIEW, 1, ""));
        assertEquals(422, ex.status());
        assertEquals("INVALID_REASON", ex.code());
    }

    @Test
    void consolidateRejectsNonAsciiReason() {
        // Reason allows only bounded ASCII [A-Za-z0-9 _.:'-]; Arabic/RTL mark/emoji are rejected.
        for (String reason : List.of("سبب دمج", "ab\u200Fcd", "ab😀cd")) {
            ApiException ex = assertThrows(ApiException.class,
                    () -> service.consolidate(REVIEW, 2, reason, validConfirmation(), null),
                    "reason should be rejected: " + reason);
            assertEquals(422, ex.status());
            assertEquals("INVALID_REASON", ex.code());
        }
    }

    @Test
    void correctRejectsNonAsciiReason() {
        for (String reason : List.of("سبب دمج", "ab\u200Fcd", "ab😀cd")) {
            ApiException ex = assertThrows(ApiException.class,
                    () -> service.correct(REVIEW, 1, reason),
                    "reason should be rejected: " + reason);
            assertEquals(422, ex.status());
            assertEquals("INVALID_REASON", ex.code());
        }
    }

    @Test
    void consolidateAcceptsMaxLengthReasonBoundary() {
        String maxReason = "a".repeat(200);
        stubConsolidationReady();
        when(repository.newId()).thenReturn("assoc-max", "cons-max");

        Consolidation result = service.consolidate(REVIEW, 2, maxReason, validConfirmation(), null);

        assertEquals("CONSOLIDATED", result.status());
        assertEquals(maxReason, result.reason());
        verify(repository).insertAssociation(eq("assoc-max"), eq(ORG), eq(DUPLICATE), eq(2), eq(SURVIVOR),
                eq("ACTIVE"), anyString(), anyString(), anyString(), anyString(), eq(maxReason));
        verify(repository).insertConsolidation(eq("cons-max"), eq(ORG), eq(REVIEW), eq("assoc-max"), eq(SURVIVOR),
                eq(DUPLICATE), eq("CONSOLIDATED"), eq(REVIEWER_B), eq(REVIEWER_A), eq(maxReason), eq(null));
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATE", REVIEW, "SUCCESS");
    }

    @Test
    void correctAcceptsMaxLengthReasonBoundary() {
        String maxReason = "b".repeat(200);
        stubCorrectReady();
        when(repository.newId()).thenReturn("assoc-maxc", "cons-maxc");
        when(repository.insertAssociation(eq("assoc-maxc"), eq(ORG), eq(DUPLICATE), eq(2), eq(SURVIVOR),
                eq("REVERSED"), anyString(), anyString(), anyString(), anyString(), eq(maxReason))).thenReturn(1);
        when(repository.insertConsolidation(eq("cons-maxc"), eq(ORG), eq(REVIEW), eq("assoc-maxc"), eq(SURVIVOR),
                eq(DUPLICATE), eq("CORRECTED"), eq(ADMIN), eq(REVIEWER_B), eq("duplicate"), eq(maxReason)))
                .thenReturn(1);

        Consolidation result = service.correct(REVIEW, 1, maxReason);

        assertEquals("CORRECTED", result.status());
        assertEquals(maxReason, result.correctionReason());
        verify(repository).insertAssociation(eq("assoc-maxc"), eq(ORG), eq(DUPLICATE), eq(2), eq(SURVIVOR),
                eq("REVERSED"), anyString(), anyString(), anyString(), anyString(), eq(maxReason));
        verify(repository).insertConsolidation(eq("cons-maxc"), eq(ORG), eq(REVIEW), eq("assoc-maxc"), eq(SURVIVOR),
                eq(DUPLICATE), eq("CORRECTED"), eq(ADMIN), eq(REVIEWER_B), eq("duplicate"), eq(maxReason));
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATION_CORRECT", REVIEW, "SUCCESS");
    }

    @Test
    void consolidateAcceptsMaxLengthAlternateProcessBoundary() {
        // 32 lowercase chars is the max accepted by [a-z_]{2,32}; no confirmed identifiers.
        String alternateProcess = "a".repeat(32);
        stubConsolidationReady();
        when(repository.newId()).thenReturn("assoc-alt", "cons-alt");

        Consolidation result = service.consolidate(REVIEW, 2, "reason", null, alternateProcess);

        assertEquals("CONSOLIDATED", result.status());
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATION_IDENTIFIER_CONFIRM",
                REVIEW, "ALTERNATE:" + alternateProcess);
    }

    @Test
    void consolidateRejectsNonAsciiAlternateProcess() {
        // Non-blank, non-ASCII alternate process must hit pattern validation (not conflicting-confirmation).
        stubConsolidationReady();
        for (String alternate : List.of("ab😀cd", "سجل", "ab\u200Fcd")) {
            ApiException ex = assertThrows(ApiException.class,
                    () -> service.consolidate(REVIEW, 2, "reason", null, alternate),
                    "alternate process should be rejected: " + alternate);
            assertEquals(422, ex.status());
            assertEquals("INVALID_ALTERNATE_PROCESS", ex.code());
        }
        verify(repository, never()).insertAssociation(anyString(), anyString(), anyString(), anyInt(),
                anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
        verify(repository, never()).insertConsolidation(anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void openDeniesWhenMembershipMissing() {
        bind(REVIEWER_A);
        when(repository.hasActiveMembership(REVIEWER_A)).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class, () -> service.open(SURVIVOR, DUPLICATE));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "DUPLICATE_REVIEW_OPEN", DUPLICATE, "DENIED");
        verify(repository, never()).insertReview(anyString(), anyString(), anyString(), anyString());
        verify(repository, never()).findPatient(anyString());
    }

    @Test
    void correctDeniesWhenMembershipMissing() {
        bind(ADMIN);
        when(repository.hasActiveMembership(ADMIN)).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class, () -> service.correct(REVIEW, 1, "reason"));

        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATION_CORRECT", REVIEW, "DENIED");
        verify(repository, never()).findCurrentConsolidation(anyString());
        verify(repository, never()).insertAssociation(anyString(), anyString(), anyString(), anyInt(),
                anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void reviewCrossTenantIdentifierConcealedAsNotFound() {
        // Repo returns empty for an identifier outside the active tenant (RLS-concealed seam) => generic 404.
        bind(REVIEWER_A);
        authorized(REVIEWER_A, "tenant_admin");
        when(repository.findPatient(SURVIVOR)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.review(SURVIVOR, DUPLICATE));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("patient not found", ex.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "DUPLICATE_REVIEW", DUPLICATE, "NOT_FOUND");
    }

    @Test
    void openCrossTenantIdentifierConcealedAsNotFound() {
        bind(REVIEWER_A);
        authorized(REVIEWER_A, "tenant_admin");
        when(repository.findPatient(SURVIVOR)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.open(SURVIVOR, DUPLICATE));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("patient not found", ex.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "DUPLICATE_REVIEW_OPEN", DUPLICATE, "NOT_FOUND");
        verify(repository, never()).insertReview(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void consolidateCrossTenantReviewConcealedAsNotFound() {
        bind(REVIEWER_B);
        authorized(REVIEWER_B, "tenant_admin");
        when(repository.findReviewById(REVIEW)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class,
                () -> service.consolidate(REVIEW, 2, "reason", validConfirmation(), null));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("review not found", ex.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATE", REVIEW, "NOT_FOUND");
        verify(repository, never()).lockPair(anyString(), anyString());
    }

    @Test
    void correctCrossTenantConsolidationConcealedAsNotFound() {
        bind(ADMIN);
        authorized(ADMIN, "tenant_admin");
        when(repository.findCurrentConsolidation(REVIEW)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.correct(REVIEW, 1, "reason"));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("consolidation not found", ex.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "CONSOLIDATION_CORRECT", REVIEW, "NOT_FOUND");
        verify(repository, never()).lockPair(anyString(), anyString());
    }

    @Test
    void openRejectsNullSurvivorId() {
        // Null ID is malformed input; validation happens before transaction.
        ApiException ex = assertThrows(ApiException.class, () -> service.open(null, DUPLICATE));
        assertEquals(422, ex.status());
        assertEquals("INVALID_SURVIVOR", ex.code());
    }

    @Test
    void correctRejectsNullReviewId() {
        ApiException ex = assertThrows(ApiException.class, () -> service.correct(null, 1, "reason"));
        assertEquals(422, ex.status());
        assertEquals("INVALID_REVIEW", ex.code());
    }
}
