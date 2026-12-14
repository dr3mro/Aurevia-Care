package com.aurevia.patient;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.patient.consolidation.Consolidation;
import com.aurevia.patient.consolidation.ConsolidationService;
import com.aurevia.patient.consolidation.DuplicatePolicy;
import com.aurevia.patient.consolidation.DuplicateRepository;
import com.aurevia.patient.consolidation.DuplicateReview;
import com.aurevia.patient.identity.IdentityActionPolicy;
import com.aurevia.patient.identity.IdentityProofingRepository;
import com.aurevia.patient.identity.IdentityProofingService;
import com.aurevia.patient.identity.PatientAccount;
import com.aurevia.tenant.TenantContext;

/**
 * Negative-path and tenant-scope characterization for the patient domain services.
 *
 * <p>Only behaviour that exists today is asserted. No production code, existing
 * test, contract or migration is changed, and every identifier is synthetic.</p>
 *
 * <p>Coverage: missing, over-long and malformed input; callers with the wrong role;
 * an identifier absent in the active tenant that must look like a generic not-found;
 * stale optimistic-lock versions; and a repeated domain natural key. A mocked
 * repository cannot prove row-level security, so no RLS claim is made here: the
 * real two-tenant PostgreSQL clause tests own the ARC-02 isolation evidence.</p>
 */
class PatientNegativePathsTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "reception-a";
    private static final String ABSENT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String SURVIVOR = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String DUPLICATE = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String REVIEW = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    private static final String PATIENT_SUBJECT = "patient-a";
    private static final String CHART = "ffffffff-ffff-ffff-ffff-ffffffffffff";

    private PatientRepository repository;
    private IdentityProofingRepository identity;
    private DuplicateRepository duplicates;
    private TransactionTemplate transactions;
    private PatientService patients;

    @BeforeEach
    void setUp() {
        repository = mock(PatientRepository.class);
        identity = mock(IdentityProofingRepository.class);
        duplicates = mock(DuplicateRepository.class);
        transactions = mock(TransactionTemplate.class);
        // The domain services append audits inside a guarded transaction; run the
        // callback directly so each failure path can be asserted without a database.
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        patients = new PatientService(repository, new ActionPolicy(), transactions);
        TenantContext.set(new TenantContext(ORG, ACTOR, PatientRepository.PURPOSE, "corr-neg"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static ApiException failure(Executable call) {
        return assertThrows(ApiException.class, call);
    }

    private static ApiException invalid(Executable call) {
        ApiException ex = failure(call);
        assertEquals(422, ex.status());
        return ex;
    }

    private void authorizePatientsWith(String role) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(role));
    }

    private void authorizePatients() {
        authorizePatientsWith("reception");
    }

    private void authorizeIdentityWith(String role) {
        when(identity.hasActiveMembership(ACTOR)).thenReturn(true);
        when(identity.activeRoles(ACTOR)).thenReturn(List.of(role));
    }

    private void authorizeDuplicatesWith(String role) {
        when(duplicates.hasActiveMembership(ACTOR)).thenReturn(true);
        when(duplicates.activeRoles(ACTOR)).thenReturn(List.of(role));
    }

    private IdentityProofingService identityService() {
        return new IdentityProofingService(identity, new IdentityActionPolicy(), transactions);
    }

    private ConsolidationService consolidationService() {
        return new ConsolidationService(duplicates, new DuplicatePolicy(), transactions);
    }

    private static Patient patient() {
        return new Patient("id-1", 1, "MRN-1", "CLINIC-A", "José Álvarez", "jose alvarez",
                "1990-05-20", null, "en", "{}", "[]", "[]");
    }

    private static Patient survivor() {
        return new Patient(SURVIVOR, 1, "MRN-S", "CLINIC-A", "A Patient", "a patient",
                "1990-01-01", null, "en", "{}", "[]", "[]");
    }

    private static Patient duplicatePatient(int version) {
        return new Patient(DUPLICATE, version, "MRN-D", "CLINIC-A", "B Patient", "b patient",
                "1990-01-01", null, "en", "{}", "[]", "[]");
    }

    // ── input validation: missing, too long, malformed ────────────────────────

    @Test
    void registerRejectsMissingMalformedAndOversizedInput() {
        assertEquals("INVALID_NAME",
                invalid(() -> patients.register(null, "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_NAME",
                invalid(() -> patients.register("X", "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_NAME",
                invalid(() -> patients.register("a".repeat(121), "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN",
                invalid(() -> patients.register("Valid Name", null, "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN",
                invalid(() -> patients.register("Valid Name", "bad mrn", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN",
                invalid(() -> patients.register("Valid Name", "M".repeat(65), "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER",
                invalid(() -> patients.register("Valid Name", "MRN-1", null, "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER",
                invalid(() -> patients.register("Valid Name", "MRN-1", "bad issuer!", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER",
                invalid(() -> patients.register("Valid Name", "MRN-1", "C".repeat(33), "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB",
                invalid(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A", null, null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB",
                invalid(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A", "  ", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB",
                invalid(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A", null, "BAD-REASON!", "en", null, null, null)).code());
        assertEquals("INVALID_DOB",
                invalid(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A", "1990-01-01", "known", "en", null, null, null)).code());
        assertEquals("INVALID_DOB",
                invalid(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A", "not-a-date", null, "en", null, null, null)).code());
        // All of these are rejected before authorization, so no repository is contacted.
        verify(repository, never()).hasActiveMembership(anyString());
    }

    @Test
    void getRejectsMalformedId() {
        // The id rule is the broad bounded identifier pattern, not a UUID rule:
        // "not-a-uuid" is valid here, so use an illegal character and an over-long value.
        assertEquals("INVALID_ID", invalid(() -> patients.get(null)).code());
        assertEquals("INVALID_ID", invalid(() -> patients.get("bad id")).code());
        assertEquals("INVALID_ID", invalid(() -> patients.get("i".repeat(65))).code());
        verify(repository, never()).findById(anyString());
    }

    @Test
    void searchRejectsMissingAndOversizedName() {
        assertEquals("INVALID_NAME", invalid(() -> patients.search(null)).code());
        assertEquals("INVALID_NAME", invalid(() -> patients.search("X")).code());
        assertEquals("INVALID_NAME", invalid(() -> patients.search("n".repeat(121))).code());
        verify(repository, never()).search(anyString());
    }

    @Test
    void enrollRejectsMissingAndOversizedFields() {
        IdentityProofingService service = identityService();
        assertEquals("INVALID_SUBJECT", invalid(() -> service.enroll(null, "Patient A")).code());
        assertEquals("INVALID_SUBJECT", invalid(() -> service.enroll("X", "Patient A")).code());
        assertEquals("INVALID_NAME", invalid(() -> service.enroll(PATIENT_SUBJECT, "x".repeat(121))).code());
        verify(identity, never()).accountExists(anyString());
    }

    @Test
    void issueInvitationRejectsMalformedChartAndOutOfRangeTtl() {
        IdentityProofingService service = identityService();
        assertEquals("INVALID_CHART_ID",
                invalid(() -> service.issueInvitation(PATIENT_SUBJECT, "not-a-uuid", "LINK", 600)).code());
        assertEquals("INVALID_PURPOSE",
                invalid(() -> service.issueInvitation(PATIENT_SUBJECT, CHART, "UNKNOWN", 600)).code());
        assertEquals("INVALID_TTL",
                invalid(() -> service.issueInvitation(PATIENT_SUBJECT, CHART, "LINK", 59)).code());
        assertEquals("INVALID_TTL",
                invalid(() -> service.issueInvitation(PATIENT_SUBJECT, CHART, "LINK", 86_405)).code());
        verify(identity, never()).hasActiveMembership(anyString());
    }

    @Test
    void reviewRejectsMalformedPair() {
        ConsolidationService service = consolidationService();
        assertEquals("INVALID_SURVIVOR", invalid(() -> service.review("not-a-uuid", DUPLICATE)).code());
        assertEquals("INVALID_DUPLICATE", invalid(() -> service.review(SURVIVOR, "not-a-uuid")).code());
        assertEquals("INVALID_PAIR", invalid(() -> service.review(SURVIVOR, SURVIVOR)).code());
        verify(duplicates, never()).hasActiveMembership(anyString());
    }

    @Test
    void consolidateRejectsTooLongReason() {
        ConsolidationService service = consolidationService();
        assertEquals("INVALID_REASON", invalid(() -> service.consolidate(REVIEW, 1, "x", List.of(), null)).code());
        assertEquals("INVALID_REASON",
                invalid(() -> service.consolidate(REVIEW, 1, "r".repeat(201), List.of(), null)).code());
        verify(duplicates, never()).findReviewById(anyString());
    }

    // ── wrong role: 403 with a DENIED audit and no write ──────────────────────

    @Test
    void registerWrongRoleIsForbidden() {
        authorizePatientsWith("privacy_auditor");
        ApiException ex = failure(() -> patients.register("Valid Name", "MRN-1", "CLINIC-A",
                "1990-01-01", null, "en", null, null, null));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_REGISTER", "MRN-1", "DENIED");
        verify(repository, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any());
    }

    @Test
    void getWrongRoleIsForbidden() {
        authorizePatientsWith("clinician");
        ApiException ex = failure(() -> patients.get(ABSENT_ID));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", ABSENT_ID, "DENIED");
        verify(repository, never()).findById(anyString());
    }

    @Test
    void enrollWrongRoleIsForbidden() {
        authorizeIdentityWith("clinician");
        ApiException ex = failure(() -> identityService().enroll(PATIENT_SUBJECT, "Patient A"));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(identity).appendAudit(TenantContext.current(), "ACCOUNT_ENROLL", PATIENT_SUBJECT, "DENIED");
        verify(identity, never()).insertAccount(any(), any(), any(), any());
    }

    @Test
    void worklistWrongRoleIsForbidden() {
        authorizeDuplicatesWith("reception");
        ApiException ex = failure(() -> consolidationService().worklist());
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(duplicates).appendAudit(TenantContext.current(), "DUPLICATE_WORKLIST", "LIST", "DENIED");
        verify(duplicates, never()).likelyPairs();
    }

    // ── identifier absent in the active tenant: generic NOT_FOUND ─────────────

    @Test
    void getAbsentIdentifierMapsToGenericNotFound() {
        authorizePatients();
        when(repository.findById(ABSENT_ID)).thenReturn(Optional.empty());
        ApiException ex = failure(() -> patients.get(ABSENT_ID));
        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("patient not found", ex.getMessage());
        assertFalse(ex.getMessage().contains("MRN"));
        assertFalse(ex.getMessage().contains("CLINIC"));
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", ABSENT_ID, "NOT_FOUND");
        verify(repository, never()).likelyDuplicates(anyString(), anyString(), anyString());
    }

    // ── stale version: 412 with a STALE audit and no append ───────────────────

    @Test
    void consolidateStaleVersionIsRejected() {
        ConsolidationService service = consolidationService();
        authorizeDuplicatesWith("tenant_admin");
        DuplicateReview review = new DuplicateReview(REVIEW, SURVIVOR, DUPLICATE, "opener-a", 1, "OPEN");
        when(duplicates.findReviewById(REVIEW)).thenReturn(Optional.of(review));
        when(duplicates.findCurrentConsolidation(REVIEW)).thenReturn(Optional.empty());
        when(duplicates.lockPair(SURVIVOR, DUPLICATE)).thenReturn(2);
        when(duplicates.findPatient(SURVIVOR)).thenReturn(Optional.of(survivor()));
        when(duplicates.findPatient(DUPLICATE)).thenReturn(Optional.of(duplicatePatient(2)));

        ApiException ex = failure(() -> service.consolidate(REVIEW, 1, "merge reason", List.of(), null));
        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(duplicates).appendAudit(TenantContext.current(), "CONSOLIDATE", REVIEW, "STALE");
        verify(duplicates, never()).hasUnresolvedBlockers(anyString());
        verify(duplicates, never()).insertConsolidation(any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any(), any());
    }

    @Test
    void correctStaleVersionIsRejected() {
        ConsolidationService service = consolidationService();
        authorizeDuplicatesWith("tenant_admin");
        Consolidation current = new Consolidation("cons-1", REVIEW, SURVIVOR, DUPLICATE, 2,
                "CONSOLIDATED", "approver-a", "opener-a", "duplicate", null);
        when(duplicates.findCurrentConsolidation(REVIEW)).thenReturn(Optional.of(current));

        ApiException ex = failure(() -> service.correct(REVIEW, 1, "wrong patient"));
        assertEquals(412, ex.status());
        assertEquals("STALE_VERSION", ex.code());
        verify(duplicates).appendAudit(TenantContext.current(), "CONSOLIDATION_CORRECT", REVIEW, "STALE");
        verify(duplicates, never()).lockPair(anyString(), anyString());
        verify(duplicates, never()).insertConsolidation(any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any(), any());
    }

    // ── repeated domain natural key ───────────────────────────────────────────

    @Test
    void registerRepeatedIssuerMrnConflictsWithoutSecondInsert() {
        authorizePatients();
        when(repository.mrnExists("CLINIC-A", "MRN-1")).thenReturn(false, true);
        when(repository.findById(anyString())).thenReturn(Optional.of(patient()));

        Patient first = patients.register("José Álvarez", "MRN-1", "CLINIC-A", "1990-05-20",
                null, "en", null, null, null);
        assertEquals("jose alvarez", first.normalizedName());
        ApiException second = failure(() -> patients.register("José Álvarez", "MRN-1", "CLINIC-A",
                "1990-05-20", null, "en", null, null, null));
        assertEquals(409, second.status());
        assertEquals("CONFLICT", second.code());
        verify(repository, times(1)).insert(eq(ORG), anyString(), eq("MRN-1"), eq("CLINIC-A"),
                eq("José Álvarez"), eq("jose alvarez"), eq("1990-05-20"), isNull(), eq("en"),
                eq("{}"), eq("[]"), eq("[]"));
        // Success is keyed by the generated patient id; the conflict is keyed by MRN.
        verify(repository).appendAudit(any(), eq("PATIENT_REGISTER"), anyString(), eq("SUCCESS"));
        verify(repository).appendAudit(any(), eq("PATIENT_REGISTER"), eq("MRN-1"), eq("CONFLICT"));
    }

    @Test
    void enrollRepeatedSubjectConflictsWithoutSecondInsert() {
        authorizeIdentityWith("reception");
        when(identity.accountExists(PATIENT_SUBJECT)).thenReturn(false, true);
        when(identity.findAccount(PATIENT_SUBJECT))
                .thenReturn(Optional.of(new PatientAccount("acct-1", PATIENT_SUBJECT, "Patient A")));
        IdentityProofingService service = identityService();

        PatientAccount first = service.enroll(PATIENT_SUBJECT, "Patient A");
        assertEquals(PATIENT_SUBJECT, first.subject());
        ApiException second = failure(() -> service.enroll(PATIENT_SUBJECT, "Patient A"));
        assertEquals(409, second.status());
        assertEquals("ACCOUNT_EXISTS", second.code());
        verify(identity, times(1)).insertAccount(eq(ORG), anyString(), eq(PATIENT_SUBJECT), eq("Patient A"));
        verify(identity).appendAudit(any(), eq("ACCOUNT_ENROLL"), eq(PATIENT_SUBJECT), eq("SUCCESS"));
        verify(identity).appendAudit(any(), eq("ACCOUNT_ENROLL"), eq(PATIENT_SUBJECT), eq("CONFLICT"));
    }

    @Test
    void openRepeatedPairReturnsExistingReview() {
        ConsolidationService service = consolidationService();
        authorizeDuplicatesWith("tenant_admin");
        when(duplicates.findPatient(SURVIVOR)).thenReturn(Optional.of(survivor()));
        when(duplicates.findPatient(DUPLICATE)).thenReturn(Optional.of(duplicatePatient(1)));
        DuplicateReview existing = new DuplicateReview(REVIEW, SURVIVOR, DUPLICATE, "opener-a", 1, "OPEN");
        when(duplicates.findReviewByPair(SURVIVOR, DUPLICATE)).thenReturn(Optional.of(existing));
        when(duplicates.findCurrentConsolidation(REVIEW)).thenReturn(Optional.empty());

        DuplicateReview first = service.open(SURVIVOR, DUPLICATE);
        DuplicateReview second = service.open(SURVIVOR, DUPLICATE);
        assertEquals(REVIEW, first.id());
        assertEquals(first.id(), second.id());
        verify(duplicates, never()).insertReview(any(), any(), any(), any());
        verify(duplicates, times(2)).appendAudit(any(), eq("DUPLICATE_REVIEW_OPEN"), eq(REVIEW), eq("SUCCESS"));
    }
}
