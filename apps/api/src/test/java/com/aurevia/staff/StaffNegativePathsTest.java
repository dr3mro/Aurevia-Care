package com.aurevia.staff;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.contract.IdempotencyKey;
import com.aurevia.api.contract.IdempotencyLedger.Decision;
import com.aurevia.api.contract.IdempotencyLedger.Scope;
import com.aurevia.api.contract.IdempotencyResponseStore;
import com.aurevia.api.contract.RequestDigest;
import com.aurevia.api.contract.ResponseResolution;
import com.aurevia.api.contract.StoredResponse;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.IdempotencyBodyCaptureFilter;
import com.aurevia.web.IdempotencyFilter;
import com.aurevia.web.StaffController;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Negative paths and tenant concealment at the staff HTTP entry points (IAM-02, ARC-02).
 *
 * <p>Every case drives the real {@link com.aurevia.web.StaffController} and the real
 * {@link com.aurevia.staff.StaffInvitationController} over the real staff services, the real
 * action policy, the uniform error advice and the tenant interceptor. The persistence boundary,
 * the transaction wrapper and the keyed replay authorization are test doubles; the transaction
 * callback is executed so authorization and audit decisions really run. Assertions are on HTTP status, the
 * machine-readable code, the fixed message and, for the peer-tenant case, on the absence of
 * record fields in the raw body. A behavior that exists only in a domain kernel cannot pass.</p>
 *
 * <p>The peer case mirrors an RLS-invisible row by making the store answer empty only while the
 * caller's active organization is the peer. That proves the service's not-found conversion and
 * the HTTP body's non-disclosure, not PostgreSQL forced row-level security; RLS remains
 * database-suite evidence. The staff commands have no version precondition and no domain
 * idempotency key, so repeated business keys and single-use tokens are the domain-level repeated
 * request evidence; the generic keyed HTTP replay of the invitation pipeline is asserted
 * separately through the real idempotency interceptor. This class is test-only: no production
 * code, contract, migration,
 * dependency or existing test is changed. All identifiers, subjects and tokens are synthetic.</p>
 */
class StaffNegativePathsTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String FACILITY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ADMIN_A = "admin-a";
    private static final String ADMIN_B = "admin-b";
    private static final String RECEPTION_A = "reception-a";
    private static final String PRIVACY_A = "privacy-a";
    private static final String TARGET_A = "target-a";
    private static final String INVITED_A = "invited-a";
    private static final String PRIVATE_DISPLAY = "Private Marker Seven";
    private static final String INVITATION = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String TOKEN = "synthetic-token-abcdefghijklmnop";
    private static final String CORRELATION = "corr-staff-negative";
    private static final String ROLES = "[\"reception\"]";
    private static final String KEY = "staff-retry-key";
    private static final Instant NOW = Instant.parse("2026-11-21T12:00:00Z");

    private StaffRepository repository;
    private StaffInvitationStore store;
    private MockMvc mvc;
    private MockMvc keyedMvc;

    /** Build the real staff services and one standalone HTTP pipeline with synthetic roles. */
    @BeforeEach
    void setUp() {
        repository = mock(StaffRepository.class);
        store = mock(StaffInvitationStore.class);
        // A transaction template that skips its callback would turn every denial into a 500.
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));
        ActionPolicy policy = new ActionPolicy();
        StaffService staffService = new StaffService(repository, policy, transactions);
        StaffInvitationService invitationService = new StaffInvitationService(
                store, repository, policy, transactions, Clock.fixed(NOW, ZoneOffset.UTC));
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(
                        new StaffController(staffService), new StaffInvitationController(invitationService))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
        // The contract declares RetryKey on the invitation POSTs and the global filter applies to
        // every keyed POST, so a second pipeline is needed to exercise that real HTTP behavior.
        IdempotencyResponseStore replayStore = new FakeStore();
        keyedMvc = MockMvcBuilders.standaloneSetup(
                        new StaffController(staffService), new StaffInvitationController(invitationService))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment),
                        new IdempotencyFilter(replayStore, (context, command) -> true))
                .addFilters(new IdempotencyBodyCaptureFilter(replayStore))
                .build();
    }

    /** Release the thread-bound context so one request cannot leak identity into the next. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Grant one bounded role to one synthetic subject in the authoritative membership fold. */
    private void authorize(String subject, String role) {
        when(repository.hasActiveMembership(subject)).thenReturn(true);
        when(repository.activeRoles(subject)).thenReturn(List.of(role));
    }

    /** Post a raw staff invite body as one synthetic subject in one active organization. */
    private ResultActions inviteStaff(String body, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/staff")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Read one staff member as one synthetic subject in one active organization. */
    private ResultActions readStaff(String staffSubject, String subject, String organization) throws Exception {
        return mvc.perform(get("/api/v1/staff/{subject}", staffSubject)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Deactivate one staff member as one synthetic subject in one active organization. */
    private ResultActions deactivateStaff(String staffSubject, String subject, String organization)
            throws Exception {
        return mvc.perform(post("/api/v1/staff/{subject}/deactivate", staffSubject)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Post a raw invitation issue body for one synthetic caller and organization. */
    private ResultActions createInvitation(String body, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/staff-invitations")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Revoke one invitation identifier as one synthetic caller and organization. */
    private ResultActions revokeInvitation(String id, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/staff-invitations/{id}/revoke", id)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Accept an invitation with a one-time token inside one active tenant context. */
    private ResultActions acceptInvitation(String token, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/staff-invitations/accept")
                .contentType(MediaType.APPLICATION_JSON).content(acceptJson(token))
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Post one keyed invitation through the pipeline that freezes and replays successful replies. */
    private ResultActions postKeyedInvitation(String body, String subject, String organization)
            throws Exception {
        return keyedMvc.perform(post("/api/v1/staff-invitations")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("Idempotency-Key", KEY)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Render an invite body whose fields can be independently corrupted. */
    private static String inviteJson(String subject, String displayName, String role) {
        return "{\"subject\":" + quoted(subject)
                + ",\"displayName\":" + quoted(displayName)
                + ",\"role\":" + quoted(role) + "}";
    }

    /** Render an invitation issue body whose fields can be independently corrupted. */
    private static String createJson(String subject, String displayName, String facilityId,
                                     String rolesJson, String ttlJson) {
        return "{\"subject\":" + quoted(subject)
                + ",\"displayName\":" + quoted(displayName)
                + ",\"facilityId\":" + quoted(facilityId)
                + ",\"roles\":" + rolesJson
                + ",\"ttlSeconds\":" + ttlJson + "}";
    }

    /** Render an acceptance body so a missing token stays distinguishable from a short one. */
    private static String acceptJson(String token) {
        return "{\"token\":" + quoted(token) + "}";
    }

    /** Render a nullable string as JSON so a missing value stays distinguishable from a blank one. */
    private static String quoted(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    /** Malformed, missing, overlong and unbounded staff input is refused before any write. */
    @Test
    void invalidStaffInputIsRejectedAtTheHttpBoundary() throws Exception {
        String overlong = "x".repeat(201);
        inviteStaff(inviteJson(null, "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));
        inviteStaff(inviteJson(" ", "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));
        inviteStaff(inviteJson("a".repeat(65), "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));
        inviteStaff(inviteJson("Bad", "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));
        inviteStaff(inviteJson("org:target", "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));

        inviteStaff(inviteJson(TARGET_A, null, "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DISPLAY_NAME"));
        inviteStaff(inviteJson(TARGET_A, " ", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DISPLAY_NAME"));
        String nameBody = inviteStaff(inviteJson(TARGET_A, overlong, "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DISPLAY_NAME"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(nameBody.contains(overlong));

        inviteStaff(inviteJson(TARGET_A, "Name", null), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ROLE"));
        inviteStaff(inviteJson(TARGET_A, "Name", "superuser"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ROLE"));

        verify(repository, never()).insertIdentity(any(), any(), any());
    }

    /** Every invitation issue, identifier and token guard returns its own bound machine code. */
    @Test
    void invalidInvitationInputIsRejectedAtTheHttpBoundary() throws Exception {
        createInvitation(createJson(null, "Name", FACILITY, ROLES, "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SUBJECT"));
        createInvitation(createJson(TARGET_A, " ", FACILITY, ROLES, "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DISPLAY_NAME"));
        String overlong = "y".repeat(201);
        String nameBody = createInvitation(
                        createJson(TARGET_A, overlong, FACILITY, ROLES, "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_DISPLAY_NAME"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(nameBody.contains(overlong));
        createInvitation(createJson(TARGET_A, "Name", "not-a-uuid", ROLES, "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_FACILITY"));
        createInvitation(createJson(TARGET_A, "Name", FACILITY, "null", "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ROLES"));
        createInvitation(createJson(TARGET_A, "Name", FACILITY, "[]", "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ROLES"));
        createInvitation(createJson(TARGET_A, "Name", FACILITY, "[\"superuser\"]", "600"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ROLES"));
        createInvitation(createJson(TARGET_A, "Name", FACILITY, ROLES, "59"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_TTL"));
        createInvitation(createJson(TARGET_A, "Name", FACILITY, ROLES, "86401"), ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_TTL"));

        revokeInvitation("not-a-uuid", ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INVITATION_ID"));
        acceptInvitation("short", ADMIN_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_TOKEN"));

        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(store, never()).revoke(any());
        verify(store, never()).accept(any());
    }

    /** An unreadable body becomes one fixed client error that never echoes the submitted fragment. */
    @Test
    void malformedBodyIsRejectedWithoutEchoingTheSubmission() throws Exception {
        String fragment = "SYNTHETIC_FRAGMENT_MARKER";
        String body = inviteStaff("{\"" + fragment + "\":", ADMIN_A, ORG_A)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains(fragment));
    }

    /** Neither reception nor a privacy auditor can administer staff or invitations. */
    @Test
    void wrongRolesCannotAdministerStaffOrInvitations() throws Exception {
        authorize(RECEPTION_A, "reception");
        String inviteBody = inviteJson(TARGET_A, "Name", "reception");
        String createBody = createJson(INVITED_A, "Name", FACILITY, ROLES, "600");
        String readBody = readStaff(TARGET_A, RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("missing action permission"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(readBody.contains(TARGET_A));
        inviteStaff(inviteBody, RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        deactivateStaff(TARGET_A, RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        createInvitation(createBody, RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        revokeInvitation(INVITATION, RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        authorize(PRIVACY_A, "privacy_auditor");
        readStaff(TARGET_A, PRIVACY_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        createInvitation(createBody, PRIVACY_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).insertIdentity(any(), any(), any());
        verify(repository, never()).insertMembership(any(), any(), any());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(store, never()).revoke(any());
        verify(repository).appendAudit(any(TenantContext.class),
                eq("STAFF_INVITE"), eq(TARGET_A), eq("DENIED"));
        verify(repository, times(2)).appendAudit(any(TenantContext.class),
                eq("STAFF_INVITATION_CREATE"), eq(INVITED_A), eq("DENIED"));
    }

    /** A membership that is no longer active is denied on the very next protected request. */
    @Test
    void inactiveMembershipFailsClosedOnTheNextRequest() throws Exception {
        when(repository.hasActiveMembership(ADMIN_A)).thenReturn(false);
        readStaff(TARGET_A, ADMIN_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("no active membership"));
        verify(repository).appendAudit(any(TenantContext.class),
                eq("STAFF_READ"), eq(TARGET_A), eq("DENIED"));
        verify(repository, never()).findBySubject(any());
    }

    /**
     * A peer-tenant read and revoke are concealed as not-found, with no record field in the body.
     *
     * <p>The owner control proves each record exists before the peer request, so neither 404 is
     * vacuous. Both callers hold the admin role in their own organization, so the decision is the
     * tenant fold rather than the role. The store answers empty only for the peer organization,
     * mirroring an RLS-invisible row; forced RLS itself is database-suite evidence. The correlation
     * header stays neutral because the error body echoes it.</p>
     */
    @Test
    void peerTenantRecordsAreConcealedAsNotFound() throws Exception {
        authorize(ADMIN_A, "tenant_admin");
        authorize(ADMIN_B, "tenant_admin");
        StaffMember owner = new StaffMember(TARGET_A, PRIVATE_DISPLAY, "active",
                List.of("reception", "tenant_admin"));
        // The tenant fold lives at the RLS boundary; model an invisible peer row without mocking
        // the service's not-found conversion.
        when(repository.findBySubject(TARGET_A)).thenAnswer(invocation ->
                ORG_A.equals(TenantContext.current().organizationId())
                        ? Optional.of(owner) : Optional.empty());
        StaffInvitation pending = new StaffInvitation(INVITATION, INVITED_A, PRIVATE_DISPLAY,
                FACILITY, List.of("reception"), "2026-11-21T13:00:00Z", "pending", ADMIN_A);
        when(store.revoke(INVITATION)).thenAnswer(invocation ->
                ORG_A.equals(TenantContext.current().organizationId())
                        ? Optional.of(pending) : Optional.empty());

        String ownerBody = readStaff(TARGET_A, ADMIN_A, ORG_A)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subject").value(TARGET_A))
                .andExpect(jsonPath("$.displayName").value(PRIVATE_DISPLAY))
                .andReturn().getResponse().getContentAsString();
        assertTrue(ownerBody.contains(PRIVATE_DISPLAY));

        String peerBody = readStaff(TARGET_A, ADMIN_B, ORG_B)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("staff not found"))
                .andExpect(jsonPath("$.correlationId").value(CORRELATION))
                .andExpect(header().string("X-Correlation-Id", CORRELATION))
                .andReturn().getResponse().getContentAsString();
        assertFalse(peerBody.contains(TARGET_A));
        assertFalse(peerBody.contains(PRIVATE_DISPLAY));
        assertFalse(peerBody.contains(ORG_A));
        assertFalse(peerBody.contains("tenant_admin"));

        String ownerRevokeBody = revokeInvitation(INVITATION, ADMIN_A, ORG_A)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subject").value(INVITED_A))
                .andExpect(jsonPath("$.displayName").value(PRIVATE_DISPLAY))
                .andReturn().getResponse().getContentAsString();
        assertTrue(ownerRevokeBody.contains(INVITED_A));

        String revokeBody = revokeInvitation(INVITATION, ADMIN_B, ORG_B)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("invitation not found"))
                .andExpect(jsonPath("$.correlationId").value(CORRELATION))
                .andExpect(header().string("X-Correlation-Id", CORRELATION))
                .andReturn().getResponse().getContentAsString();
        assertFalse(revokeBody.contains(INVITED_A));
        assertFalse(revokeBody.contains(PRIVATE_DISPLAY));
        assertFalse(revokeBody.contains(ORG_A));
        verify(store, times(2)).revoke(INVITATION);

        ArgumentCaptor<TenantContext> audited = ArgumentCaptor.forClass(TenantContext.class);
        verify(repository).appendAudit(audited.capture(),
                eq("STAFF_READ"), eq(TARGET_A), eq("NOT_FOUND"));
        assertEquals(ORG_B, audited.getValue().organizationId());
        assertEquals(ADMIN_B, audited.getValue().subject());
        ArgumentCaptor<TenantContext> revokeAudited = ArgumentCaptor.forClass(TenantContext.class);
        verify(repository).appendAudit(revokeAudited.capture(),
                eq("STAFF_INVITATION_REVOKE"), eq(INVITATION), eq("NOT_FOUND"));
        assertEquals(ORG_B, revokeAudited.getValue().organizationId());
        assertEquals(ADMIN_B, revokeAudited.getValue().subject());
    }

    /** Deactivating a member whose current status is already revoked conflicts without a write. */
    @Test
    void deactivatingAnAlreadyDeactivatedMemberConflicts() throws Exception {
        authorize(ADMIN_A, "tenant_admin");
        when(repository.currentStatus(TARGET_A)).thenReturn(Optional.of("revoked"));
        deactivateStaff(TARGET_A, ADMIN_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"))
                .andExpect(jsonPath("$.message").value("staff already deactivated"));
        verify(repository, never()).insertMembership(any(), any(), any());
        verify(repository).appendAudit(any(TenantContext.class),
                eq("STAFF_DEACTIVATE"), eq(TARGET_A), eq("CONFLICT"));
    }

    /** A repeated business key conflicts through both staff write paths without a second grant. */
    @Test
    void duplicateBusinessKeysConflictWithoutASecondGrant() throws Exception {
        authorize(ADMIN_A, "tenant_admin");
        when(repository.findUserIdBySubject("duplicate-a")).thenReturn(Optional.of("existing-id"));
        String firstBody = inviteStaff(inviteJson("duplicate-a", "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(firstBody.contains("duplicate-a"));

        // A deterministic uniqueness violation replaces a thread race.
        when(repository.findUserIdBySubject("race-a")).thenReturn(Optional.empty());
        when(repository.findUserIdBySubject(ADMIN_A)).thenReturn(Optional.of("actor-id"));
        when(repository.insertIdentity(ORG_A, "race-a", "Name"))
                .thenThrow(new DuplicateKeyException("synthetic race"));
        inviteStaff(inviteJson("race-a", "Name", "reception"), ADMIN_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        when(repository.findUserIdBySubject(INVITED_A)).thenReturn(Optional.of("existing-id"));
        String inviteBody = createJson(INVITED_A, "Name", FACILITY, ROLES, "600");
        String secondBody = createInvitation(inviteBody, ADMIN_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(secondBody.contains(INVITED_A));

        verify(repository, never()).insertRoleGrant(any(), any(), any(), any());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(repository).appendAudit(any(TenantContext.class),
                eq("STAFF_INVITE"), eq("race-a"), eq("CONFLICT"));
    }

    /** A one-time token's second use is indistinguishable from any other unusable token. */
    @Test
    void reusedTokenIsRejectedWithOneUniformOutcome() throws Exception {
        when(store.accept(TOKEN)).thenReturn(Optional.of(TARGET_A), Optional.empty());
        acceptInvitation(TOKEN, INVITED_A, ORG_A)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subject").value(TARGET_A))
                .andExpect(jsonPath("$.status").value("active"));

        String reuseBody = acceptInvitation(TOKEN, INVITED_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVITATION_UNAVAILABLE"))
                .andExpect(jsonPath("$.message").value("invitation expired, used, revoked or not found"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(reuseBody.contains(TOKEN));
        verify(store, times(2)).accept(TOKEN);
        verify(repository).appendAudit(any(TenantContext.class),
                eq("STAFF_INVITATION_ACCEPT"), eq("ME"), eq("CONFLICT"));
    }

    /**
     * A repeated keyed invitation replays the frozen response without a second issue.
     *
     * <p>The real idempotency interceptor and body-capture filter are installed in this pipeline.
     * The identical body under one tenant, caller, command and key is answered from the first
     * response, so the invitation store is invoked once. No durable replay or second business
     * effect is claimed; this is the generic keyed HTTP behavior of the invitation route.</p>
     */
    @Test
    void sameKeyedInvitationReplaysTheFirstOutcomeWithoutASecondWrite() throws Exception {
        authorize(ADMIN_A, "tenant_admin");
        when(repository.findUserIdBySubject(ADMIN_A)).thenReturn(Optional.of("actor-id"));
        when(repository.findUserIdBySubject("keyed-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG_A), any(), eq("keyed-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ADMIN_A), any(), any())).thenReturn(1);
        String body = createJson("keyed-a", "Name", FACILITY, ROLES, "600");

        String first = postKeyedInvitation(body, ADMIN_A, ORG_A)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.subject").value("keyed-a"))
                .andExpect(jsonPath("$.token").exists())
                .andReturn().getResponse().getContentAsString();
        String replay = postKeyedInvitation(body, ADMIN_A, ORG_A)
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        assertEquals(first, replay);
        verify(store, times(1)).insert(eq(ORG_A), any(), eq("keyed-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ADMIN_A), any(), any());
    }

    /** Test-only replay cache that freezes the first successful response for one scope and key. */
    static final class FakeStore implements IdempotencyResponseStore {

        private final Map<String, Entry> rows = new ConcurrentHashMap<>();

        @Override
        public ResponseResolution evaluate(Scope scope, IdempotencyKey key, RequestDigest digest) {
            Entry stored = rows.get(slot(scope, key));
            if (stored == null) {
                return new ResponseResolution(Decision.PROCEED, null);
            }
            if (!stored.digest().equals(digest.hex())) {
                return new ResponseResolution(Decision.CONFLICT, null);
            }
            return new ResponseResolution(Decision.REPLAY, stored.response());
        }

        @Override
        public void store(Scope scope, IdempotencyKey key, RequestDigest digest,
                          StoredResponse response) {
            rows.putIfAbsent(slot(scope, key), new Entry(digest.hex(), response));
        }

        /** Build the tenant, caller, command and key slot that owns one frozen response. */
        private static String slot(Scope scope, IdempotencyKey key) {
            return scope.organizationId() + "|" + scope.subject() + "|" + scope.command()
                    + "|" + key.value();
        }

        /** Digest and first response frozen under one key. */
        private record Entry(String digest, StoredResponse response) {
        }
    }
}
