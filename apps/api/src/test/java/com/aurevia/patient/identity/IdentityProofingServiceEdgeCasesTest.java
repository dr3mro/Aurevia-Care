package com.aurevia.patient.identity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.tenant.TenantContext;

/**
 * Missing edge-case coverage for {@link IdentityProofingService} (IAM-05, PAT-01, ARC-02).
 *
 * <p>These tests pin service-level input validation, role denial, tenant-concealment and
 * replay behavior to today's code without changing production behavior. Cases that the service
 * does not model (version precondition, idempotency key, date/timezone field) are recorded as
 * not applicable in the task notes rather than fabricated here.</p>
 */
@ExtendWith(MockitoExtension.class)
class IdentityProofingServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String CHART = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String STAFF = "registrar-a";
    private static final String SUBJECT = "patient.one";

    @Mock
    private IdentityProofingRepository repository;
    @Mock
    private IdentityActionPolicy policy;

    private IdentityProofingService service;

    @BeforeEach
    void setUp() {
        service = new IdentityProofingService(repository, policy,
                new TransactionTemplate(new PassthroughTransactionManager()));
        TenantContext.set(new TenantContext(ORG, STAFF, "PATIENT_IDENTITY", "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Runs callbacks directly so DB-less tests exercise service logic deterministically. */
    private static final class PassthroughTransactionManager implements PlatformTransactionManager {
        @Override
        public TransactionStatus getTransaction(TransactionDefinition definition) {
            return new SimpleTransactionStatus();
        }

        @Override
        public void commit(TransactionStatus status) {
            // no durable state in unit tests
        }

        @Override
        public void rollback(TransactionStatus status) {
            // no durable state in unit tests
        }
    }

    private void staffAllowed(String action) {
        when(repository.hasActiveMembership(STAFF)).thenReturn(true);
        when(repository.activeRoles(STAFF)).thenReturn(List.of("tenant_admin"));
        when(policy.allows(action, "tenant_admin")).thenReturn(true);
    }

    private ApiException expect(int status, String code, org.junit.jupiter.api.function.Executable action) {
        ApiException failure = assertThrows(ApiException.class, action);
        assertEquals(status, failure.status());
        assertEquals(code, failure.code());
        return failure;
    }

    @Test
    void emptyStringsAreRejectedBeforeAnyWrite() {
        // Empty differs from null: require() rejects both through the same pattern gate.
        expect(422, "INVALID_SUBJECT", () -> service.enroll("", "Patient One"));
        expect(422, "INVALID_NAME", () -> service.enroll("patient.one", ""));
        expect(422, "INVALID_SUBJECT", () -> service.issueInvitation("", CHART, "LINK", 600L));
        expect(422, "INVALID_CHART_ID", () -> service.issueInvitation("patient.one", "", "LINK", 600L));
        expect(422, "INVALID_TOKEN", () -> service.linkWithInvitation(""));
        expect(422, "INVALID_SUBJECT", () -> service.unlink("", CHART, "reason"));
        expect(422, "INVALID_CHART_ID", () -> service.unlink("patient.one", "", "reason"));
        expect(422, "INVALID_REASON", () -> service.unlink("patient.one", CHART, ""));
        expect(422, "INVALID_SUBJECT", () -> service.reverify("", CHART, "reason"));
        expect(422, "INVALID_CHART_ID", () -> service.reverify("patient.one", "", "reason"));
        expect(422, "INVALID_REASON", () -> service.reverify("patient.one", CHART, ""));
        expect(422, "INVALID_SUBJECT", () -> service.hasAccess("", CHART));
        expect(422, "INVALID_CHART_ID", () -> service.hasAccess("patient.one", ""));
        expect(422, "INVALID_SUBJECT", () -> service.links(""));
        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).insertAccount(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void maximumLengthInputsAreAcceptedAtTheBoundary() {
        // Display name allows 120 chars; proving acceptance means validation passes and the command proceeds.
        String maxName = "A".repeat(120);
        staffAllowed(IdentityActionPolicy.ACCOUNT_ENROLL);
        when(repository.accountExists(SUBJECT)).thenReturn(false);
        when(repository.findAccount(SUBJECT))
                .thenReturn(Optional.of(new PatientAccount("acct-1", SUBJECT, maxName)));
        PatientAccount account = service.enroll(SUBJECT, maxName);
        assertEquals(maxName, account.displayName());

        // Reason allows 120 chars; unlink reaches the not-found branch after validation.
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_IDENTITY", "corr-edge-self"));
        when(repository.accountExists(SUBJECT)).thenReturn(true);
        when(repository.currentLink(SUBJECT, CHART)).thenReturn(Optional.empty());
        String maxReason = "r".repeat(120);
        expect(404, "LINK_NOT_FOUND", () -> service.unlink(SUBJECT, CHART, maxReason));

        // Token allows 128 chars; validation passes and the request reaches invitation lookup.
        when(repository.findInvitation("t".repeat(128))).thenReturn(Optional.empty());
        expect(404, "INVITATION_NOT_FOUND", () -> service.linkWithInvitation("t".repeat(128)));

        // TTL boundaries 60 and 86400 are accepted.
        TenantContext.set(new TenantContext(ORG, STAFF, "PATIENT_IDENTITY", "corr-edge-ttl"));
        staffAllowed(IdentityActionPolicy.INVITATION_ISSUE);
        when(repository.accountExists(SUBJECT)).thenReturn(true);
        when(repository.chartExists(CHART)).thenReturn(true);
        InvitationIssue minTtl = service.issueInvitation(SUBJECT, CHART, "LINK", 60L);
        InvitationIssue maxTtl = service.issueInvitation(SUBJECT, CHART, "LINK", 86_400L);
        assertNotNull(minTtl.token());
        assertNotNull(maxTtl.token());
        verify(repository).insertInvitation(eq(ORG), anyString(), eq(SUBJECT), eq(CHART), eq("LINK"), anyString(), eq(60L));
        verify(repository).insertInvitation(eq(ORG), anyString(), eq(SUBJECT), eq(CHART), eq("LINK"), anyString(), eq(86_400L));
    }

    @Test
    void overMaximumAndBelowMinimumBoundsAreRejected() {
        expect(422, "INVALID_NAME", () -> service.enroll("patient.one", "A".repeat(121)));
        expect(422, "INVALID_REASON", () -> service.unlink("patient.one", CHART, "r".repeat(121)));
        expect(422, "INVALID_TOKEN", () -> service.linkWithInvitation("t".repeat(129)));
        expect(422, "INVALID_TTL", () -> service.issueInvitation("patient.one", CHART, "LINK", 59L));
        expect(422, "INVALID_TTL", () -> service.issueInvitation("patient.one", CHART, "LINK", 86_401L));
    }

    @Test
    void arabicDisplayNameIsAcceptedAndUnsafeUnicodeIsRejected() {
        // DISPLAY_NAME allows Unicode letters/marks; Arabic is a real \p{L} case.
        staffAllowed(IdentityActionPolicy.ACCOUNT_ENROLL);
        String arabicName = "\u0645\u0631\u064A\u0645 \u0639\u0644\u064A";
        when(repository.accountExists("patient.ar")).thenReturn(false);
        when(repository.findAccount("patient.ar"))
                .thenReturn(Optional.of(new PatientAccount("acct-ar", "patient.ar", arabicName)));
        PatientAccount account = service.enroll("patient.ar", arabicName);
        assertEquals(arabicName, account.displayName());

        // RTL mark (U+200F, category Cf) and emoji are not allowed by the display-name pattern.
        expect(422, "INVALID_NAME", () -> service.enroll("patient.one", "Name\u200F"));
        expect(422, "INVALID_NAME", () -> service.enroll("patient.one", "Name😀"));

        // Reason is ASCII-only by design; Arabic and emoji must be rejected.
        expect(422, "INVALID_REASON", () -> service.unlink("patient.one", CHART, "سبب"));
        expect(422, "INVALID_REASON", () -> service.unlink("patient.one", CHART, "reason😀"));

        // Subject is a bounded lowercase key; Arabic/RTL is rejected.
        expect(422, "INVALID_SUBJECT", () -> service.enroll("\u0645\u0631\u064A\u0636", "Patient One"));
    }

    @Test
    void wrongRoleIsDeniedForStaffIdentityCommands() {
        // Clinician has no identity-proofing permission; denial is audited and no write occurs.
        when(repository.hasActiveMembership(STAFF)).thenReturn(true);
        when(repository.activeRoles(STAFF)).thenReturn(List.of("clinician"));
        when(policy.allows(IdentityActionPolicy.ACCOUNT_ENROLL, "clinician")).thenReturn(false);
        expect(403, "FORBIDDEN", () -> service.enroll("patient.one", "Patient One"));
        verify(repository).appendAudit(any(), eq("ACCOUNT_ENROLL"), eq("patient.one"), eq("DENIED"));

        when(policy.allows(IdentityActionPolicy.INVITATION_ISSUE, "clinician")).thenReturn(false);
        expect(403, "FORBIDDEN", () -> service.issueInvitation("patient.one", CHART, "LINK", 600L));
        verify(repository).appendAudit(any(), eq("INVITATION_ISSUE"), eq(CHART), eq("DENIED"));

        when(policy.allows(IdentityActionPolicy.LINK_READ, "clinician")).thenReturn(false);
        expect(403, "FORBIDDEN", () -> service.links("patient.two"));
        verify(repository).appendAudit(any(), eq("LINK_READ"), eq("ME"), eq("DENIED"));
        verify(repository, never()).insertAccount(anyString(), anyString(), anyString(), anyString());
        verify(repository, never()).insertInvitation(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyLong());
    }

    @Test
    void crossTenantIdentifiersAreConcealedAsNotFound() {
        // Service-level concealment: a tenant-filtered repository returns empty/false and the
        // service responds 404 (not 403). This does not prove PostgreSQL FORCE RLS by itself.
        staffAllowed(IdentityActionPolicy.INVITATION_ISSUE);
        when(repository.accountExists(SUBJECT)).thenReturn(true);
        when(repository.chartExists(CHART)).thenReturn(false);
        expect(404, "CHART_NOT_FOUND",
                () -> service.issueInvitation(SUBJECT, CHART, "LINK", 600L));
        verify(repository).appendAudit(any(), eq("INVITATION_ISSUE"), eq(CHART), eq("NOT_FOUND"));

        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_IDENTITY", "corr-edge-claim"));
        when(repository.accountExists(SUBJECT)).thenReturn(true);
        when(repository.findInvitation("cross-tenant-token")).thenReturn(Optional.empty());
        expect(404, "INVITATION_NOT_FOUND", () -> service.linkWithInvitation("cross-tenant-token"));
        verify(repository).appendAudit(any(), eq("CHART_LINK"), eq("ME"), eq("NOT_FOUND"));
    }

    @Test
    void nullInputsAreRejectedForFieldsNotCoveredByExistingTests() {
        expect(422, "INVALID_NAME", () -> service.enroll("patient.one", null));
        expect(422, "INVALID_CHART_ID", () -> service.issueInvitation("patient.one", null, "LINK", 600L));
        expect(422, "INVALID_SUBJECT", () -> service.unlink(null, CHART, "reason"));
        expect(422, "INVALID_CHART_ID", () -> service.unlink("patient.one", null, "reason"));
        expect(422, "INVALID_REASON", () -> service.unlink("patient.one", CHART, null));
        expect(422, "INVALID_SUBJECT", () -> service.reverify(null, CHART, "reason"));
        expect(422, "INVALID_CHART_ID", () -> service.reverify("patient.one", null, "reason"));
        expect(422, "INVALID_REASON", () -> service.reverify("patient.one", CHART, null));
        expect(422, "INVALID_CHART_ID", () -> service.hasAccess("patient.one", null));
        verify(repository, never()).hasActiveMembership(anyString());
    }

    @Test
    void emptyPurposeIsRejectedLikeNullPurpose() {
        // Null purpose is covered by existing coverage test; empty string exercises the same guard.
        expect(422, "INVALID_PURPOSE", () -> service.issueInvitation("patient.one", CHART, "", 600L));
    }
}
