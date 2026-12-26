package com.aurevia.exchange.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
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
 * Edge-case coverage for {@link OrderService} (XCH-01 order exchange, ARC-02 tenant isolation).
 *
 * <p>Pins validation, authorization denial, concealment, disclosure-grant boundaries, and
 * deterministic repeat outcomes using mocked repository/audit/transaction boundaries. Mocked
 * "other tenant" empty results prove the service concealment decision only, not PostgreSQL FORCE
 * RLS. No stale-version/If-Match, no idempotency-key, and no facility-time-zone input exists in
 * {@link OrderService}; those cases are mapped to real behavior and noted as N/A in task notes.</p>
 */
class OrderServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String DEST = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String GRANT = "55555555-5555-5555-5555-555555555555";
    private static final String ORDER_ID = "44444444-4444-4444-4444-444444444444";
    private static final String WORK_ITEM = "99999999-9999-9999-9999-999999999999";
    private static final String LOCAL_PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ACTOR = "clinician-a";
    private static final String ADMIN = "admin-a";
    private static final Instant NOW = Instant.parse("2026-11-20T09:07:06Z");

    private OrderRepository repository;
    private AuditAppender audit;
    private TransactionTemplate transactions;
    private OrderService service;

    @BeforeEach
    void setUp() {
        repository = mock(OrderRepository.class);
        audit = mock(AuditAppender.class);
        transactions = mock(TransactionTemplate.class);
        service = new OrderService(repository, mock(com.aurevia.exchange.response.ExchangeResponseRepository.class), audit, transactions, Clock.fixed(NOW, ZoneOffset.UTC));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "EXCHANGE", "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorizedClinician() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
    }

    private void authorizedAdmin() {
        TenantContext.set(new TenantContext(ORG, ADMIN, "EXCHANGE", "corr-admin"));
        when(repository.hasActiveMembership(ADMIN)).thenReturn(true);
        when(repository.activeRoles(ADMIN)).thenReturn(List.of("tenant_admin"));
    }

    private OrderRequest validCreateRequest() {
        return new OrderRequest(PATIENT, "ENC-1", "CBC", "routine", "Synthetic question",
                DEST, "consult", GRANT, "dr-a", "lab-queue", 30);
    }

    private AuthorizationRequest validAuthorizeRequest() {
        return new AuthorizationRequest("CBC", DEST, "consult", 120, 7);
    }

    private VerifyPatientRequest validVerifyRequest() {
        return new VerifyPatientRequest(LOCAL_PATIENT, "MRN-1", "ISS-1", "I verified identity");
    }

    private AuthorizationView activeGrant() {
        return new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
    }

    private void stubCreateHappyPath() {
        authorizedClinician();
        when(repository.authorization(GRANT)).thenReturn(Optional.of(activeGrant()));
        when(repository.patientIdentity(PATIENT))
                .thenReturn(Optional.of(new OrderRepository.PatientIdentity("MRN-1", "ISS-1")));
    }

    private static OrderView orderView(String id, Instant createdAt) {
        return new OrderView(id, 1, PATIENT, "ENC-1", "CBC", "routine", "Synthetic question",
                DEST, ACTOR, "dr-a", "lab-queue", GRANT,
                "66666666-6666-6666-6666-666666666666", "77777777-7777-7777-7777-777777777777",
                "88888888-8888-8888-8888-888888888888", WORK_ITEM, createdAt);
    }

    private static WorkItemView workItem(String state, boolean verified, String localPatientId) {
        return new WorkItemView(WORK_ITEM, ORG, DEST, ORDER_ID, PATIENT, "MRN-1", "ISS-1",
                localPatientId, verified, "routine", "Synthetic question", "lab-queue",
                "ffffffff-ffff-ffff-ffff-ffffffffffff", state, NOW);
    }

    private void audited(String action, String outcome) {
        verify(audit, atLeastOnce()).append(any(TenantContext.class), eq("EXCHANGE"),
                eq(action), anyString(), eq("EXCHANGE"), anyString(), eq(outcome));
    }

    // --- Validation: null/blank/too-long/separator text, bad UUID, bad priority, bad bounds ---

    @Test
    void createRejectsNullAndBadPatientId() {
        authorizedClinician();
        ApiException nullPatient = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(null, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_INPUT", nullPatient.code());

        ApiException badUuid = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest("not-a-uuid", "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals(422, badUuid.status());
        assertEquals("INVALID_INPUT", badUuid.code());
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void createRejectsBlankTooLongAndSeparatorText() {
        authorizedClinician();
        ApiException blank = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "   ", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals(422, blank.status());
        assertEquals("INVALID_INPUT", blank.code());

        ApiException tooLong = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "C".repeat(65), "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals("INVALID_INPUT", tooLong.code());

        ApiException separator = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", "routine", "bad\u001fquestion", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals("INVALID_INPUT", separator.code());
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void createRejectsNullBadAndUnknownPriority() {
        authorizedClinician();
        ApiException nullPriority = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", null, "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals(422, nullPriority.status());
        assertEquals("INVALID_PRIORITY", nullPriority.code());

        ApiException badPriority = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", "ASAP", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 30)));
        assertEquals("INVALID_PRIORITY", badPriority.code());
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void createRejectsNullAndOutOfBoundsDuration() {
        authorizedClinician();
        ApiException nullDuration = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", null)));
        assertEquals(422, nullDuration.status());
        assertEquals("INVALID_INPUT", nullDuration.code());

        ApiException zero = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 0)));
        assertEquals("INVALID_INPUT", zero.code());

        ApiException tooLarge = assertThrows(ApiException.class, () -> service.create(
                new OrderRequest(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", 43201)));
        assertEquals("INVALID_INPUT", tooLarge.code());
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void authorizeRejectsInvalidInputs() {
        authorizedAdmin();
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest(" ", DEST, "consult", 120, 7))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", "nope", "consult", 120, 7))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, null, 120, 7))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, "consult", 0, 7))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, "consult", 43201, 7))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, "consult", 120, 0))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, "consult", 120, 366))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class, () -> service.authorize(
                new AuthorizationRequest("CBC", DEST, "consult", 120, null))).code());
        verify(repository, never()).insertAuthorization(any());
    }

    @Test
    void getAndVerifyPatientRejectBadIdsAndText() {
        authorizedClinician();
        ApiException badGet = assertThrows(ApiException.class, () -> service.get("not-a-uuid"));
        assertEquals(422, badGet.status());
        assertEquals("INVALID_INPUT", badGet.code());

        assertEquals("INVALID_INPUT", assertThrows(ApiException.class,
                () -> service.verifyPatient("bad", validVerifyRequest())).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(null, "MRN-1", "ISS-1", "attested"))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(LOCAL_PATIENT, "", "ISS-1", "attested"))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(LOCAL_PATIENT, "MRN-1", " ", "attested"))).code());
        assertEquals("INVALID_INPUT", assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(LOCAL_PATIENT, "MRN-1", "ISS-1", "A".repeat(501)))).code());
        verify(repository, never()).workItem(anyString());
    }

    // --- Denial: wrong role / inactive membership (ARC-02) ---

    @Test
    void createDeniedForInactiveMembershipAndWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException inactive = assertThrows(ApiException.class, () -> service.create(validCreateRequest()));
        assertEquals(403, inactive.status());
        assertEquals("FORBIDDEN", inactive.code());
        verify(audit).append(TenantContext.current(), "ORDER_DISCLOSURE", "ORDER_DISCLOSURE", "ORDER",
                "EXCHANGE", GRANT, "DENIED");
        verify(repository, never()).insertOrder(any());
        verify(repository, never()).appendSnapshot(anyString(), anyString(), anyInt(), anyString(), anyString());
        verify(repository, never()).appendDisclosure(anyString(), anyString(), anyString(), anyString(), anyInt(), any(), anyString());
        verify(repository, never()).insertWorkItem(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());

        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));
        ApiException wrongRole = assertThrows(ApiException.class, () -> service.create(validCreateRequest()));
        assertEquals(403, wrongRole.status());
        verify(audit, times(2)).append(any(TenantContext.class), eq("ORDER_DISCLOSURE"), eq("ORDER_DISCLOSURE"),
                eq("ORDER"), eq("EXCHANGE"), eq(GRANT), eq("DENIED"));
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void getDeniedForWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));
        ApiException ex = assertThrows(ApiException.class, () -> service.get(ORDER_ID));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(audit).append(TenantContext.current(), "ORDER_READ", "ORDER_READ", "ORDER",
                "EXCHANGE", ORDER_ID, "DENIED");
        verify(repository, never()).find(anyString());
    }

    @Test
    void getReturnsOrderAndAuditsSuccess() {
        authorizedClinician();
        when(repository.find(ORDER_ID)).thenReturn(Optional.of(orderView(ORDER_ID, NOW)));
        OrderView found = service.get(ORDER_ID);
        assertEquals(ORDER_ID, found.id());
        assertEquals("CBC", found.orderCode());
        audited("ORDER_READ", "SUCCESS");
    }

    @Test
    void listDeniedForInactiveMembership() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException ex = assertThrows(ApiException.class, () -> service.list(null, null, null));
        assertEquals(403, ex.status());
        verify(audit).append(TenantContext.current(), "ORDER_READ", "ORDER_READ", "ORDER",
                "EXCHANGE", "ALL", "DENIED");
        verify(repository, never()).query(any(), any(), any(), anyInt());
    }

    @Test
    void workItemsDeniedForWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("billing"));
        ApiException ex = assertThrows(ApiException.class, () -> service.workItems());
        assertEquals(403, ex.status());
        verify(audit).append(TenantContext.current(), "WORK_ITEM_LIST", "WORK_ITEM_LIST", "ORDER",
                "EXCHANGE", "ALL", "DENIED");
        verify(repository, never()).workItems();
    }

    @Test
    void workItemsReturnsItemsAndAuditsSuccess() {
        authorizedClinician();
        WorkItemView item = workItem("awaiting_local_patient", false, null);
        when(repository.workItems()).thenReturn(List.of(item));

        List<WorkItemView> result = service.workItems();

        assertEquals(1, result.size());
        assertEquals(WORK_ITEM, result.get(0).id());
        verify(audit).append(any(TenantContext.class), eq("EXCHANGE"), eq("WORK_ITEM_LIST"), eq("WORK_ITEM"),
                eq("EXCHANGE"), eq("ALL"), eq("SUCCESS"));
    }

    @Test
    void verifyPatientDeniedForWrongRole() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));
        ApiException ex = assertThrows(ApiException.class, () -> service.verifyPatient(WORK_ITEM, validVerifyRequest()));
        assertEquals(403, ex.status());
        verify(audit).append(TenantContext.current(), "WORK_ITEM_VERIFY", "WORK_ITEM_VERIFY", "ORDER",
                "EXCHANGE", WORK_ITEM, "DENIED");
        verify(repository, never()).workItem(anyString());
    }

    @Test
    void authorizeDeniedForInactiveMembershipAndWrongRole() {
        TenantContext.set(new TenantContext(ORG, ADMIN, "EXCHANGE", "corr-admin"));
        when(repository.hasActiveMembership(ADMIN)).thenReturn(false);
        ApiException inactive = assertThrows(ApiException.class, () -> service.authorize(validAuthorizeRequest()));
        assertEquals(403, inactive.status());
        verify(audit).append(any(TenantContext.class), eq("AUTHORIZATION_CREATE"), eq("AUTHORIZATION_CREATE"),
                eq("ORDER"), eq("EXCHANGE"), eq("CBC"), eq("DENIED"));

        when(repository.hasActiveMembership(ADMIN)).thenReturn(true);
        when(repository.activeRoles(ADMIN)).thenReturn(List.of("clinician"));
        ApiException wrongRole = assertThrows(ApiException.class, () -> service.authorize(validAuthorizeRequest()));
        assertEquals(403, wrongRole.status());
        verify(repository, never()).insertAuthorization(any());
    }

    // --- Concealment / not-found (ARC-02): mocked empty repo result proves service decision only ---

    @Test
    void getConcealsMissingOrOtherTenantOrderAsNotFound() {
        authorizedClinician();
        when(repository.find(ORDER_ID)).thenReturn(Optional.empty());
        ApiException ex = assertThrows(ApiException.class, () -> service.get(ORDER_ID));
        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        // no SUCCESS audit on not-found; denial audit not emitted by deny() because membership/role passed
        verify(audit, never()).append(any(), any(), eq("ORDER_READ"), any(), any(), eq(ORDER_ID), eq("SUCCESS"));
    }

    @Test
    void verifyPatientConcealsMissingWorkItemAndMissingLocalPatient() {
        authorizedClinician();
        when(repository.workItem(WORK_ITEM)).thenReturn(Optional.empty());
        ApiException missingWorkItem = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, validVerifyRequest()));
        assertEquals(404, missingWorkItem.status());
        assertEquals("NOT_FOUND", missingWorkItem.code());

        when(repository.workItem(WORK_ITEM)).thenReturn(Optional.of(workItem("awaiting_local_patient", false, null)));
        when(repository.patientExists(LOCAL_PATIENT)).thenReturn(false);
        ApiException missingLocal = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, validVerifyRequest()));
        assertEquals(404, missingLocal.status());
        assertEquals("NOT_FOUND", missingLocal.code());
        verify(repository, never()).verifyPatient(anyString(), anyString());
    }

    @Test
    void createTreatsMissingOrOtherTenantAuthorizationAsDisclosureNotAuthorized() {
        // Real behavior: authorization lookup empty (including RLS-hidden other-tenant) => grant null => 403.
        // This is NOT 404; mapping per actual code.
        authorizedClinician();
        when(repository.authorization(GRANT)).thenReturn(Optional.empty());
        ApiException ex = assertThrows(ApiException.class, () -> service.create(validCreateRequest()));
        assertEquals(403, ex.status());
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", ex.code());
        verify(audit).append(any(TenantContext.class), eq("ORDER_DISCLOSURE"), eq("ORDER_DISCLOSURE"),
                eq("ORDER"), eq("EXCHANGE"), eq(GRANT), eq("DENIED"));
        verify(repository, never()).insertOrder(any());
        verify(repository, never()).appendSnapshot(anyString(), anyString(), anyInt(), anyString(), anyString());
        verify(repository, never()).appendDisclosure(anyString(), anyString(), anyString(), anyString(), anyInt(), any(), anyString());
        verify(repository, never()).insertWorkItem(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void createRejectsMismatchedOrExpiredGrant() {
        authorizedClinician();
        // inactive grant
        AuthorizationView inactive = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), false);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(inactive));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // mismatched order code
        AuthorizationView wrongCode = new AuthorizationView(GRANT, ORG, "XRAY", DEST, "consult", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(wrongCode));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // duration exceeds grant
        AuthorizationView shortGrant = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 10,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(shortGrant));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // expired grant
        AuthorizationView expired = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.minusSeconds(7200), NOW.minusSeconds(60), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(expired));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // disclosure would outlast a still-active grant (duration within max, but expiry too soon)
        AuthorizationView expiresTooSoon = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(60), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(expiresTooSoon));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // not-yet-effective grant
        AuthorizationView notYetEffective = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.plusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(notYetEffective));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // destination mismatch
        AuthorizationView wrongDestination = new AuthorizationView(GRANT, ORG, "CBC",
                "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaab", "consult", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(wrongDestination));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());

        // purpose mismatch
        AuthorizationView wrongPurpose = new AuthorizationView(GRANT, ORG, "CBC", DEST, "research", 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(wrongPurpose));
        assertEquals("DISCLOSURE_NOT_AUTHORIZED", assertThrows(ApiException.class,
                () -> service.create(validCreateRequest())).code());
        verify(repository, never()).insertOrder(any());
        verify(repository, never()).appendSnapshot(anyString(), anyString(), anyInt(), anyString(), anyString());
        verify(repository, never()).appendDisclosure(anyString(), anyString(), anyString(), anyString(), anyInt(), any(), anyString());
        verify(repository, never()).insertWorkItem(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void verifyPatientSuccessVerifiesAndAudits() {
        authorizedClinician();
        WorkItemView awaiting = workItem("awaiting_local_patient", false, null);
        WorkItemView verified = new WorkItemView(WORK_ITEM, ORG, DEST, ORDER_ID, PATIENT, "MRN-1", "ISS-1",
                LOCAL_PATIENT, true, "routine", "Synthetic question", "lab-queue",
                "ffffffff-ffff-ffff-ffff-ffffffffffff", "ready", NOW);
        when(repository.workItem(WORK_ITEM)).thenReturn(Optional.of(awaiting), Optional.of(verified));
        when(repository.patientExists(LOCAL_PATIENT)).thenReturn(true);
        when(repository.localPatientMatches(LOCAL_PATIENT, "MRN-1", "ISS-1")).thenReturn(true);
        when(repository.verifyPatient(WORK_ITEM, LOCAL_PATIENT)).thenReturn(1);

        String attestation = "تم التحقق ‏😀";
        WorkItemView result = service.verifyPatient(WORK_ITEM,
                new VerifyPatientRequest(LOCAL_PATIENT, "MRN-1", "ISS-1", attestation));

        assertEquals("ready", result.state());
        assertTrue(result.patientVerified());
        assertEquals(LOCAL_PATIENT, result.localPatientId());
        verify(repository).verifyPatient(WORK_ITEM, LOCAL_PATIENT);
        verify(audit).append(any(TenantContext.class), eq("EXCHANGE"), eq("WORK_ITEM_VERIFY"), eq("WORK_ITEM"),
                eq("EXCHANGE"), eq(WORK_ITEM), eq("SUCCESS"));
    }

    @Test
    void verifyPatientRejectsIdentityMismatchBranches() {
        authorizedClinician();
        when(repository.workItem(WORK_ITEM)).thenReturn(Optional.of(workItem("awaiting_local_patient", false, null)));
        when(repository.patientExists(LOCAL_PATIENT)).thenReturn(true);

        // MRN mismatch
        when(repository.localPatientMatches(LOCAL_PATIENT, "WRONG-MRN", "ISS-1")).thenReturn(true);
        ApiException mrnMismatch = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(LOCAL_PATIENT, "WRONG-MRN", "ISS-1", "attested")));
        assertEquals(403, mrnMismatch.status());
        assertEquals("IDENTITY_MISMATCH", mrnMismatch.code());

        // issuer mismatch
        when(repository.localPatientMatches(LOCAL_PATIENT, "MRN-1", "WRONG-ISS")).thenReturn(true);
        ApiException issuerMismatch = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, new VerifyPatientRequest(LOCAL_PATIENT, "MRN-1", "WRONG-ISS", "attested")));
        assertEquals(403, issuerMismatch.status());
        assertEquals("IDENTITY_MISMATCH", issuerMismatch.code());

        // localPatientMatches false (same MRN/issuer text but DB match fails)
        when(repository.localPatientMatches(LOCAL_PATIENT, "MRN-1", "ISS-1")).thenReturn(false);
        ApiException dbMismatch = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, validVerifyRequest()));
        assertEquals(403, dbMismatch.status());
        assertEquals("IDENTITY_MISMATCH", dbMismatch.code());
        verify(repository, never()).verifyPatient(anyString(), anyString());
    }

    // --- Repeat / "same time" deterministic outcome (no idempotency key / no version input) ---

    @Test
    void verifyPatientRepeatOrConcurrentSecondAttemptReturns409() {
        // No version/If-Match input exists. Deterministic "second/concurrent" outcome:
        // repository.verifyPatient returns 0 when already verified => 409.
        authorizedClinician();
        when(repository.workItem(WORK_ITEM)).thenReturn(Optional.of(workItem("ready", true, LOCAL_PATIENT)));
        when(repository.patientExists(LOCAL_PATIENT)).thenReturn(true);
        when(repository.localPatientMatches(LOCAL_PATIENT, "MRN-1", "ISS-1")).thenReturn(true);
        when(repository.verifyPatient(WORK_ITEM, LOCAL_PATIENT)).thenReturn(0);

        ApiException ex = assertThrows(ApiException.class,
                () -> service.verifyPatient(WORK_ITEM, validVerifyRequest()));
        assertEquals(409, ex.status());
        assertEquals("ALREADY_VERIFIED", ex.code());
        verify(audit, never()).append(any(), any(), eq("WORK_ITEM_VERIFY"), any(), any(), eq(WORK_ITEM), eq("SUCCESS"));
    }

    @Test
    void createCalledTwiceInsertsTwiceBecauseNoIdempotencyKeyExists() {
        // N/A mapping: OrderService.create has no idempotency-key input and no natural-key replay guard.
        // Real behavior: two calls create two orders.
        stubCreateHappyPath();
        OrderRequest request = validCreateRequest();

        OrderView first = service.create(request);
        OrderView second = service.create(request);

        // Real behavior (no idempotency key input): each call releases a new order.
        assertNotNull(first.id());
        assertNotNull(second.id());
        assertEquals(DEST, first.destinationOrg());
        assertEquals(DEST, second.destinationOrg());
        verify(repository, times(2)).insertOrder(any(OrderView.class));
        verify(repository, times(2)).appendSnapshot(anyString(), anyString(), eq(1), anyString(), anyString());
        verify(repository, times(2)).appendDisclosure(anyString(), anyString(), eq(DEST), eq("consult"), eq(30), any(Instant.class), anyString());
        verify(repository, times(2)).insertWorkItem(anyString(), eq(DEST), eq(GRANT), anyString(), eq(PATIENT),
                eq("MRN-1"), eq("ISS-1"), eq("routine"), eq("Synthetic question"), eq("lab-queue"), anyString());
    }

    // --- Midnight / DST / facility time zone mapping (no facility TZ field; UTC Instants only) ---

    @Test
    void listCursorAcceptsMidnightAndDstUtcInstants() {
        authorizedClinician();
        List<String> dstAndMidnight = List.of(
                "2026-03-29T00:00:00Z", // midnight UTC (DST spring day in EU)
                "2026-03-29T01:00:00Z", // DST spring-forward instant in UTC
                "2026-10-25T01:00:00Z", // DST fall-back instant in UTC
                "2026-10-25T00:00:00Z");
        for (String instant : dstAndMidnight) {
            String cursor = instant + ":" + ORDER_ID;
            when(repository.query(instant, ORDER_ID, null, 51)).thenReturn(List.of());
            OrderPage page = service.list(cursor, null, null);
            assertTrue(page.items().isEmpty());
            verify(repository).query(instant, ORDER_ID, null, 51);
        }
    }

    @Test
    void listCursorRejectsOffsetNonCanonicalAndMalformedInstants() {
        authorizedClinician();
        List<String> bad = List.of(
                "2026-11-20T09:07:06.1Z:" + ORDER_ID,   // non-canonical fractional (Instant.toString normalizes)
                "2026-11-20T09:07:06+00:00:" + ORDER_ID, // offset form, not canonical Z
                "not-a-time:" + ORDER_ID,
                "2026-03-29T00:00:00Z:not-a-uuid");
        for (String cursor : bad) {
            ApiException ex = assertThrows(ApiException.class, () -> service.list(cursor, null, null));
            assertEquals(422, ex.status());
            assertEquals("INVALID_CURSOR", ex.code());
        }
        verify(repository, never()).query(any(), any(), any(), anyInt());
    }

    @Test
    void authorizeAtMidnightAndDstClockInstantsComputesExpiryFromInstant() {
        // No facility time zone field exists; service uses Clock.instant() only.
        Instant midnightDstSpring = Instant.parse("2026-03-29T00:00:00Z");
        TransactionTemplate tx = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(tx).execute(any());
        OrderService midnightService = new OrderService(repository, mock(com.aurevia.exchange.response.ExchangeResponseRepository.class), audit, tx,
                Clock.fixed(midnightDstSpring, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, ADMIN, "EXCHANGE", "corr-midnight"));
        when(repository.hasActiveMembership(ADMIN)).thenReturn(true);
        when(repository.activeRoles(ADMIN)).thenReturn(List.of("tenant_admin"));

        AuthorizationView created = midnightService.authorize(validAuthorizeRequest());
        assertEquals(midnightDstSpring, created.effectiveFrom());
        assertEquals(midnightDstSpring.plusSeconds(7L * 24 * 3600), created.expiresAt());

        Instant dstFall = Instant.parse("2026-10-25T01:00:00Z");
        OrderService fallService = new OrderService(repository, mock(com.aurevia.exchange.response.ExchangeResponseRepository.class), audit, tx, Clock.fixed(dstFall, ZoneOffset.UTC));
        AuthorizationView fall = fallService.authorize(validAuthorizeRequest());
        assertEquals(dstFall.plusSeconds(7L * 24 * 3600), fall.expiresAt());
    }

    // --- Max-length and Unicode/RTL/emoji preserved ---

    @Test
    void createRejectsWhenPatientIdentityMissing() {
        authorizedClinician();
        when(repository.authorization(GRANT)).thenReturn(Optional.of(activeGrant()));
        when(repository.patientIdentity(PATIENT)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.create(validCreateRequest()));
        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("patient not found", ex.getMessage());
        verify(repository, never()).insertOrder(any());
        verify(repository, never()).appendSnapshot(anyString(), anyString(), anyInt(), anyString(), anyString());
        verify(repository, never()).appendDisclosure(anyString(), anyString(), anyString(), anyString(), anyInt(), any(), anyString());
        verify(repository, never()).insertWorkItem(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
        verify(audit, never()).append(any(), any(), eq("ORDER_DISCLOSURE"), any(), any(), any(), eq("SUCCESS"));
    }

    @Test
    void createAcceptsNeverExpiringGrantWithNullExpiresAt() {
        // Covers checkGrant expiresAt == null branches (no expiry guard applies).
        authorizedClinician();
        AuthorizationView neverExpiring = new AuthorizationView(GRANT, ORG, "CBC", DEST, "consult", 120,
                NOW.minusSeconds(60), null, true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(neverExpiring));
        when(repository.patientIdentity(PATIENT))
                .thenReturn(Optional.of(new OrderRepository.PatientIdentity("MRN-1", "ISS-1")));

        OrderView created = service.create(validCreateRequest());

        assertNotNull(created.id());
        assertEquals("CBC", created.orderCode());
        verify(repository).insertOrder(any(OrderView.class));
        audited("ORDER_DISCLOSURE", "SUCCESS");
    }

    @Test
    void createAcceptsMaxLengthAndUnicodeTextAndPreservesValues() {
        authorizedClinician();
        String encounterRef = "E".repeat(120);
        String orderCode = "C".repeat(64);
        String question = ("سؤال \u200Fعيادة 😀 " + "Q".repeat(2100)).substring(0, 2000);
        String purpose = ("استشارة\u200F😀" + "P".repeat(200)).substring(0, 120);
        String responsible = ("د.سمير\u200F🙂" + "R".repeat(200)).substring(0, 120);
        String workQueue = ("طابور-مختبر\u200F😀" + "W".repeat(200)).substring(0, 120);
        AuthorizationView matchingGrant = new AuthorizationView(GRANT, ORG, orderCode, DEST, purpose, 120,
                NOW.minusSeconds(60), NOW.plusSeconds(3600), true);
        when(repository.authorization(GRANT)).thenReturn(Optional.of(matchingGrant));
        when(repository.patientIdentity(PATIENT))
                .thenReturn(Optional.of(new OrderRepository.PatientIdentity("MRN-1", "ISS-1")));

        OrderRequest request = new OrderRequest(PATIENT, encounterRef, orderCode, "routine", question,
                DEST, purpose, GRANT, responsible, workQueue, 30);
        OrderView created = service.create(request);

        assertEquals(question, created.clinicalQuestion());
        assertEquals(orderCode, created.orderCode());
        assertEquals(encounterRef, created.encounterRef());
        assertEquals(responsible, created.responsibleClinician());
        assertEquals(workQueue, created.workQueue());
        assertEquals(DEST, created.destinationOrg());
        ArgumentCaptor<OrderView> orderCaptor = ArgumentCaptor.forClass(OrderView.class);
        verify(repository).insertOrder(orderCaptor.capture());
        assertEquals(question, orderCaptor.getValue().clinicalQuestion());
        assertEquals(encounterRef, orderCaptor.getValue().encounterRef());
        ArgumentCaptor<String> contentCaptor = ArgumentCaptor.forClass(String.class);
        verify(repository).appendSnapshot(anyString(), anyString(), eq(1), contentCaptor.capture(), anyString());
        assertTrue(contentCaptor.getValue().contains(question));
        assertTrue(contentCaptor.getValue().contains(encounterRef));
        verify(repository).appendDisclosure(anyString(), anyString(), eq(DEST), eq(purpose), eq(30), any(Instant.class), anyString());
        verify(repository).insertWorkItem(anyString(), eq(DEST), eq(GRANT), anyString(), eq(PATIENT),
                eq("MRN-1"), eq("ISS-1"), eq("routine"), eq(question), eq(workQueue), anyString());
        audited("ORDER_DISCLOSURE", "SUCCESS");
    }

    @Test
    void authorizeAcceptsMaxLengthAndUnicodeAndComputesExpiry() {
        authorizedAdmin();
        String orderCode = ("رمز‏😀" + "C".repeat(120)).substring(0, 64);
        String purpose = ("غرض‏😀" + "P".repeat(200)).substring(0, 120);
        AuthorizationRequest request = new AuthorizationRequest(orderCode, DEST, purpose, 43200, 365);

        AuthorizationView created = service.authorize(request);

        assertEquals(orderCode, created.orderCode());
        assertEquals(purpose, created.purpose());
        assertEquals(43200, created.maxDurationMinutes());
        assertEquals(NOW, created.effectiveFrom());
        assertEquals(NOW.plusSeconds(365L * 24 * 3600), created.expiresAt());
        assertTrue(created.active());
        verify(repository).insertAuthorization(any(AuthorizationView.class));
        audited("AUTHORIZATION_CREATE", "SUCCESS");
    }

    @Test
    void digestHexThrowsApiExceptionWhenAlgorithmUnavailable() {
        com.aurevia.api.ApiException error = assertThrows(com.aurevia.api.ApiException.class,
                () -> OrderService.digestHex("NO-SUCH-ALG", "content"));
        assertEquals(500, error.status());
        assertEquals("DIGEST_UNAVAILABLE", error.code());
    }

    @Test
    void sha256HexReturnsKnownDigest() {
        assertEquals("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
                OrderService.sha256Hex("hello"));
    }
}
