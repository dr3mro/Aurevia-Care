package com.aurevia.clinical.notes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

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
 * Edge-case unit tests for {@link ClinicalNoteService} (CLN-05, ARC-02).
 *
 * <p>These tests cover boundary inputs, Unicode pass-through, role/tenant
 * concealment, stale-version conflicts, the current no-idempotency-key
 * behavior, and effective-at timezone offsets that the existing service tests
 * do not exercise. They use only synthetic identifiers and content and assert
 * behavior the code has today.</p>
 */
class ClinicalNoteServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "clinician-a";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String NOTE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");

    private NoteRepository repository;
    private AuditAppender audit;
    private TransactionTemplate transactions;
    private ClinicalNoteService service;

    @BeforeEach
    void setUp() {
        repository = mock(NoteRepository.class);
        audit = mock(AuditAppender.class);
        transactions = mock(TransactionTemplate.class);
        service = new ClinicalNoteService(repository, transactions, audit,
                Clock.fixed(NOW, ZoneOffset.UTC));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, ClinicalNoteService.PURPOSE, "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(roles.length == 0
                ? new String[] {"clinician"} : roles));
    }

    private static ClinicalNoteRevision revision(NoteState state, int version, String title,
                                                 String content, String language, String author,
                                                 String attestation, String recipients,
                                                 String enteredErrorReason) {
        return new ClinicalNoteRevision(NOTE, version, state, PATIENT, null,
                title, content, language, "SOAP", 1,
                author, ACTOR, NOW.toString(), state.signatureBearing() ? NOW.toString() : null,
                state.signatureBearing() ? ACTOR : null, attestation,
                NoteChecksum.sha256(content), state == NoteState.AMENDMENT_DRAFT
                        || state == NoteState.ENTERED_IN_ERROR ? Integer.valueOf(version - 1) : null,
                enteredErrorReason, state == NoteState.ENTERED_IN_ERROR ? ACTOR : null,
                recipients, NOW.toString());
    }

    private static ClinicalNoteRevision draft(int version) {
        return revision(NoteState.DRAFT, version, "Visit note", "Clinical content", "en",
                "author-a", null, "[]", null);
    }

    private static ClinicalNoteRevision signed(int version) {
        return revision(NoteState.SIGNED, version, "Visit note", "Clinical content", "en",
                "author-a", "I attest", "[]", null);
    }

    private static ClinicalNoteRevision amendmentDraft(int version) {
        return revision(NoteState.AMENDMENT_DRAFT, version, "Visit note", "Clinical content", "en",
                "author-a", null, "[]", null);
    }

    private void willInsert() {
        when(repository.insert(eq(ORG), anyString(), any(RevisionInput.class))).thenReturn(1);
    }

    /**
     * Maximum-length fields accepted by the trust boundary are persisted on
     * createDraft (title 200, content 20000, clinicalAuthorSubject 128).
     */
    @Test
    void maxLengthInputsAcceptedOnCreateDraft() {
        String title200 = "t".repeat(200);
        String content20000 = "c".repeat(20000);
        String author128 = "a".repeat(128);

        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        willInsert();
        when(repository.current(anyString())).thenReturn(Optional.of(
                revision(NoteState.DRAFT, 1, title200, content20000, "en", author128, null, "[]", null)));

        ClinicalNoteRevision created = service.createDraft(PATIENT, null, title200, content20000,
                "en", "SOAP", 1, author128, null);
        assertEquals(title200, created.title());
        assertEquals(content20000, created.content());
        assertEquals(author128, created.clinicalAuthorSubject());
    }

    /**
     * Maximum-length title/content/attestation/reason/recipients are accepted
     * on update, sign, signAddendum and entered-in-error (boundary lengths).
     */
    @Test
    void maxLengthInputsAcceptedOnUpdateSignAndCorrection() {
        String title200 = "t".repeat(200);
        String content20000 = "c".repeat(20000);
        String author128 = "a".repeat(128);
        String attestation500 = "s".repeat(500);
        String reason200 = "r".repeat(200);
        String recipientsBoundary = "[\"" + "x".repeat(1996) + "\"]";
        assertEquals(2000, recipientsBoundary.length());

        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        willInsert();

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.DRAFT, 1, title200, content20000, "en", author128, null, "[]", null)),
                Optional.of(revision(NoteState.DRAFT, 2, title200, content20000, "en", author128, null, "[]", null)));
        ClinicalNoteRevision updated = service.updateDraft(NOTE, 1, title200, content20000);
        assertEquals(2, updated.version());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.DRAFT, 1, title200, content20000, "en", author128, null, "[]", null)),
                Optional.of(revision(NoteState.SIGNED, 2, title200, content20000, "en", author128, attestation500, "[]", null)));
        ClinicalNoteRevision signed = service.sign(NOTE, 1, attestation500);
        assertEquals(NoteState.SIGNED, signed.state());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.AMENDMENT_DRAFT, 2, title200, content20000, "en", author128, null, "[]", null)),
                Optional.of(revision(NoteState.ADDENDUM, 3, title200, content20000, "en", author128, attestation500, "[]", null)));
        ClinicalNoteRevision addendum = service.signAddendum(NOTE, 2, attestation500);
        assertEquals(NoteState.ADDENDUM, addendum.state());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.SIGNED, 2, title200, content20000, "en", author128, attestation500, "[]", null)),
                Optional.of(revision(NoteState.ENTERED_IN_ERROR, 3, title200, content20000, "en", author128,
                        attestation500, recipientsBoundary, reason200)));
        ClinicalNoteRevision corrected = service.markEnteredInError(NOTE, 2, reason200, recipientsBoundary);
        assertEquals(NoteState.ENTERED_IN_ERROR, corrected.state());
        assertEquals(reason200, corrected.enteredErrorReason());
        assertEquals(recipientsBoundary, corrected.affectedRecipients());
    }

    /**
     * Null/blank/malformed inputs are rejected with 422 INVALID_* codes before a
     * write. Covers null/blank title and content on updateDraft, null/blank
     * attestation on sign and signAddendum, null/blank reason and malformed
     * recipients on markEnteredInError, and malformed identifiers.
     */
    @Test
    void nullAndBlankInputsRejectedByPath() {
        authorized();
        when(repository.current(NOTE)).thenReturn(Optional.of(draft(1)));

        ApiException nullTitle = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, null, "Content"));
        assertEquals(422, nullTitle.status());
        assertEquals("INVALID_TITLE", nullTitle.code());

        ApiException blankTitle = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, "   ", "Content"));
        assertEquals(422, blankTitle.status());
        assertEquals("INVALID_TITLE", blankTitle.code());

        ApiException nullContent = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, "Title", null));
        assertEquals(422, nullContent.status());
        assertEquals("INVALID_CONTENT", nullContent.code());

        ApiException blankContent = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, "Title", "   "));
        assertEquals(422, blankContent.status());
        assertEquals("INVALID_CONTENT", blankContent.code());

        ApiException nullAttestation = assertThrows(ApiException.class,
                () -> service.sign(NOTE, 1, null));
        assertEquals(422, nullAttestation.status());
        assertEquals("INVALID_ATTESTATION", nullAttestation.code());

        ApiException blankAttestation = assertThrows(ApiException.class,
                () -> service.sign(NOTE, 1, "   "));
        assertEquals(422, blankAttestation.status());
        assertEquals("INVALID_ATTESTATION", blankAttestation.code());

        ApiException nullAddendumAttestation = assertThrows(ApiException.class,
                () -> service.signAddendum(NOTE, 1, null));
        assertEquals(422, nullAddendumAttestation.status());
        assertEquals("INVALID_ATTESTATION", nullAddendumAttestation.code());

        ApiException blankAddendumAttestation = assertThrows(ApiException.class,
                () -> service.signAddendum(NOTE, 1, "   "));
        assertEquals(422, blankAddendumAttestation.status());
        assertEquals("INVALID_ATTESTATION", blankAddendumAttestation.code());

        ApiException nullReason = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 1, null, "[]"));
        assertEquals(422, nullReason.status());
        assertEquals("INVALID_REASON", nullReason.code());

        ApiException blankReason = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 1, "   ", "[]"));
        assertEquals(422, blankReason.status());
        assertEquals("INVALID_REASON", blankReason.code());

        ApiException malformedRecipients = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 1, "reason", "not-json"));
        assertEquals(422, malformedRecipients.status());
        assertEquals("INVALID_RECIPIENTS", malformedRecipients.code());

        ApiException malformedId = assertThrows(ApiException.class,
                () -> service.updateDraft("not-a-uuid", 1, "Title", "Content"));
        assertEquals(422, malformedId.status());
        assertEquals("INVALID_ID", malformedId.code());

        ApiException nullId = assertThrows(ApiException.class,
                () -> service.get(null));
        assertEquals(422, nullId.status());
        assertEquals("INVALID_ID", nullId.code());

        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Arabic text, RTL marks and emoji are accepted and preserved through
     * create, update, sign and entered-in-error (Unicode pass-through). The
     * Arabic language code is accepted.
     */
    @Test
    void arabicRtlAndEmojiPreservedThroughLifecycle() {
        String title = "ملاحظة سريرية \u200F🩺";
        String content = "المحتوى \u200E التفصيلي 😀";
        String author = "د. أحمد \u200F";
        String attestation = "أقر بالمراجعة ✅";
        String reason = "خطأ في الإدخال \u200F";

        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        willInsert();

        when(repository.current(anyString())).thenReturn(Optional.of(
                revision(NoteState.DRAFT, 1, title, content, "ar", author, null, "[]", null)));
        ClinicalNoteRevision created = service.createDraft(PATIENT, null, title, content,
                "ar", "SOAP", 1, author, null);
        assertEquals(title, created.title());
        assertEquals(content, created.content());
        assertEquals("ar", created.language());
        assertEquals(author, created.clinicalAuthorSubject());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.DRAFT, 1, title, content, "ar", author, null, "[]", null)),
                Optional.of(revision(NoteState.DRAFT, 2, title + " تحديث", content, "ar", author, null, "[]", null)));
        ClinicalNoteRevision updated = service.updateDraft(NOTE, 1, title + " تحديث", content);
        assertEquals(title + " تحديث", updated.title());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.DRAFT, 2, title, content, "ar", author, null, "[]", null)),
                Optional.of(revision(NoteState.SIGNED, 3, title, content, "ar", author, attestation, "[]", null)));
        ClinicalNoteRevision signed = service.sign(NOTE, 2, attestation);
        assertEquals(attestation, signed.attestation());

        when(repository.current(NOTE)).thenReturn(
                Optional.of(revision(NoteState.SIGNED, 3, title, content, "ar", author, attestation, "[]", null)),
                Optional.of(revision(NoteState.ENTERED_IN_ERROR, 4, title, content, "ar", author,
                        attestation, "[]", reason)));
        ClinicalNoteRevision corrected = service.markEnteredInError(NOTE, 3, reason, "[]");
        assertEquals(reason, corrected.enteredErrorReason());
        assertEquals("ar", corrected.language());
    }

    /**
     * An active member with the wrong role is denied (403 FORBIDDEN) and the
     * denial is audited; no write occurs. Covers updateDraft, signAddendum,
     * createAmendmentDraft, markEnteredInError and get (ARC-02 fail-closed).
     */
    @Test
    void wrongRoleDeniedWithAuditAndNoWrite() {
        authorized("reception"); // active but lacks CLINICIAN_ACTIONS/ASSISTANT_ACTIONS as needed

        ApiException update = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, "Title", "Content"));
        assertEquals(403, update.status());
        assertEquals("FORBIDDEN", update.code());

        ApiException signAddendum = assertThrows(ApiException.class,
                () -> service.signAddendum(NOTE, 1, "attest"));
        assertEquals(403, signAddendum.status());
        assertEquals("FORBIDDEN", signAddendum.code());

        ApiException amend = assertThrows(ApiException.class,
                () -> service.createAmendmentDraft(NOTE, 1));
        assertEquals(403, amend.status());
        assertEquals("FORBIDDEN", amend.code());

        ApiException entered = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 1, "reason", "[]"));
        assertEquals(403, entered.status());
        assertEquals("FORBIDDEN", entered.code());

        ApiException read = assertThrows(ApiException.class, () -> service.get(NOTE));
        assertEquals(403, read.status());
        assertEquals("FORBIDDEN", read.code());

        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.UPDATE), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("DENIED"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.SIGN_ADDENDUM), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("DENIED"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.AMEND), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("DENIED"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.ENTERED_IN_ERROR), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("DENIED"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.READ), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("DENIED"));
        verify(repository, never()).insert(any(), any(), any());
        verify(repository, never()).lockNote(anyString());
    }

    /**
     * A missing or other-tenant note is concealed as 404 NOT_FOUND with a
     * NOT_FOUND audit (never FORBIDDEN). Covers get, update, sign,
     * signAddendum, createAmendmentDraft and markEnteredInError when the
     * repository returns empty (ARC-02 tenant concealment at service boundary).
     */
    @Test
    void missingOrOtherTenantNoteConcealedAsNotFound() {
        authorized();
        when(repository.current(NOTE)).thenReturn(Optional.empty());
        when(repository.patientExists(PATIENT)).thenReturn(true);

        ApiException get = assertThrows(ApiException.class, () -> service.get(NOTE));
        assertEquals(404, get.status());
        assertEquals("NOT_FOUND", get.code());

        ApiException update = assertThrows(ApiException.class,
                () -> service.updateDraft(NOTE, 1, "Title", "Content"));
        assertEquals(404, update.status());
        assertEquals("NOT_FOUND", update.code());

        ApiException sign = assertThrows(ApiException.class,
                () -> service.sign(NOTE, 1, "attest"));
        assertEquals(404, sign.status());
        assertEquals("NOT_FOUND", sign.code());

        ApiException signAddendum = assertThrows(ApiException.class,
                () -> service.signAddendum(NOTE, 1, "attest"));
        assertEquals(404, signAddendum.status());
        assertEquals("NOT_FOUND", signAddendum.code());

        ApiException amend = assertThrows(ApiException.class,
                () -> service.createAmendmentDraft(NOTE, 1));
        assertEquals(404, amend.status());
        assertEquals("NOT_FOUND", amend.code());

        ApiException entered = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 1, "reason", "[]"));
        assertEquals(404, entered.status());
        assertEquals("NOT_FOUND", entered.code());

        // NOT_FOUND is audited (get audits in-command; the others via the
        // audited() second-transaction failure path) and never as DENIED/FORBIDDEN.
        verify(audit, times(6)).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                anyString(), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("NOT_FOUND"));
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), eq("DENIED"));
        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Stale versions are rejected with 412 STALE_VERSION and a CONFLICT audit.
     * Covers signAddendum, createAmendmentDraft and markEnteredInError (the
     * update/sign stale cases are already covered in existing tests).
     */
    @Test
    void staleVersionConflictsOnSignAddendumAmendAndEnteredInError() {
        authorized();
        when(repository.current(NOTE)).thenReturn(Optional.of(amendmentDraft(3)));

        ApiException addendum = assertThrows(ApiException.class,
                () -> service.signAddendum(NOTE, 2, "attest"));
        assertEquals(412, addendum.status());
        assertEquals("STALE_VERSION", addendum.code());

        when(repository.current(NOTE)).thenReturn(Optional.of(signed(3)));
        ApiException amend = assertThrows(ApiException.class,
                () -> service.createAmendmentDraft(NOTE, 2));
        assertEquals(412, amend.status());
        assertEquals("STALE_VERSION", amend.code());

        ApiException entered = assertThrows(ApiException.class,
                () -> service.markEnteredInError(NOTE, 2, "reason", "[]"));
        assertEquals(412, entered.status());
        assertEquals("STALE_VERSION", entered.code());

        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.SIGN_ADDENDUM), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("CONFLICT"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.AMEND), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("CONFLICT"));
        verify(audit).append(eq(TenantContext.current()), eq(ClinicalNoteService.PURPOSE),
                eq(ClinicalNoteService.ENTERED_IN_ERROR), eq(ClinicalNoteService.RESOURCE_TYPE),
                eq(ClinicalNoteService.SCOPE), eq(NOTE), eq("CONFLICT"));
        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * createDraft has no idempotency-key argument. Sequential identical calls
     * both insert (no dedup), and two concurrent identical calls both complete
     * with distinct generated ids. This characterizes current behavior only; it
     * does not claim HTTP idempotency (owned by the idempotency interceptor).
     */
    @Test
    void sequentialAndConcurrentCreatesHaveNoIdempotencyDedup() throws Exception {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        willInsert();
        when(repository.current(anyString())).thenReturn(Optional.of(draft(1)));

        ClinicalNoteRevision first = service.createDraft(PATIENT, null, "Title", "Content",
                "en", "SOAP", 1, "author-a", null);
        ClinicalNoteRevision second = service.createDraft(PATIENT, null, "Title", "Content",
                "en", "SOAP", 1, "author-a", null);
        assertEquals(NoteState.DRAFT, first.state());
        assertEquals(NoteState.DRAFT, second.state());

        ArgumentCaptor<String> ids = ArgumentCaptor.forClass(String.class);
        verify(repository, times(2)).insert(eq(ORG), ids.capture(), any(RevisionInput.class));
        assertNotEquals(ids.getAllValues().get(0), ids.getAllValues().get(1));

        // Concurrent identical calls: both complete and insert distinct ids.
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicReference<ClinicalNoteRevision> a = new AtomicReference<>();
        AtomicReference<ClinicalNoteRevision> b = new AtomicReference<>();
        AtomicReference<Throwable> error = new AtomicReference<>();
        Runnable call = () -> {
            ready.countDown();
            try {
                start.await(5, TimeUnit.SECONDS);
                // TenantContext is ThreadLocal; propagate it to the worker thread.
                TenantContext.set(new TenantContext(ORG, ACTOR, ClinicalNoteService.PURPOSE, "corr-edge-concurrent"));
                try {
                    ClinicalNoteRevision r = service.createDraft(PATIENT, null, "Title", "Content",
                            "en", "SOAP", 1, "author-a", null);
                    if (a.compareAndSet(null, r)) {
                        return;
                    }
                    b.set(r);
                } finally {
                    TenantContext.clear();
                }
            } catch (Throwable t) {
                error.set(t);
            }
        };
        Thread t1 = new Thread(call);
        Thread t2 = new Thread(call);
        t1.start();
        t2.start();
        assertTrue(ready.await(5, TimeUnit.SECONDS));
        start.countDown();
        t1.join(5000);
        t2.join(5000);
        if (error.get() != null) {
            throw new AssertionError("concurrent createDraft failed", error.get());
        }
        assertTrue(a.get() != null && b.get() != null, "both concurrent creates must complete");
        assertEquals(NoteState.DRAFT, a.get().state());
        assertEquals(NoteState.DRAFT, b.get().state());

        ArgumentCaptor<String> allIds = ArgumentCaptor.forClass(String.class);
        verify(repository, times(4)).insert(eq(ORG), allIds.capture(), any(RevisionInput.class));
        // The two concurrent calls produced distinct generated note ids.
        String third = allIds.getAllValues().get(2);
        String fourth = allIds.getAllValues().get(3);
        assertNotEquals(third, fourth);
    }

    /**
     * Effective-at instants at midnight, DST offset boundaries and a non-UTC
     * facility-style offset are accepted and normalized by {@link Instant#parse}
     * (NoteInputs.instantOrNow parse/normalize branches). A clock after the
     * samples is used so the future-effectiveAt guard does not reject them.
     */
    @Test
    void effectiveAtAcceptsMidnightDstAndFacilityOffsets() {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        willInsert();
        when(repository.current(anyString())).thenReturn(Optional.of(draft(1)));

        String midnightUtc = "2026-11-20T00:00:00Z";
        String dstSpringForward = "2026-03-29T01:30:00+02:00";
        String dstFallBack = "2026-11-01T01:30:00-04:00";
        String facilityOffset = "2026-11-20T09:00:00+03:00";

        // Confirm NoteInputs normalizes offsets to canonical UTC Instant strings.
        Instant now = Instant.parse("2026-12-01T00:00:00Z");
        assertEquals("2026-11-20T00:00:00Z", NoteInputs.instantOrNow(midnightUtc, now));
        assertEquals("2026-03-28T23:30:00Z", NoteInputs.instantOrNow(dstSpringForward, now));
        assertEquals("2026-11-01T05:30:00Z", NoteInputs.instantOrNow(dstFallBack, now));
        assertEquals("2026-11-20T06:00:00Z", NoteInputs.instantOrNow(facilityOffset, now));

        // Service accepts the same values (no future-effectiveAt rejection when
        // clock is after the samples) and persists the normalized effectiveAt.
        ClinicalNoteService futureSafe = new ClinicalNoteService(repository, transactions, audit,
                Clock.fixed(now, ZoneOffset.UTC));

        futureSafe.createDraft(PATIENT, null, "Title", "Content", "en", "SOAP", 1, "author-a", midnightUtc);
        futureSafe.createDraft(PATIENT, null, "Title", "Content", "en", "SOAP", 1, "author-a", dstSpringForward);
        futureSafe.createDraft(PATIENT, null, "Title", "Content", "en", "SOAP", 1, "author-a", dstFallBack);
        futureSafe.createDraft(PATIENT, null, "Title", "Content", "en", "SOAP", 1, "author-a", facilityOffset);

        ArgumentCaptor<RevisionInput> inputs = ArgumentCaptor.forClass(RevisionInput.class);
        verify(repository, times(4)).insert(eq(ORG), anyString(), inputs.capture());
        assertEquals("2026-11-20T00:00:00Z", inputs.getAllValues().get(0).effectiveAt());
        assertEquals("2026-03-28T23:30:00Z", inputs.getAllValues().get(1).effectiveAt());
        assertEquals("2026-11-01T05:30:00Z", inputs.getAllValues().get(2).effectiveAt());
        assertEquals("2026-11-20T06:00:00Z", inputs.getAllValues().get(3).effectiveAt());
    }
}
