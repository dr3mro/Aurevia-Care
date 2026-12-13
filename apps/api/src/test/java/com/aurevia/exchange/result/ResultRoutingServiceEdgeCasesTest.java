package com.aurevia.exchange.result;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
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
import com.aurevia.audit.AuditAppender;
import com.aurevia.exchange.result.ResultCommands.ImportResultRequest;
import com.aurevia.exchange.result.ResultCommands.RegisterOrderRequest;
import com.aurevia.exchange.result.ResultModel.ExpectedOrder;
import com.aurevia.exchange.result.ResultModel.ImportOutcome;
import com.aurevia.exchange.result.ResultModel.ResultIdentifiers;
import com.aurevia.exchange.result.ResultModel.ResultKind;
import com.aurevia.exchange.result.ResultModel.ResultReport;
import com.aurevia.exchange.result.ResultModel.Review;
import com.aurevia.exchange.result.ResultModel.ReviewState;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link ResultRoutingService} (XCH-01 routing, ARC-02 tenant isolation).
 *
 * <p>These tests pin boundary validation, authorization denial, tenant concealment, replay and
 * date-handling behaviour that the primary service test does not exercise. They use mocked
 * repository/audit boundaries and a real {@link ResultActionPolicy} so assertions reflect the
 * service's actual decisions.</p>
 */
class ResultRoutingServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "edge-actor";
    private static final String PATIENT = "22222222-2222-2222-2222-222222222222";
    private static final String ORDER = "order-edge";
    private static final String SOURCE = "src-edge";
    private static final String ACCESSION = "ACC-EDGE";
    private static final String DEST = "dest-edge";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");
    private static final String REPORT_1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1";

    private ResultRepository repository;
    private AuditAppender audit;
    private ResultRoutingService service;

    @BeforeEach
    void setUp() {
        repository = mock(ResultRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        service = new ResultRoutingService(repository, new ResultActionPolicy(), transactions, audit,
                Clock.fixed(NOW, ZoneOffset.UTC));
        when(repository.insertReport(any())).thenReturn(true);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "XCH04_RESULT_ROUTING", "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(roles));
    }

    private static ResultIdentifiers ids() {
        return new ResultIdentifiers(PATIENT, SOURCE, ACCESSION, DEST, ORDER);
    }

    private static ResultReport report(int version, ResultKind kind) {
        return new ResultReport(REPORT_1, version, ORDER, ids(), kind, null, null,
                "owner-edge", "queue-edge", NOW, NOW, "checksum-edge");
    }

    private void matched() {
        when(repository.findOrder(ORDER)).thenReturn(Optional.of(
                new ExpectedOrder(ORDER, ids(), "owner-edge", "queue-edge")));
        when(repository.lineage(ORDER, SOURCE, ACCESSION)).thenReturn(List.of());
        when(repository.findReport(ORDER, SOURCE, ACCESSION, 1)).thenReturn(Optional.empty());
        when(repository.findReview(anyString())).thenReturn(Optional.empty());
        when(repository.priorRecipients(ORDER)).thenReturn(List.of());
    }

    private void audited(String action, String outcome) {
        verify(audit, atLeastOnce()).append(any(TenantContext.class), eq("XCH04_RESULT_ROUTING"),
                eq(action), anyString(), eq("EXCHANGE"), anyString(), eq(outcome));
    }

    @Test
    void registerOrderAcceptsMaxLengthAndUnicodeText() {
        authorized("tenant_admin");
        String max128 = "A".repeat(128);
        String arabicRtlEmoji = "نتيجة \u200Fمختبر 😀";
        when(repository.findOrder(ORDER)).thenReturn(Optional.empty());
        when(repository.insertOrder(any())).thenAnswer(invocation -> invocation.getArgument(0));

        ExpectedOrder created = service.registerOrder(new RegisterOrderRequest(
                ORDER, PATIENT, SOURCE, ACCESSION, DEST, max128, arabicRtlEmoji));

        assertEquals(max128, created.owner(), "128-char owner must be accepted");
        assertEquals(arabicRtlEmoji, created.coverageQueue(), "Arabic/RTL/emoji text must be preserved");
        verify(repository).insertOrder(new ExpectedOrder(ORDER, ids(), max128, arabicRtlEmoji));
        audited("XCH04_ORDER_REGISTER", "SUCCESS");
    }

    @Test
    void registerOrderRejectsNullAndNonUuidPatientId() {
        authorized("tenant_admin");

        ApiException nullPatient = assertThrows(ApiException.class, () -> service.registerOrder(
                new RegisterOrderRequest(ORDER, null, SOURCE, ACCESSION, DEST, "owner", "queue")));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_INPUT", nullPatient.code());

        ApiException badUuid = assertThrows(ApiException.class, () -> service.registerOrder(
                new RegisterOrderRequest(ORDER, "not-a-uuid", SOURCE, ACCESSION, DEST, "owner", "queue")));
        assertEquals(422, badUuid.status());
        assertEquals("INVALID_INPUT", badUuid.code());
        verify(repository, never()).insertOrder(any());
    }

    @Test
    void importRejectsNullBlankNonUuidAndTooLongTextFields() {
        authorized("lab_verifier");

        ApiException nullOrder = assertThrows(ApiException.class, () -> service.importResult(
                new ImportResultRequest(null, PATIENT, SOURCE, ACCESSION, DEST, "final", null,
                        NOW.toString(), "checksum-1")));
        assertEquals("INVALID_INPUT", nullOrder.code());

        ApiException blankSource = assertThrows(ApiException.class, () -> service.importResult(
                new ImportResultRequest(ORDER, PATIENT, "   ", ACCESSION, DEST, "final", null,
                        NOW.toString(), "checksum-1")));
        assertEquals("INVALID_INPUT", blankSource.code());

        ApiException badUuid = assertThrows(ApiException.class, () -> service.importResult(
                new ImportResultRequest(ORDER, "12345", SOURCE, ACCESSION, DEST, "final", null,
                        NOW.toString(), "checksum-1")));
        assertEquals("INVALID_INPUT", badUuid.code());

        ApiException tooLong = assertThrows(ApiException.class, () -> service.importResult(
                new ImportResultRequest(ORDER, PATIENT, "S".repeat(129), ACCESSION, DEST, "final", null,
                        NOW.toString(), "checksum-1")));
        assertEquals(422, tooLong.status());
        assertEquals("INVALID_INPUT", tooLong.code());
        verify(repository, never()).insertReport(any());
    }

    @Test
    void importAcceptsMidnightAndDstUtcInstants() {
        authorized("lab_verifier");
        matched();

        Instant midnight = Instant.parse("2026-03-29T00:00:00Z");
        ImportOutcome midnightOutcome = service.importResult(new ImportResultRequest(
                ORDER, PATIENT, SOURCE, ACCESSION, DEST, "final", null, midnight.toString(), "checksum-1"));
        assertNotNull(midnightOutcome.report());
        assertEquals(midnight, midnightOutcome.report().effectiveAt());

        // DST spring/fall UTC instants (service stores instants; no facility TZ field).
        matched();
        Instant springDst = Instant.parse("2026-03-29T01:00:00Z");
        ImportOutcome springOutcome = service.importResult(new ImportResultRequest(
                ORDER, PATIENT, SOURCE, ACCESSION, DEST, "final", null, springDst.toString(), "checksum-1"));
        assertEquals(springDst, springOutcome.report().effectiveAt());

        matched();
        Instant fallDst = Instant.parse("2026-10-25T01:00:00Z");
        ImportOutcome fallOutcome = service.importResult(new ImportResultRequest(
                ORDER, PATIENT, SOURCE, ACCESSION, DEST, "final", null, fallDst.toString(), "checksum-1"));
        assertEquals(fallDst, fallOutcome.report().effectiveAt());
    }

    @Test
    void getReportDeniesInactiveOrWrongRoleAndConcealsOtherTenant() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException inactive = assertThrows(ApiException.class, () -> service.getReport(REPORT_1));
        assertEquals(403, inactive.status());
        audited("XCH04_RESULT_READ", "DENIED");

        authorized("tenant_admin");
        ApiException wrongRole = assertThrows(ApiException.class, () -> service.getReport(REPORT_1));
        assertEquals(403, wrongRole.status());

        // Other-tenant identifier is not visible (repo returns empty) => concealed as not found.
        authorized("clinician");
        when(repository.findReportById(REPORT_1)).thenReturn(Optional.empty());
        ApiException concealed = assertThrows(ApiException.class, () -> service.getReport(REPORT_1));
        assertEquals(404, concealed.status());
        assertEquals("NOT_FOUND", concealed.code());
    }

    @Test
    void acknowledgeDeniesInactiveOrWrongRoleAndRejectsBadVersion() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException inactive = assertThrows(ApiException.class, () -> service.acknowledge(REPORT_1, 1));
        assertEquals(403, inactive.status());
        audited("XCH04_REVIEW_ACK", "DENIED");

        authorized("reception");
        ApiException wrongRole = assertThrows(ApiException.class, () -> service.acknowledge(REPORT_1, 1));
        assertEquals(403, wrongRole.status());

        authorized("clinician");
        ApiException negative = assertThrows(ApiException.class, () -> service.acknowledge(REPORT_1, -1));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());

        when(repository.findReview(REPORT_1)).thenReturn(
                Optional.of(new Review(REPORT_1, 1, ReviewState.UNREVIEWED, null)));
        when(repository.updateReview(REPORT_1, 1, NOW)).thenReturn(0);
        ApiException stale = assertThrows(ApiException.class, () -> service.acknowledge(REPORT_1, 1));
        assertEquals(412, stale.status());
        assertEquals("STALE_VERSION", stale.code());
        audited("XCH04_REVIEW_ACK", "CONFLICT");
    }

    @Test
    void acknowledgeConcealsOtherTenantReviewTask() {
        authorized("clinician");
        when(repository.findReview(REPORT_1)).thenReturn(Optional.empty());
        ApiException concealed = assertThrows(ApiException.class, () -> service.acknowledge(REPORT_1, 1));
        assertEquals(404, concealed.status());
        assertEquals("NOT_FOUND", concealed.code());
    }

    @Test
    void listReconciliationDeniesInactiveMembership() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException inactive = assertThrows(ApiException.class, () -> service.listReconciliation("open"));
        assertEquals(403, inactive.status());
        audited("XCH04_RECONCILIATION_READ", "DENIED");
    }

    @Test
    void sameRequestSentTwiceReturnsStoredRevisionWithoutDuplicateInsert() {
        authorized("lab_verifier");
        ResultReport existing = report(1, ResultKind.FINAL);
        when(repository.findOrder(ORDER)).thenReturn(Optional.of(
                new ExpectedOrder(ORDER, ids(), "owner-edge", "queue-edge")));
        when(repository.lineage(ORDER, SOURCE, ACCESSION)).thenReturn(List.of(existing));

        ImportOutcome outcome = service.importResult(new ImportResultRequest(ORDER, PATIENT, SOURCE,
                ACCESSION, DEST, "final", null, NOW.toString(), "checksum-edge"));

        assertEquals(existing, outcome.report());
        assertNull(outcome.reconciliation());
        verify(repository, never()).insertReport(any());
        verify(repository, never()).insertReview(anyString());
        audited("XCH04_RESULT_REPLAY", "SUCCESS");
    }

    @Test
    void concurrentSameTimeInsertConflictReturnsWinnerRevision() {
        authorized("lab_verifier");
        matched();
        ResultReport winner = report(1, ResultKind.FINAL);
        when(repository.findReport(ORDER, SOURCE, ACCESSION, 1))
                .thenReturn(Optional.empty(), Optional.of(winner));
        when(repository.insertReport(any())).thenReturn(false);

        ImportOutcome replay = service.importResult(new ImportResultRequest(ORDER, PATIENT, SOURCE,
                ACCESSION, DEST, "final", null, NOW.toString(), "checksum-edge"));

        assertEquals(winner, replay.report());
        assertNull(replay.reconciliation());
        verify(repository, never()).insertReview(anyString());
        audited("XCH04_RESULT_REPLAY", "SUCCESS");
    }

    @Test
    void concurrentSameTimeInsertConflictRejectsDifferentPayload() {
        authorized("lab_verifier");
        matched();
        ResultReport differentWinner = new ResultReport(REPORT_1, 1, ORDER, ids(), ResultKind.CRITICAL,
                null, null, "owner-edge", "queue-edge", NOW, NOW, "checksum-edge");
        when(repository.findReport(ORDER, SOURCE, ACCESSION, 1))
                .thenReturn(Optional.empty(), Optional.of(differentWinner));
        when(repository.insertReport(any())).thenReturn(false);

        ApiException conflict = assertThrows(ApiException.class, () -> service.importResult(
                new ImportResultRequest(ORDER, PATIENT, SOURCE, ACCESSION, DEST, "final", null,
                        NOW.toString(), "checksum-edge")));

        assertEquals(409, conflict.status());
        assertEquals("PAYLOAD_CONFLICT", conflict.code());
        audited("XCH04_RESULT_CONFLICT", "CONFLICT");
        verify(repository, never()).insertReview(anyString());
    }

    @Test
    void importAcceptsOffsetTimestampAndNormalizesToUtcInstant() {
        authorized("lab_verifier");
        matched();
        // Service parses ISO-8601 instants via Instant.parse and stores the UTC instant.
        // It has no facility time-zone field; an offset is accepted and normalized (current behavior).
        ImportOutcome outcome = service.importResult(new ImportResultRequest(ORDER, PATIENT, SOURCE,
                ACCESSION, DEST, "final", null, "2026-03-29T03:00:00+03:00", "checksum-edge"));

        assertNotNull(outcome.report());
        assertEquals(Instant.parse("2026-03-29T00:00:00Z"), outcome.report().effectiveAt(),
                "offset timestamp must normalize to the same UTC instant");
        verify(repository).insertReport(any());
    }
}
