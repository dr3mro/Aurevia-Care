package com.aurevia.messaging.enrollment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.enrollment.EnrollmentContract;
import com.aurevia.messaging.enrollment.EnrollmentContract.AccessToken;
import com.aurevia.messaging.enrollment.EnrollmentContract.AccountState;
import com.aurevia.messaging.enrollment.EnrollmentContract.CaseState;
import com.aurevia.messaging.enrollment.EnrollmentContract.ChangeContactRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.EnrollRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.Invitation;
import com.aurevia.messaging.enrollment.EnrollmentContract.InvitationState;
import com.aurevia.messaging.enrollment.EnrollmentContract.IssueInvitationRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.OpenCaseRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.PatientAccount;
import com.aurevia.messaging.enrollment.EnrollmentContract.RecoverRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.RelationshipRef;
import com.aurevia.messaging.enrollment.EnrollmentContract.SensitiveAction;
import com.aurevia.messaging.enrollment.EnrollmentContract.SensitiveChangeRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.SupportCase;
import com.aurevia.messaging.enrollment.EnrollmentContract.SupportKind;

/**
 * Edge-case coverage for {@link com.aurevia.messaging.enrollment.PatientAccessService}.
 *
 * <p>These tests pin only behavior the service has today: input validation
 * boundaries, Unicode-safe text handling, role denial without mutation,
 * tenant-scoped lookups that conceal foreign identifiers as 404, sequential
 * reuse rejection for single-use credentials, and instant-based expiry across
 * midnight and daylight-saving clock shifts. No production code is changed.</p>
 */
class PatientAccessServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String CHART = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ACCOUNT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String SUBJECT = "syn-patient";
    private static final String FACTS = "site-verified-facts";
    private static final Instant NOW = Instant.parse("2026-03-29T01:30:00Z");

    @Test
    void blankAndNullInputsAreRejectedWithStableCodes() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessService service = service(store, NOW);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        PatientAccessActor staff = PatientAccessActor.of(ORG_A, "syn-staff", EnrollmentActions.RECEPTION);

        assertApi(422, "INVALID_CHARTID", () -> service.issueInvitation(staff,
                new IssueInvitationRequest("   ", new RelationshipRef("rel-1", true), FACTS, null)));
        assertApi(422, "INVALID_FACTDIGEST", () -> service.issueInvitation(staff,
                new IssueInvitationRequest(CHART, new RelationshipRef("rel-1", true), " ", null)));
        assertApi(422, "INVALID_CODE", () -> service.enroll(patient, new EnrollRequest(null, FACTS)));
        assertApi(422, "INVALID_FACTDIGEST", () -> service.enroll(patient, new EnrollRequest("code", null)));
        assertApi(422, "INVALID_PURPOSE", () -> service.issueReauth(patient, ""));
        assertApi(422, "INVALID_PURPOSE", () -> service.issueReauth(patient, "   "));
        assertApi(422, "INVALID_SUMMARY", () -> service.openCase(patient,
                new OpenCaseRequest(SUBJECT, SupportKind.ACCESSIBILITY, null)));
        assertApi(422, "INVALID_SUMMARY", () -> service.openCase(patient,
                new OpenCaseRequest(SUBJECT, SupportKind.ACCESSIBILITY, "  ")));
    }

    @Test
    void maximumLengthIsAcceptedAndOverMaximumIsRejected() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessService service = service(store, NOW);
        PatientAccessActor staff = PatientAccessActor.of(ORG_A, "syn-staff", EnrollmentActions.RECEPTION);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        when(store.supportCases(ORG_A)).thenReturn(java.util.List.of());

        String maxSummary = "a".repeat(500);
        String overSummary = "a".repeat(501);
        String maxPurpose = "p".repeat(64);
        String overPurpose = "p".repeat(65);
        String maxToken = "t".repeat(128);
        String overToken = "t".repeat(129);
        String maxDigest = "d".repeat(1024);
        String overDigest = "d".repeat(1025);

        // Boundary acceptance: max-length summary is accepted by openCase.
        SupportCase opened = service.openCase(patient,
                new OpenCaseRequest(SUBJECT, SupportKind.RECORD_ACCESS, maxSummary));
        assertEquals(maxSummary, opened.summary());

        // Boundary acceptance: max-length purpose is accepted by issueReauth.
        AccessToken reauth = service.issueReauth(patient, maxPurpose);
        assertEquals(maxPurpose, reauth.purpose());

        // Over-maximum rejection.
        assertApi(422, "INVALID_SUMMARY", () -> service.openCase(patient,
                new OpenCaseRequest(SUBJECT, SupportKind.RECORD_ACCESS, overSummary)));
        assertApi(422, "INVALID_PURPOSE", () -> service.issueReauth(patient, overPurpose));

        assertApi(422, "INVALID_CODE", () -> service.enroll(patient, new EnrollRequest(overToken, FACTS)));
        assertApi(422, "INVALID_FACTDIGEST", () -> service.enroll(patient, new EnrollRequest(maxToken, overDigest)));

        // Max-length token/code and digest are syntactically accepted (then fail on lookup), not rejected as invalid format.
        ApiException missingCode = assertThrows(ApiException.class,
                () -> service.enroll(patient, new EnrollRequest(maxToken, maxDigest)));
        assertEquals(404, missingCode.status());
        assertEquals("NOT_FOUND", missingCode.code());
    }

    @Test
    void unicodeTextIsAcceptedAndPreservedInAllowedFields() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessService service = service(store, NOW);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        PatientAccessActor support = PatientAccessActor.of(ORG_A, "syn-support", EnrollmentActions.SUPPORT_AGENT);
        when(store.supportCases(ORG_A)).thenReturn(java.util.List.of());

        String rtlSummary = "طلب مساعدة \u200F🙂";
        SupportCase opened = service.openCase(patient,
                new OpenCaseRequest(SUBJECT, SupportKind.ACCESSIBILITY, rtlSummary));
        assertEquals(rtlSummary, opened.summary());

        String emojiPurpose = "تأكيد\u200F🙂";
        AccessToken reauth = service.issueReauth(patient, emojiPurpose);
        assertEquals(emojiPurpose, reauth.purpose());

        SupportCase existing = new SupportCase("cccccccc-cccc-cccc-cccc-cccccccccccc", ORG_A, SUBJECT,
                SupportKind.ACCESSIBILITY, rtlSummary, CaseState.OPEN, null, NOW);
        when(store.supportCase(ORG_A, existing.id())).thenReturn(Optional.of(existing));
        SupportCase assigned = service.assignCase(support, existing.id(), "موظف \u200F🙂");
        assertEquals("موظف \u200F🙂", assigned.assignee());

        SupportCase inReview = new SupportCase(existing.id(), ORG_A, SUBJECT,
                SupportKind.ACCESSIBILITY, rtlSummary, CaseState.IN_REVIEW, "موظف \u200F🙂", NOW);
        when(store.supportCase(ORG_A, existing.id())).thenReturn(Optional.of(inReview));
        SupportCase resolved = service.resolveCase(support, existing.id(), "تم \u200F✅");
        assertEquals("تم \u200F✅", resolved.summary());
    }

    @Test
    void wrongRoleIsDeniedAndAuditedWithoutMutatingStore() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessService service = service(store, NOW);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        PatientAccessActor clinician = PatientAccessActor.of(ORG_A, "syn-clinician", "clinician");

        assertApi(403, "FORBIDDEN", () -> service.issueInvitation(patient,
                new IssueInvitationRequest(CHART, new RelationshipRef("rel-1", true), FACTS, null)));
        assertApi(403, "FORBIDDEN", () -> service.unlock(clinician, ACCOUNT));
        assertApi(403, "FORBIDDEN", () -> service.issueRecovery(clinician, ACCOUNT));
        assertApi(403, "FORBIDDEN", () -> service.changeStaffContact(patient,
                new ChangeContactRequest(ACCOUNT, "contact")));
        assertApi(403, "FORBIDDEN", () -> service.audit(clinician));

        verify(store, never()).putInvitation(anyString(), any());
        verify(store, never()).putAccount(anyString(), any());
        verify(store, never()).putToken(anyString(), any());
        verify(store, never()).putSupportCase(anyString(), any());
        verify(store, never()).consumeInvitation(anyString(), anyString());
        verify(store, never()).consumeToken(anyString(), anyString());
        verify(store, never()).recordInvitationFailure(anyString(), anyString(), anyInt());
        verify(store, never()).appendNotification(any());
        verify(store, org.mockito.Mockito.times(5)).appendAudit(any(EnrollmentContract.AccessEvent.class));
    }

    @Test
    void crossTenantIdentifierIsLookedUpInActorTenantAndConcealedAsNotFound() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessService service = service(store, NOW);
        PatientAccessActor otherTenant = PatientAccessActor.of(ORG_B, "syn-patient-b", EnrollmentActions.PATIENT);
        when(store.account(ORG_B, ACCOUNT)).thenReturn(Optional.empty());
        when(store.invitation(ORG_B, "foreign-code")).thenReturn(Optional.empty());
        when(store.supportCase(ORG_B, "dddddddd-dddd-dddd-dddd-dddddddddddd")).thenReturn(Optional.empty());

        ApiException missingAccount = assertThrows(ApiException.class,
                () -> service.checkChartAccess(otherTenant, ACCOUNT, CHART));
        assertEquals(404, missingAccount.status());
        assertEquals("NOT_FOUND", missingAccount.code());

        ApiException missingInvitation = assertThrows(ApiException.class,
                () -> service.enroll(otherTenant, new EnrollRequest("foreign-code", FACTS)));
        assertEquals(404, missingInvitation.status());
        assertEquals("NOT_FOUND", missingInvitation.code());

        ApiException missingCase = assertThrows(ApiException.class,
                () -> service.assignCase(PatientAccessActor.of(ORG_B, "syn-admin", EnrollmentActions.TENANT_ADMIN),
                        "dddddddd-dddd-dddd-dddd-dddddddddddd", "owner"));
        assertEquals(404, missingCase.status());
        assertEquals("NOT_FOUND", missingCase.code());

        verify(store).account(ORG_B, ACCOUNT);
        verify(store).invitation(ORG_B, "foreign-code");
        verify(store).supportCase(ORG_B, "dddddddd-dddd-dddd-dddd-dddddddddddd");
        verify(store, never()).account(eq(ORG_A), anyString());
        verify(store, never()).putAccount(anyString(), any());
        verify(store, never()).consumeInvitation(anyString(), anyString());
        verify(store, never()).putSupportCase(anyString(), any());
    }

    @Test
    void expiryIsEvaluatedByInstantAtMidnightAndDstShiftBoundaries() {
        // DST spring-forward instant in US/Eastern (2026-03-08T02:00 local does not exist;
        // 06:30Z is 01:30 EST, 07:30Z is 03:30 EDT). The service compares Instant only.
        Instant beforeSpringForward = Instant.parse("2026-03-08T06:30:00Z");
        Instant atSpringForward = Instant.parse("2026-03-08T07:00:00Z");
        Instant afterSpringForward = Instant.parse("2026-03-08T07:30:00Z");

        PatientAccessStore store = mock(PatientAccessStore.class);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        String digest = digestFor("midnight-facts");

        Invitation expiresAtSpringForward = new Invitation("code-midnight", ORG_A, CHART, digest,
                atSpringForward, InvitationState.PENDING, 0, "reception", beforeSpringForward);
        when(store.invitation(ORG_A, "code-midnight")).thenReturn(Optional.of(expiresAtSpringForward));

        // At the exact expiry instant the invitation is not accepted (expiresAt must be after now).
        PatientAccessService atBoundary = service(store, atSpringForward);
        ApiException expiredAtBoundary = assertThrows(ApiException.class,
                () -> atBoundary.enroll(patient, new EnrollRequest("code-midnight", "midnight-facts")));
        assertEquals(409, expiredAtBoundary.status());
        assertEquals("INVITATION_EXPIRED", expiredAtBoundary.code());

        // One second before the DST-shift instant the same invitation is still valid.
        PatientAccessService beforeBoundary = service(store, beforeSpringForward);
        when(store.consumeInvitation(ORG_A, "code-midnight")).thenReturn(true);
        PatientAccount enrolled = beforeBoundary.enroll(patient, new EnrollRequest("code-midnight", "midnight-facts"));
        assertEquals(AccountState.ACTIVE, enrolled.state());

        // A token that expires at a midnight boundary is rejected at that instant.
        Instant midnight = Instant.parse("2026-01-01T00:00:00Z");
        PatientAccessService atMidnight = service(store, midnight);
        PatientAccount account = new PatientAccount(ACCOUNT, ORG_A, SUBJECT, Set.of(CHART), digestFor(FACTS),
                AccountState.ACTIVE, 0, null, Instant.parse("2025-12-31T23:59:59Z"));
        when(store.account(ORG_A, ACCOUNT)).thenReturn(Optional.of(account));
        AccessToken expiredReauth = new AccessToken("tok-2", ORG_A, SUBJECT, SensitiveAction.UNLINK_CHART.wire(),
                midnight, false);
        when(store.token(ORG_A, "tok-2")).thenReturn(Optional.of(expiredReauth));
        ApiException stale = assertThrows(ApiException.class,
                () -> atMidnight.sensitiveChange(patient,
                        new SensitiveChangeRequest(ACCOUNT, SensitiveAction.UNLINK_CHART, "tok-2", CHART)));
        assertEquals(401, stale.status());
        assertEquals("STALE_REAUTH", stale.code());

        // After the DST shift the instant comparison is unchanged: a future expiry is accepted.
        AccessToken validAfterShift = new AccessToken("tok-3", ORG_A, SUBJECT, SensitiveAction.UNLINK_CHART.wire(),
                afterSpringForward.plusSeconds(60), false);
        when(store.token(ORG_A, "tok-3")).thenReturn(Optional.of(validAfterShift));
        when(store.consumeToken(ORG_A, "tok-3")).thenReturn(true);
        PatientAccessService afterShift = service(store, afterSpringForward);
        PatientAccount updated = afterShift.sensitiveChange(patient,
                new SensitiveChangeRequest(ACCOUNT, SensitiveAction.UNLINK_CHART, "tok-3", CHART));
        assertTrue(updated.linkedChartIds().isEmpty());
        verify(store).consumeToken(ORG_A, "tok-3");
    }

    @Test
    void usedRecoveryTokenIsRejectedOnSequentialReuse() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        Instant now = Instant.parse("2026-06-01T12:00:00Z");
        PatientAccessService service = service(store, now);
        PatientAccessActor patient = PatientAccessActor.of(ORG_A, SUBJECT, EnrollmentActions.PATIENT);
        PatientAccount account = new PatientAccount(ACCOUNT, ORG_A, SUBJECT, Set.of(CHART), digestFor(FACTS),
                AccountState.ACTIVE, 0, null, now.minusSeconds(60));
        when(store.account(ORG_A, ACCOUNT)).thenReturn(Optional.of(account));
        AccessToken used = new AccessToken("recovery-code", ORG_A, SUBJECT, "recovery", now.plusSeconds(300), true);
        when(store.token(ORG_A, "recovery-code")).thenReturn(Optional.of(used));

        ApiException rejected = assertThrows(ApiException.class,
                () -> service.recover(patient, new RecoverRequest(ACCOUNT, "recovery-code", FACTS)));
        assertEquals(401, rejected.status());
        assertEquals("STALE_REAUTH", rejected.code());
        verify(store, never()).consumeToken(anyString(), anyString());
        verify(store, never()).putAccount(anyString(), any());
    }

    private static PatientAccessService service(PatientAccessStore store, Instant now) {
        return new PatientAccessService(store, new EnrollmentActions(), Clock.fixed(now, ZoneOffset.UTC));
    }

    private static String digestFor(String value) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder(bytes.length * 2);
            for (byte current : bytes) {
                result.append(Character.forDigit((current >> 4) & 0xf, 16));
                result.append(Character.forDigit(current & 0xf, 16));
            }
            return result.toString();
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static void assertApi(int status, String code,
                                  org.junit.jupiter.api.function.Executable action) {
        ApiException exception = assertThrows(ApiException.class, action);
        assertEquals(status, exception.status());
        assertEquals(code, exception.code());
    }
}
