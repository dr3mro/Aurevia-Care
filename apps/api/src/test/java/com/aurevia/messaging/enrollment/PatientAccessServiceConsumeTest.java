package com.aurevia.messaging.enrollment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.enrollment.EnrollmentContract.AccessToken;
import com.aurevia.messaging.enrollment.EnrollmentContract.AccountState;
import com.aurevia.messaging.enrollment.EnrollmentContract.EnrollRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.Invitation;
import com.aurevia.messaging.enrollment.EnrollmentContract.InvitationState;
import com.aurevia.messaging.enrollment.EnrollmentContract.PatientAccount;
import com.aurevia.messaging.enrollment.EnrollmentContract.RecoverRequest;
import com.aurevia.messaging.enrollment.EnrollmentContract.SensitiveAction;
import com.aurevia.messaging.enrollment.EnrollmentContract.SensitiveChangeRequest;

/**
 * Deterministic coverage of the atomic-consume failure branch in
 * {@link com.aurevia.messaging.enrollment.PatientAccessService}:
 * a request that loses the compare-and-set must not create an account.
 */
class PatientAccessServiceConsumeTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String CHART = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CODE = "opaque-code";
    private static final String FACTS = "site-verified-facts";
    private static final String ACCOUNT = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "syn-patient";
    private static final Instant NOW = Instant.parse("2026-11-21T12:00:00Z");

    @Test
    void aRequestThatLosesTheAtomicConsumeCannotEnroll() throws Exception {
        String factDigest = hex(MessageDigest.getInstance("SHA-256")
                .digest(FACTS.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        Invitation pending = new Invitation(CODE, ORG, CHART, factDigest, NOW.plusSeconds(600),
                InvitationState.PENDING, 0, "reception", NOW);
        PatientAccessStore store = mock(PatientAccessStore.class);
        when(store.invitation(ORG, CODE)).thenReturn(Optional.of(pending));
        when(store.consumeInvitation(ORG, CODE)).thenReturn(false);
        PatientAccessService service = new PatientAccessService(store, new EnrollmentActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        PatientAccessActor patient = PatientAccessActor.of(ORG, "syn-patient", EnrollmentActions.PATIENT);

        ApiException rejected = assertThrows(ApiException.class,
                () -> service.enroll(patient, new EnrollRequest(CODE, FACTS)));
        assertEquals(409, rejected.status());
        assertEquals("INVITATION_REUSED", rejected.code());
        verify(store, never()).putAccount(anyString(), any());
    }

    /**
     * A recovery that loses the atomic token consume to a concurrent request
     * must be refused as stale and must not restore the account.
     */
    @Test
    void aRequestThatLosesTheAtomicTokenConsumeCannotRecover() throws Exception {
        PatientAccessStore store = mock(PatientAccessStore.class);
        when(store.account(ORG, ACCOUNT)).thenReturn(Optional.of(activeAccount()));
        AccessToken token = new AccessToken("recovery-code", ORG, SUBJECT, "recovery",
                NOW.plusSeconds(300), false);
        when(store.token(ORG, "recovery-code")).thenReturn(Optional.of(token));
        when(store.consumeToken(ORG, "recovery-code")).thenReturn(false);
        PatientAccessService service = service(store);
        PatientAccessActor patient = PatientAccessActor.of(ORG, SUBJECT, EnrollmentActions.PATIENT);

        ApiException rejected = assertThrows(ApiException.class,
                () -> service.recover(patient, new RecoverRequest(ACCOUNT, "recovery-code", FACTS)));
        assertEquals(401, rejected.status());
        assertEquals("STALE_REAUTH", rejected.code());
        verify(store, never()).putAccount(anyString(), any());
    }

    /**
     * A sensitive change that loses the atomic token consume to a concurrent
     * request must be refused as stale, with no account mutation and no
     * success audit for the change that never happened.
     */
    @Test
    void aRequestThatLosesTheAtomicTokenConsumeCannotApplySensitiveChange() {
        PatientAccessStore store = mock(PatientAccessStore.class);
        when(store.account(ORG, ACCOUNT)).thenReturn(Optional.of(activeAccount()));
        AccessToken token = new AccessToken("tok-race", ORG, SUBJECT, SensitiveAction.UNLINK_CHART.wire(),
                NOW.plusSeconds(300), false);
        when(store.token(ORG, "tok-race")).thenReturn(Optional.of(token));
        when(store.consumeToken(ORG, "tok-race")).thenReturn(false);
        PatientAccessService service = service(store);
        PatientAccessActor patient = PatientAccessActor.of(ORG, SUBJECT, EnrollmentActions.PATIENT);

        ApiException rejected = assertThrows(ApiException.class,
                () -> service.sensitiveChange(patient,
                        new SensitiveChangeRequest(ACCOUNT, SensitiveAction.UNLINK_CHART, "tok-race", CHART)));
        assertEquals(401, rejected.status());
        assertEquals("STALE_REAUTH", rejected.code());
        verify(store, never()).putAccount(anyString(), any());
        verify(store, never()).appendAudit(any());
    }

    private static PatientAccessService service(PatientAccessStore store) {
        return new PatientAccessService(store, new EnrollmentActions(), Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static PatientAccount activeAccount() {
        try {
            String factDigest = hex(MessageDigest.getInstance("SHA-256")
                    .digest(FACTS.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            return new PatientAccount(ACCOUNT, ORG, SUBJECT, Set.of(CHART), factDigest,
                    AccountState.ACTIVE, 0, null, NOW.minusSeconds(60));
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte current : bytes) {
            result.append(Character.forDigit((current >> 4) & 0xf, 16));
            result.append(Character.forDigit(current & 0xf, 16));
        }
        return result.toString();
    }
}
