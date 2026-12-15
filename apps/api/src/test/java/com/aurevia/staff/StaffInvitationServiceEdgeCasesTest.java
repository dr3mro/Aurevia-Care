package com.aurevia.staff;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link StaffInvitationService} (IAM-02, ARC-02).
 *
 * <p>Exercises input bounds, Unicode handling and concealment decisions that the neighbouring
 * invitation tests do not cover. Mock-backed empty store results in this class prove only the
 * service's concealment/pass-through decision; they do not prove PostgreSQL FORCE RLS or
 * cross-tenant isolation. Real-PostgreSQL isolation/concealment evidence exists in
 * {@code StaffInvitationIntegrationTest#expiredRevokedReusedAndWrongTenantTokensAreRejected}
 * (wrong-tenant token acceptance rejected with the same 409 outcome) and in the staff
 * store/integration tests that run against a real database.</p>
 *
 * <p>Not applicable (exact missing inputs, no fabricated tests): stale version — no version or
 * precondition field/parameter exists on {@code StaffInvitationService}; idempotency key — no
 * idempotency-key input exists (nearest real protections already tested: existing-subject
 * conflict, {@code DuplicateKeyException} race handling, atomic single-use token acceptance);
 * midnight/DST/facility time zone — no date/timezone field exists (service uses injected
 * {@link Clock#instant()} plus {@code ttlSeconds} only; TTL bounds are covered here and in the
 * neighbouring test).</p>
 */
class StaffInvitationServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";
    private static final String FACILITY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String INVITATION = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final Instant NOW = Instant.parse("2026-11-21T12:00:00Z");

    private StaffInvitationStore store;
    private StaffRepository staff;
    private TransactionTemplate transactions;
    private StaffInvitationService service;

    /** Wires a synchronous transaction and a synthetic tenant admin context. */
    @BeforeEach
    void setUp() {
        store = mock(StaffInvitationStore.class);
        staff = mock(StaffRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new StaffInvitationService(store, staff, new ActionPolicy(), transactions,
                Clock.fixed(NOW, ZoneOffset.UTC));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "STAFF_ADMIN", "corr-1"));
    }

    /** Clears tenant context so no identity leaks between tests. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized() {
        when(staff.hasActiveMembership(ACTOR)).thenReturn(true);
        when(staff.activeRoles(ACTOR)).thenReturn(List.of("tenant_admin"));
    }

    /** Empty subject is rejected before any invitation write (pre-transaction validation). */
    @Test
    void createRejectsEmptySubject() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.create("", "Name", FACILITY, List.of("reception"), 600L));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    /** Arabic script is not a canonical subject key and is rejected. */
    @Test
    void createRejectsArabicSubject() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.create("مريض", "Name", FACILITY, List.of("reception"), 600L));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    /** An emoji is not a canonical subject key and is rejected. */
    @Test
    void createRejectsEmojiSubject() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.create("nurse🙂", "Name", FACILITY, List.of("reception"), 600L));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    /** A 64-character subject is at the canonical maximum and is accepted. */
    @Test
    void createAcceptsMaxLengthSubject() {
        String subject = "a".repeat(64);
        authorized();
        when(staff.findUserIdBySubject(subject)).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq(subject), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create(subject, "Name", FACILITY, List.of("reception"), 600L);

        assertEquals(subject, issue.subject());
        verify(staff).appendAudit(TenantContext.current(), "STAFF_INVITATION_CREATE", subject, "SUCCESS");
    }

    /** A 200-character display name is at the maximum and is accepted. */
    @Test
    void createAcceptsMaxLengthDisplayName() {
        String displayName = "x".repeat(200);
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", displayName, FACILITY,
                List.of("reception"), 600L);

        assertEquals("new-staff-a", issue.subject());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600)));
    }

    /** An empty display name is rejected (distinct from null/whitespace). */
    @Test
    void createRejectsEmptyDisplayName() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.create("new-staff-a", "", FACILITY, List.of("reception"), 600L));
        assertEquals(422, error.status());
        assertEquals("INVALID_DISPLAY_NAME", error.code());
        verify(store, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    /** Arabic display names are accepted when length and blank rules pass. */
    @Test
    void createAcceptsArabicDisplayName() {
        String displayName = "ممرض تجريبي";
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", displayName, FACILITY,
                List.of("reception"), 600L);

        assertEquals("new-staff-a", issue.subject());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600)));
    }

    /** A right-to-left mark inside a display name is accepted (length/blank pass). */
    @Test
    void createAcceptsDisplayNameWithRtlMark() {
        String displayName = "name\u200Ftest";
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", displayName, FACILITY,
                List.of("reception"), 600L);

        assertEquals("new-staff-a", issue.subject());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600)));
    }

    /** An emoji in a display name is accepted (length/blank pass). */
    @Test
    void createAcceptsDisplayNameWithEmoji() {
        String displayName = "Nurse 🙂";
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", displayName, FACILITY,
                List.of("reception"), 600L);

        assertEquals("new-staff-a", issue.subject());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq(displayName), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(600)));
    }

    /** Minimum TTL boundary (60 seconds) is accepted and used for expiry. */
    @Test
    void createAcceptsMinTtlBoundary() {
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(60))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", "Name", FACILITY, List.of("reception"), 60L);

        assertEquals(NOW.plusSeconds(60).toString(), issue.expiresAt());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(60)));
    }

    /** Maximum TTL boundary (86400 seconds) is accepted and used for expiry. */
    @Test
    void createAcceptsMaxTtlBoundary() {
        authorized();
        when(staff.findUserIdBySubject("new-staff-a")).thenReturn(Optional.empty());
        when(store.insert(eq(ORG), any(), eq("new-staff-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(86_400))))
                .thenReturn(1);

        StaffInvitationIssue issue = service.create("new-staff-a", "Name", FACILITY, List.of("reception"), 86_400L);

        assertEquals(NOW.plusSeconds(86_400).toString(), issue.expiresAt());
        verify(store).insert(eq(ORG), any(), eq("new-staff-a"), eq("Name"), eq(FACILITY),
                eq(List.of("reception")), eq(ACTOR), any(), eq(NOW.plusSeconds(86_400)));
    }

    /**
     * When the tenant-scoped store returns no rows, the service returns an empty list and audits
     * success. This mock proves the service pass-through decision only; tenant filtering/isolation
     * is enforced by store/RLS and is proven by real-PostgreSQL integration tests (not by this mock).
     */
    @Test
    void listPendingReturnsEmptyWhenTenantScopedStoreReturnsNoRows() {
        authorized();
        when(store.findPending()).thenReturn(List.of());

        List<StaffInvitation> result = service.listPending();

        assertTrue(result.isEmpty());
        verify(staff).appendAudit(TenantContext.current(), "STAFF_INVITATION_LIST", "ALL", "SUCCESS");
    }

    /**
     * An unknown or cross-tenant invitation id is concealed as not found when the tenant-scoped
     * store returns empty. This mock proves the service concealment decision only (same 404/NOT_FOUND
     * outcome); PostgreSQL FORCE RLS/cross-tenant isolation is enforced by tenant-scoped store/RLS and
     * proven by real-PostgreSQL integration/store tests, not by this mock.
     */
    @Test
    void revokeConcealsUnknownOrCrossTenantIdentifierAsNotFound() {
        authorized();
        when(store.revoke(INVITATION)).thenReturn(Optional.empty());

        ApiException error = assertThrows(ApiException.class, () -> service.revoke(INVITATION));

        assertEquals(404, error.status());
        assertEquals("NOT_FOUND", error.code());
        verify(staff).appendAudit(TenantContext.current(), "STAFF_INVITATION_REVOKE", INVITATION, "NOT_FOUND");
    }

    /** A minimum-length 8-character token is accepted when the store consumes it. */
    @Test
    void acceptAcceptsMinLengthToken() {
        String token = "A2345678";
        when(store.accept(token)).thenReturn(Optional.of("new-staff-a"));

        StaffInvitationAcceptance acceptance = service.accept(token);

        assertEquals("new-staff-a", acceptance.subject());
        assertEquals("active", acceptance.status());
        verify(staff).appendAudit(TenantContext.current(), "STAFF_INVITATION_ACCEPT", "new-staff-a", "SUCCESS");
    }

    /** A maximum-length 128-character token is accepted when the store consumes it. */
    @Test
    void acceptAcceptsMaxLengthToken() {
        String token = "A".repeat(128);
        when(store.accept(token)).thenReturn(Optional.of("new-staff-a"));

        StaffInvitationAcceptance acceptance = service.accept(token);

        assertEquals("new-staff-a", acceptance.subject());
        assertEquals("active", acceptance.status());
        verify(staff).appendAudit(TenantContext.current(), "STAFF_INVITATION_ACCEPT", "new-staff-a", "SUCCESS");
    }

    /** A non-ASCII/emoji token is rejected before any store lookup. */
    @Test
    void acceptRejectsEmojiToken() {
        ApiException error = assertThrows(ApiException.class, () -> service.accept("token🙂abc"));

        assertEquals(422, error.status());
        assertEquals("INVALID_TOKEN", error.code());
        verify(store, never()).accept(any());
    }
}
