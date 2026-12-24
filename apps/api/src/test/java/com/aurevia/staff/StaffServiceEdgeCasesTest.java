package com.aurevia.staff;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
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
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link StaffService} (IAM-02, ARC-02).
 *
 * <p>Exercises input bounds, Unicode handling and role/tenant denial branches that the
 * neighbouring service tests do not cover. Cases with no matching service input (version
 * precondition, idempotency key, date/time timezone) are intentionally not fabricated and
 * are recorded in the task notes as not applicable.</p>
 */
class StaffServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";
    private static final String TARGET = "target-a";

    private StaffRepository repository;
    private TransactionTemplate transactions;
    private StaffService service;

    /** Wires a synchronous transaction and a synthetic tenant admin context. */
    @BeforeEach
    void setUp() {
        repository = mock(StaffRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new StaffService(repository, new ActionPolicy(), transactions);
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
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("tenant_admin"));
    }

    private void actorIdentity() {
        when(repository.findUserIdBySubject(ACTOR)).thenReturn(Optional.of("actor-id"));
    }

    private StaffMember member(String subject, String displayName, String status) {
        return new StaffMember(subject, displayName, status, List.of("reception"));
    }

    /** Empty subject is rejected before invite work begins. */
    @Test
    void emptySubjectInviteRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.invite("", "Name", "reception"));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Empty subject is rejected before a read lookup. */
    @Test
    void emptySubjectGetRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.get(""));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Empty subject is rejected before deactivation. */
    @Test
    void emptySubjectDeactivateRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.deactivate(""));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Empty subject is rejected before history lookup. */
    @Test
    void emptySubjectHistoryRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.history(""));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Null subject is rejected on read (shared subject validation). */
    @Test
    void nullSubjectGetRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.get(null));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Null subject is rejected on deactivation (shared subject validation). */
    @Test
    void nullSubjectDeactivateRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.deactivate(null));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Null subject is rejected on history (shared subject validation). */
    @Test
    void nullSubjectHistoryRejected() {
        ApiException error = assertThrows(ApiException.class, () -> service.history(null));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** A 64-character subject is at the canonical maximum and is accepted. */
    @Test
    void maxLengthSubjectInviteAccepted() {
        String subject = "a".repeat(64);
        authorized();
        actorIdentity();
        when(repository.findUserIdBySubject(subject)).thenReturn(Optional.empty());
        when(repository.insertIdentity(ORG, subject, "Name")).thenReturn("target-id");
        when(repository.insertMembership(ORG, "target-id", "active")).thenReturn("membership-id");
        when(repository.findBySubject(subject)).thenReturn(Optional.of(member(subject, "Name", "active")));

        StaffMember result = service.invite(subject, "Name", "reception");

        assertEquals(subject, result.subject());
        verify(repository).appendAudit(TenantContext.current(), "STAFF_INVITE", subject, "SUCCESS");
    }

    /** A 200-character display name is at the maximum and is accepted. */
    @Test
    void maxLengthDisplayNameInviteAccepted() {
        String displayName = "x".repeat(200);
        authorized();
        actorIdentity();
        when(repository.findUserIdBySubject(TARGET)).thenReturn(Optional.empty());
        when(repository.insertIdentity(ORG, TARGET, displayName)).thenReturn("target-id");
        when(repository.insertMembership(ORG, "target-id", "active")).thenReturn("membership-id");
        when(repository.findBySubject(TARGET)).thenReturn(Optional.of(member(TARGET, displayName, "active")));

        StaffMember result = service.invite(TARGET, displayName, "reception");

        assertEquals(displayName, result.displayName());
    }

    /** An empty display name is rejected (distinct from blank whitespace). */
    @Test
    void emptyDisplayNameInviteRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.invite(TARGET, "", "reception"));
        assertEquals(422, error.status());
        assertEquals("INVALID_DISPLAY_NAME", error.code());
    }

    /** Arabic display names are accepted when length and blank rules pass. */
    @Test
    void unicodeDisplayNameArabicAccepted() {
        String displayName = "ممرض تجريبي";
        authorized();
        actorIdentity();
        when(repository.findUserIdBySubject(TARGET)).thenReturn(Optional.empty());
        when(repository.insertIdentity(ORG, TARGET, displayName)).thenReturn("target-id");
        when(repository.insertMembership(ORG, "target-id", "active")).thenReturn("membership-id");
        when(repository.findBySubject(TARGET)).thenReturn(Optional.of(member(TARGET, displayName, "active")));

        assertEquals(displayName, service.invite(TARGET, displayName, "reception").displayName());
    }

    /** A right-to-left mark inside a display name is accepted (length/blank pass). */
    @Test
    void unicodeDisplayNameRtlMarkAccepted() {
        String displayName = "name\u200Ftest";
        authorized();
        actorIdentity();
        when(repository.findUserIdBySubject(TARGET)).thenReturn(Optional.empty());
        when(repository.insertIdentity(ORG, TARGET, displayName)).thenReturn("target-id");
        when(repository.insertMembership(ORG, "target-id", "active")).thenReturn("membership-id");
        when(repository.findBySubject(TARGET)).thenReturn(Optional.of(member(TARGET, displayName, "active")));

        assertEquals(displayName, service.invite(TARGET, displayName, "reception").displayName());
    }

    /** An emoji in a display name is accepted (length/blank pass). */
    @Test
    void unicodeDisplayNameEmojiAccepted() {
        String displayName = "Nurse 🙂";
        authorized();
        actorIdentity();
        when(repository.findUserIdBySubject(TARGET)).thenReturn(Optional.empty());
        when(repository.insertIdentity(ORG, TARGET, displayName)).thenReturn("target-id");
        when(repository.insertMembership(ORG, "target-id", "active")).thenReturn("membership-id");
        when(repository.findBySubject(TARGET)).thenReturn(Optional.of(member(TARGET, displayName, "active")));

        assertEquals(displayName, service.invite(TARGET, displayName, "reception").displayName());
    }

    /** Arabic script is not a valid subject key and is rejected. */
    @Test
    void arabicSubjectRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.invite("مريض", "Name", "reception"));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** An emoji is not a valid subject key and is rejected. */
    @Test
    void emojiSubjectRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.invite("nurse🙂", "Name", "reception"));
        assertEquals(422, error.status());
        assertEquals("INVALID_SUBJECT", error.code());
    }

    /** Wrong role on deactivate is denied and audited (active membership, missing permission). */
    @Test
    void deactivateDeniedWrongRoleAndAudits() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException error = assertThrows(ApiException.class, () -> service.deactivate(TARGET));

        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        assertEquals("missing action permission", error.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "STAFF_DEACTIVATE", TARGET, "DENIED");
        verify(repository, never()).currentStatus(any());
    }

    /** Wrong role on get is denied and audited (active membership, missing permission). */
    @Test
    void getDeniedWrongRoleAndAudits() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException error = assertThrows(ApiException.class, () -> service.get(TARGET));

        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        assertEquals("missing action permission", error.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "STAFF_READ", TARGET, "DENIED");
        verify(repository, never()).findBySubject(any());
    }

    /** Wrong role on history is denied and audited (active membership, missing permission). */
    @Test
    void historyDeniedWrongRoleAndAudits() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException error = assertThrows(ApiException.class, () -> service.history(TARGET));

        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        assertEquals("missing action permission", error.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "STAFF_HISTORY", TARGET, "DENIED");
        verify(repository, never()).findBySubject(any());
    }
}
