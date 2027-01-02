package com.aurevia.finance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.finance.FinanceContract.CreateInvoiceRequest;
import com.aurevia.finance.FinanceContract.EntryRequest;
import com.aurevia.finance.FinanceContract.EntryType;
import com.aurevia.finance.FinanceContract.Invoice;
import com.aurevia.finance.FinanceContract.InvoiceState;
import com.aurevia.finance.FinanceContract.LedgerEntry;
import com.aurevia.finance.FinanceContract.LineRequest;
import com.aurevia.finance.FinanceContract.Reconciliation;
import com.aurevia.finance.FinanceContract.View;
import com.aurevia.finance.FinanceContract.VoidRequest;
import com.aurevia.finance.FinanceRepository.InvoiceRow;
import com.aurevia.finance.FinanceRepository.Replay;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link FinanceService} (FIN-01, ARC-02). The cases here
 * pin boundary inputs, Unicode text, wrong-role denial, tenant non-disclosure,
 * stale versions and deterministic replay/dedup that the neighbouring finance
 * tests do not exercise. Every fixture is synthetic and the real service runs
 * over mocked repository, transaction and audit boundaries, so no production
 * code, contract or migration changes.
 */
class FinanceServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "finance-1111";
    private static final String ADMIN = "admin-1111";
    private static final String RECEPTION = "reception-1111";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String ID_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ID_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final Instant CREATED = Instant.parse("2026-11-20T10:00:00Z");
    private static final Instant ISSUED_AT = Instant.parse("2026-11-20T10:01:00Z");

    private FinanceRepository repository;
    private AuditAppender audit;
    private FinanceService service;

    @BeforeEach
    void setUp() {
        repository = mock(FinanceRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        service = new FinanceService(repository, new FinanceActions(), transactions, audit);
        bind(ACTOR, "corr-edge");
        authorized(ACTOR, "finance");
        authorized(ADMIN, "tenant_admin");
        when(repository.patientExists(PATIENT)).thenReturn(true);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static void bind(String subject, String correlation) {
        TenantContext.set(new TenantContext(ORG, subject, "FINANCE", correlation));
    }

    private void authorized(String subject, String... roles) {
        when(repository.hasActiveMembership(subject)).thenReturn(true);
        when(repository.activeRoles(subject)).thenReturn(List.of(roles));
    }

    private static LineRequest line(String description, Integer quantity, Long unitAmountMinor) {
        return new LineRequest(description, quantity, unitAmountMinor);
    }

    private static Invoice invoice(InvoiceState state, int version, long total, long paid,
                                   long refunded, long credited, long balance) {
        return new Invoice(ID_A, version, PATIENT, "USD", state, total, paid, refunded, credited,
                balance, "SRV-1", CREATED, ISSUED_AT, null, null);
    }

    private static View view(InvoiceState state, int version, long total, long paid, long refunded,
                             long credited, long balance) {
        return new View(invoice(state, version, total, paid, refunded, credited, balance),
                List.of(), List.of());
    }

    private static LedgerEntry entry(String reference, EntryType type, long amount, String reason,
                                     String approver, long receiptNo) {
        return new LedgerEntry("entry-" + reference, ID_A, 2, type, amount, "USD", reference,
                reason, approver, receiptNo, ACTOR, CREATED);
    }

    private static void concealed(Runnable command) {
        ApiException failure = assertThrows(ApiException.class, command::run);
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        assertEquals("invoice not found", failure.getMessage());
        assertNotEquals(403, failure.status());
    }

    private static ApiException denied(Runnable command, String action) {
        ApiException failure = assertThrows(ApiException.class, command::run);
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        assertEquals("no active membership with " + action + " permission", failure.getMessage());
        return failure;
    }

    /**
     * Maximum-length valid text fields are accepted at the service boundary. This pins the
     * inclusive side of the length checks (description 120, serviceReference 200) that the
     * existing overflow cases do not exercise.
     */
    @Test
    void maxLengthCreateFieldsAreAccepted() {
        String description = "d".repeat(120);
        String serviceReference = "s".repeat(200);
        when(repository.insertInvoice(PATIENT, "USD", serviceReference, 500L)).thenReturn(ID_A);
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(
                new Invoice(ID_A, 1, PATIENT, "USD", InvoiceState.DRAFT, 500L, 0L, 0L, 0L, 500L,
                        serviceReference, CREATED, null, null, null)));
        when(repository.items(ID_A)).thenReturn(List.of());
        when(repository.entries(ID_A)).thenReturn(List.of());

        View created = service.create(new CreateInvoiceRequest(PATIENT, "USD", serviceReference,
                List.of(line(description, 1, 500L))));

        assertEquals(ID_A, created.invoice().id());
        verify(repository).insertItem(ID_A, 1, description, 1, 500L, 500L);
        verify(repository).insertInvoice(PATIENT, "USD", serviceReference, 500L);
    }

    /**
     * Maximum-length valid reference (128) and reason (500) are accepted for ledger entries.
     * The reference also exercises the replay path with the same max-length key.
     */
    @Test
    void maxLengthReferenceAndReasonAreAccepted() {
        String reference = "r".repeat(128);
        String reason = "ملاحظة-" + "x".repeat(493); // 500 code units total
        assertEquals(500, reason.length());
        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(
                invoice(InvoiceState.PARTIALLY_PAID, 3, 1300L, 0L, 0L, 100L, 1200L)));
        when(repository.items(ID_A)).thenReturn(List.of());
        when(repository.entries(ID_A)).thenReturn(List.of());
        when(repository.findByReference(reference)).thenReturn(Optional.empty());
        when(repository.nextReceiptNo()).thenReturn(77L);

        View credited = service.postEntry(ID_A, EntryType.CREDIT,
                new EntryRequest(100L, reference, reason, ADMIN), 2);

        assertEquals(1200L, credited.invoice().balanceMinor());
        String digest = FinanceInputs.digest(ID_A, EntryType.CREDIT, 100L, "USD", reason, ADMIN);
        verify(repository).insertEntry(ID_A, 2, EntryType.CREDIT, 100L, "USD", reference, reason,
                ADMIN, 77L, digest);
        verify(repository).updateInvoice(ID_A, 2, 0L, 0L, 100L, 1200L, InvoiceState.PARTIALLY_PAID);
    }

    /**
     * Arabic text, a right-to-left mark and emoji are accepted as opaque text where the
     * service only validates length/non-blank. The values are synthetic and carry no PHI.
     */
    @Test
    void unicodeTextIsAcceptedInTextFields() {
        String description = "رسوم خدمة \u200F🙂"; // Arabic + RTL mark + emoji
        String serviceReference = "مرجع-خدمة-🔢-01";
        String reference = "REF-عربي-😀-01";
        String reason = "سبب \u200F استرداد 🙂";
        when(repository.insertInvoice(PATIENT, "USD", serviceReference, 700L)).thenReturn(ID_A);
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(
                new Invoice(ID_A, 1, PATIENT, "USD", InvoiceState.DRAFT, 700L, 0L, 0L, 0L, 700L,
                        serviceReference, CREATED, null, null, null)));
        when(repository.items(ID_A)).thenReturn(List.of());
        when(repository.entries(ID_A)).thenReturn(List.of());

        View created = service.create(new CreateInvoiceRequest(PATIENT, "USD", serviceReference,
                List.of(line(description, 1, 700L))));
        assertEquals(serviceReference, created.invoice().serviceReference());
        verify(repository).insertItem(ID_A, 1, description, 1, 700L, 700L);

        // Same Unicode is accepted through ledger reference/reason validation and digesting.
        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(
                invoice(InvoiceState.PARTIALLY_PAID, 3, 1300L, 0L, 0L, 100L, 1200L)));
        when(repository.findByReference(reference)).thenReturn(Optional.empty());
        when(repository.nextReceiptNo()).thenReturn(9L);

        service.postEntry(ID_A, EntryType.CREDIT,
                new EntryRequest(100L, reference, reason, ADMIN), 2);

        String digest = FinanceInputs.digest(ID_A, EntryType.CREDIT, 100L, "USD", reason, ADMIN);
        verify(repository).insertEntry(ID_A, 2, EntryType.CREDIT, 100L, "USD", reference, reason,
                ADMIN, 9L, digest);
    }

    /**
     * A caller without the finance read/write role is denied and audited on the commands not
     * covered by the neighbouring negative-path matrix (refund, credit, void, reconcile, get).
     * No repository read or write runs after authorization fails.
     */
    @Test
    void wrongRoleDeniedAndAuditedForRemainingCommands() {
        bind(RECEPTION, "corr-role-edge");
        authorized(RECEPTION, "reception");
        TenantContext tenant = TenantContext.current();

        ApiException refund = denied(() -> service.postEntry(ID_A, EntryType.REFUND,
                new EntryRequest(100L, "EDGE-REF", "synthetic reason", ADMIN), 1),
                FinanceActions.REFUND);
        assertEquals(403, refund.status());
        verify(audit).append(tenant, FinanceActions.REFUND, FinanceActions.REFUND,
                "FINANCE_INVOICE", "FINANCE", ID_A, "DENIED");

        ApiException credit = denied(() -> service.postEntry(ID_A, EntryType.CREDIT,
                new EntryRequest(100L, "EDGE-CR", "synthetic reason", ADMIN), 1),
                FinanceActions.CREDIT);
        verify(audit).append(tenant, FinanceActions.CREDIT, FinanceActions.CREDIT,
                "FINANCE_INVOICE", "FINANCE", ID_A, "DENIED");

        ApiException voided = denied(() -> service.voidInvoice(ID_A,
                new VoidRequest("synthetic cancellation", ADMIN), 1), FinanceActions.VOID);
        verify(audit).append(tenant, FinanceActions.VOID, FinanceActions.VOID,
                "FINANCE_INVOICE", "FINANCE", ID_A, "DENIED");

        ApiException read = denied(() -> service.get(ID_A), FinanceActions.READ);
        verify(audit).append(tenant, FinanceActions.READ, FinanceActions.READ,
                "FINANCE_INVOICE", "FINANCE", ID_A, "DENIED");

        ApiException reconcile = denied(() -> service.reconcile(), FinanceActions.RECONCILE);
        verify(audit).append(tenant, FinanceActions.RECONCILE, FinanceActions.RECONCILE,
                "FINANCE_INVOICE", "FINANCE", "REPORT", "DENIED");

        verify(repository, never()).patientExists(anyString());
        verify(repository, never()).loadForUpdate(anyString());
        verify(repository, never()).findInvoice(anyString());
        verify(repository, never()).query(any(), any(), any(), any(), anyInt());
        verify(repository, never()).reconcile();
        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).voidInvoice(anyString(), anyInt(), anyString(), anyString());
        verify(repository, never()).nextReceiptNo();
    }

    /**
     * An invoice identifier invisible to the active tenant is not disclosed by refund or credit
     * commands either: the service answers 404 with the fixed message, never 403, and performs
     * no ledger write or audit row.
     */
    @Test
    void otherTenantsIdLooksLikeNotFoundForRefundAndCredit() {
        when(repository.loadForUpdate(ID_B)).thenReturn(Optional.empty());
        when(repository.findInvoice(ID_B)).thenReturn(Optional.empty());

        concealed(() -> service.postEntry(ID_B, EntryType.REFUND,
                new EntryRequest(100L, "PEER-REF", "synthetic reason", ADMIN), 1));
        concealed(() -> service.postEntry(ID_B, EntryType.CREDIT,
                new EntryRequest(100L, "PEER-CR", "synthetic reason", ADMIN), 1));

        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).nextReceiptNo();
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), any());
    }

    /**
     * A stale version is refused for credit and refund posting (the same guarded command as
     * payment). The replay lookup runs before the version check, so a fresh reference still
     * reaches the stale-version guard and no ledger row is written.
     */
    @Test
    void staleVersionRejectedForCreditAndRefund() {
        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findByReference("STALE-CR")).thenReturn(Optional.empty());
        when(repository.findByReference("STALE-RF")).thenReturn(Optional.empty());

        ApiException credit = assertThrows(ApiException.class, () -> service.postEntry(ID_A,
                EntryType.CREDIT, new EntryRequest(100L, "STALE-CR", "synthetic reason", ADMIN), 1));
        assertEquals(412, credit.status());
        assertEquals("STALE_VERSION", credit.code());
        assertEquals("the invoice changed since it was read", credit.getMessage());

        ApiException refund = assertThrows(ApiException.class, () -> service.postEntry(ID_A,
                EntryType.REFUND, new EntryRequest(100L, "STALE-RF", "synthetic reason", ADMIN), 1));
        assertEquals(412, refund.status());
        assertEquals("STALE_VERSION", refund.code());

        verify(repository).findByReference("STALE-CR");
        verify(repository).findByReference("STALE-RF");
        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).nextReceiptNo();
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), eq("SUCCESS"));
    }

    /**
     * A repeated credit reference with the same payload replays the original outcome without a
     * second entry, receipt or balance change. This is the deterministic form of "same key sent
     * twice"; true concurrent same-moment posting is a database/HTTP integration concern and is
     * recorded in notes rather than faked with a race.
     */
    @Test
    void duplicateCreditReferenceSamePayloadReplaysWithoutSecondWrite() {
        String reference = "REPLAY-CR";
        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(issued));
        String digest = FinanceInputs.digest(ID_A, EntryType.CREDIT, 100L, issued.currency(),
                "synthetic reason", ADMIN);
        when(repository.findByReference(reference)).thenReturn(Optional.of(
                new Replay(digest, entry(reference, EntryType.CREDIT, 100L, "synthetic reason", ADMIN, 5L))));

        View replay = service.postEntry(ID_A, EntryType.CREDIT,
                new EntryRequest(100L, reference, "synthetic reason", ADMIN), 1);

        assertEquals(ID_A, replay.invoice().id());
        assertEquals(2, replay.invoice().version());
        assertEquals(1300L, replay.invoice().balanceMinor());
        verify(audit).append(TenantContext.current(), "FINANCE_CREDIT_RECORD_REPLAY",
                "FINANCE_CREDIT_RECORD_REPLAY", "FINANCE_INVOICE", "FINANCE", ID_A, "SUCCESS");
        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).nextReceiptNo();
    }

    /**
     * A repeated refund reference with the same payload replays the original outcome without a
     * second entry, receipt or balance change. The replay lookup runs before the version check,
     * so a stale expected version is accepted on same-payload replay (deterministic dedup).
     */
    @Test
    void duplicateRefundReferenceSamePayloadReplaysWithoutSecondWrite() {
        String reference = "REPLAY-RF";
        Invoice partiallyPaid = invoice(InvoiceState.PARTIALLY_PAID, 2, 1300L, 500L, 0L, 0L, 800L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(partiallyPaid));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(partiallyPaid));
        String digest = FinanceInputs.digest(ID_A, EntryType.REFUND, 100L, partiallyPaid.currency(),
                "synthetic reason", ADMIN);
        when(repository.findByReference(reference)).thenReturn(Optional.of(
                new Replay(digest, entry(reference, EntryType.REFUND, 100L, "synthetic reason", ADMIN, 6L))));

        View replay = service.postEntry(ID_A, EntryType.REFUND,
                new EntryRequest(100L, reference, "synthetic reason", ADMIN), 1);

        assertEquals(ID_A, replay.invoice().id());
        assertEquals(2, replay.invoice().version());
        assertEquals(800L, replay.invoice().balanceMinor());
        verify(audit).append(TenantContext.current(), "FINANCE_REFUND_RECORD_REPLAY",
                "FINANCE_REFUND_RECORD_REPLAY", "FINANCE_INVOICE", "FINANCE", ID_A, "SUCCESS");
        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).nextReceiptNo();
    }

    /**
     * Maximum-length void reason (500) is accepted and the void is recorded with the same reason.
     */
    @Test
    void maxLengthVoidReasonIsAccepted() {
        String reason = "v".repeat(500);
        Invoice draft = new Invoice(ID_A, 1, PATIENT, "USD", InvoiceState.DRAFT, 1300L, 0L, 0L, 0L,
                1300L, null, CREATED, null, null, null);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(draft));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(
                new Invoice(ID_A, 2, PATIENT, "USD", InvoiceState.VOID, 1300L, 0L, 0L, 0L, 1300L,
                        null, CREATED, null, reason, ADMIN)));
        when(repository.items(ID_A)).thenReturn(List.of());
        when(repository.entries(ID_A)).thenReturn(List.of());
        when(repository.hasEntries(ID_A)).thenReturn(false);

        View voided = service.voidInvoice(ID_A, new VoidRequest(reason, ADMIN), 1);

        assertEquals(InvoiceState.VOID, voided.invoice().state());
        verify(repository).voidInvoice(ID_A, 1, reason, ADMIN);
    }

    /**
     * Same reference with a different payload conflicts (credit case), mirroring the existing
     * payment conflict coverage. No second entry is written and the conflict is audited.
     */
    @Test
    void duplicateCreditReferenceDifferentPayloadConflicts() {
        String reference = "REPLAY-CR-CONFLICT";
        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(issued));
        String digest = FinanceInputs.digest(ID_A, EntryType.CREDIT, 100L, issued.currency(),
                "synthetic reason", ADMIN);
        when(repository.findByReference(reference)).thenReturn(Optional.of(
                new Replay(digest, entry(reference, EntryType.CREDIT, 100L, "synthetic reason", ADMIN, 5L))));

        ApiException conflict = assertThrows(ApiException.class, () -> service.postEntry(ID_A,
                EntryType.CREDIT, new EntryRequest(200L, reference, "synthetic reason", ADMIN), 2));
        assertEquals(409, conflict.status());
        assertEquals("REFERENCE_CONFLICT", conflict.code());
        assertEquals("the reference was used with a different payload", conflict.getMessage());
        verify(audit).append(TenantContext.current(), FinanceActions.CREDIT, FinanceActions.CREDIT,
                "FINANCE_INVOICE", "FINANCE", ID_A, "CONFLICT");
        verify(repository, never()).insertEntry(anyString(), anyInt(), any(), anyLong(), anyString(),
                anyString(), any(), any(), anyLong(), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, never()).nextReceiptNo();
    }

    /**
     * Midnight and DST-change-day UTC instants are accepted as canonical list cursors. The
     * service parses cursors as UTC {@link Instant} values and has no facility time-zone field,
     * so the boundary is canonical Instant parsing; facility-local DST/time-zone behavior is not
     * representable in this service and is documented in notes.
     */
    @Test
    void midnightAndDstBoundaryUtcCursorsAreAccepted() {
        when(repository.query(anyString(), anyString(), any(), any(), eq(51))).thenReturn(List.of());

        List<String> canonicalMidnightAndDstBoundaries = List.of(
                "2026-11-20T00:00:00Z:" + ID_A, // midnight UTC
                "2026-03-29T01:00:00Z:" + ID_A, // EU DST spring-forward day (UTC instant)
                "2026-10-25T01:00:00Z:" + ID_A  // EU DST fall-back day (UTC instant)
        );
        for (String cursor : canonicalMidnightAndDstBoundaries) {
            InvoicePage page = service.list(cursor, null, null, null);
            assertTrue(page.items().isEmpty());
            assertEquals(null, page.nextCursor());
        }

        verify(repository).query("2026-11-20T00:00:00Z", ID_A, null, null, 51);
        verify(repository).query("2026-03-29T01:00:00Z", ID_A, null, null, 51);
        verify(repository).query("2026-10-25T01:00:00Z", ID_A, null, null, 51);
        verify(repository, times(3)).query(anyString(), anyString(), any(), any(), eq(51));
    }

    /**
     * A concurrent duplicate-key race where the winner stored a different payload must resolve as
     * a REFERENCE_CONFLICT, not a 500. The savepoint rolls back the aborted insert so the re-read
     * can see the winner's row, the conflict is audited, and no invoice balance/entry is written.
     */
    @Test
    void duplicateKeyRaceDifferentDigestConflictsWithoutSideEffects() {
        String reference = "RACE-CONFLICT";
        TransactionStatus status = mock(TransactionStatus.class);
        Object savepoint = new Object();
        when(status.createSavepoint()).thenReturn(savepoint);
        TransactionTemplate localTransactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(status);
        }).when(localTransactions).execute(any());
        FinanceService localService = new FinanceService(repository, new FinanceActions(), localTransactions, audit);

        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findByReference(reference))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new Replay("winner-digest",
                        entry(reference, EntryType.PAYMENT, 500L, null, null, 9L))));
        when(repository.nextReceiptNo()).thenReturn(11L);
        doThrow(new DuplicateKeyException("duplicate reference"))
                .when(repository).insertEntry(eq(ID_A), eq(2), eq(EntryType.PAYMENT), eq(100L),
                        eq("USD"), eq(reference), eq(null), eq(null), eq(11L), anyString());

        ApiException conflict = assertThrows(ApiException.class, () -> localService.postEntry(ID_A,
                EntryType.PAYMENT, new EntryRequest(100L, reference, null, null), 2));

        assertEquals(409, conflict.status());
        assertEquals("REFERENCE_CONFLICT", conflict.code());
        assertEquals("the reference was used with a different payload", conflict.getMessage());
        verify(status).createSavepoint();
        verify(status).rollbackToSavepoint(savepoint);
        verify(audit).append(TenantContext.current(), FinanceActions.PAYMENT, FinanceActions.PAYMENT,
                "FINANCE_INVOICE", "FINANCE", ID_A, "CONFLICT");
        verify(repository).nextReceiptNo();
        verify(repository).insertEntry(eq(ID_A), eq(2), eq(EntryType.PAYMENT), eq(100L),
                eq("USD"), eq(reference), eq(null), eq(null), eq(11L), anyString());
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, times(2)).findByReference(reference);
    }

    /**
     * If a duplicate-key race is reported but the winning row is not visible on re-read, the
     * original duplicate-key failure is surfaced rather than guessing an outcome.
     */
    @Test
    void duplicateKeyRaceMissingWinnerRethrowsOriginalFailure() {
        String reference = "RACE-MISSING";
        TransactionStatus status = mock(TransactionStatus.class);
        Object savepoint = new Object();
        when(status.createSavepoint()).thenReturn(savepoint);
        TransactionTemplate localTransactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(status);
        }).when(localTransactions).execute(any());
        FinanceService localService = new FinanceService(repository, new FinanceActions(), localTransactions, audit);

        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findByReference(reference)).thenReturn(Optional.empty(), Optional.empty());
        when(repository.nextReceiptNo()).thenReturn(11L);
        DuplicateKeyException duplicate = new DuplicateKeyException("duplicate reference");
        doThrow(duplicate).when(repository).insertEntry(eq(ID_A), eq(2), eq(EntryType.PAYMENT), eq(100L),
                eq("USD"), eq(reference), eq(null), eq(null), eq(11L), anyString());

        DuplicateKeyException thrown = assertThrows(DuplicateKeyException.class,
                () -> localService.postEntry(ID_A, EntryType.PAYMENT,
                        new EntryRequest(100L, reference, null, null), 2));

        assertEquals(duplicate, thrown);
        verify(status).rollbackToSavepoint(savepoint);
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), eq("CONFLICT"));
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), eq("SUCCESS"));
    }

    /**
     * A concurrent duplicate-key race where the winner stored the same payload must replay the
     * original outcome. The savepoint rolls back the losing insert, no balance/entry is written,
     * and the replay is audited as a durable no-op.
     */
    @Test
    void duplicateKeyRaceSameDigestReplaysWithoutSideEffects() {
        String reference = "RACE-REPLAY";
        TransactionStatus status = mock(TransactionStatus.class);
        Object savepoint = new Object();
        when(status.createSavepoint()).thenReturn(savepoint);
        TransactionTemplate localTransactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(status);
        }).when(localTransactions).execute(any());
        FinanceService localService = new FinanceService(repository, new FinanceActions(), localTransactions, audit);

        Invoice issued = invoice(InvoiceState.ISSUED, 2, 1300L, 0L, 0L, 0L, 1300L);
        when(repository.loadForUpdate(ID_A)).thenReturn(Optional.of(issued));
        when(repository.findInvoice(ID_A)).thenReturn(Optional.of(issued));
        when(repository.items(ID_A)).thenReturn(List.of());
        when(repository.entries(ID_A)).thenReturn(List.of(entry(reference, EntryType.PAYMENT, 100L, null, null, 9L)));
        String digest = FinanceInputs.digest(ID_A, EntryType.PAYMENT, 100L, "USD", null, null);
        when(repository.findByReference(reference))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new Replay(digest,
                        entry(reference, EntryType.PAYMENT, 100L, null, null, 9L))));
        when(repository.nextReceiptNo()).thenReturn(11L);
        doThrow(new DuplicateKeyException("duplicate reference"))
                .when(repository).insertEntry(eq(ID_A), eq(2), eq(EntryType.PAYMENT), eq(100L),
                        eq("USD"), eq(reference), eq(null), eq(null), eq(11L), eq(digest));

        View replay = localService.postEntry(ID_A, EntryType.PAYMENT,
                new EntryRequest(100L, reference, null, null), 2);

        assertEquals(ID_A, replay.invoice().id());
        assertEquals(2, replay.invoice().version());
        assertEquals(1300L, replay.invoice().balanceMinor());
        assertEquals(1, replay.entries().size());
        verify(status).createSavepoint();
        verify(status).rollbackToSavepoint(savepoint);
        verify(audit).append(TenantContext.current(), "FINANCE_PAYMENT_RECORD_REPLAY",
                "FINANCE_PAYMENT_RECORD_REPLAY", "FINANCE_INVOICE", "FINANCE", ID_A, "SUCCESS");
        verify(repository).nextReceiptNo();
        verify(repository).insertEntry(ID_A, 2, EntryType.PAYMENT, 100L, "USD", reference, null,
                null, 11L, digest);
        verify(repository, never()).updateInvoice(anyString(), anyInt(), anyLong(), anyLong(),
                anyLong(), anyLong(), any());
        verify(repository, times(2)).findByReference(reference);
    }
}
