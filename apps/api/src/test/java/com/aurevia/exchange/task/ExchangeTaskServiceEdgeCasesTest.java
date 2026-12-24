package com.aurevia.exchange.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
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
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link ExchangeTaskService} (XCH-01, ARC-02).
 *
 * <p>These tests pin real input boundaries and authorization/concealment
 * behavior that the existing service tests do not exercise. They use the same
 * mock repository, fixed clock and inline transaction template style as the
 * neighboring service tests. No production code, contract or migration changes.</p>
 *
 * <p>Not applicable by design (no such service input exists): idempotency key
 * on create/execute (nearest real protection is the duplicate orderRef
 * conflict already covered by {@code ExchangeTaskServiceTest}), and facility
 * time zone / DST date field (the service binds an injected {@link Clock}
 * instant only).</p>
 */
class ExchangeTaskServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private ExchangeTaskRepository repository;
    private AuditAppender audit;
    private ExchangeTaskService service;

    @BeforeEach
    void setUp() {
        TenantContext.set(new TenantContext(ORG, "clinician-a", "EXCHANGE", "corr-edge-1"));
        repository = mock(ExchangeTaskRepository.class);
        audit = mock(AuditAppender.class);
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        service = new ExchangeTaskService(repository, new ExchangeActionPolicy(),
                new TransactionTemplate(manager), audit, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static ExchangeTask initial() {
        return new ExchangeTask(ID, 1, "LOCAL-1", WorkflowState.REQUESTED,
                TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                null, null, null, null, NOW.minusSeconds(60));
    }

    private static ExchangeTask rejected(String reason) {
        return new ExchangeTask(ID, 2, "LOCAL-1", WorkflowState.REJECTED,
                TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                reason, null, null, null, NOW.minusSeconds(60));
    }

    private static ExchangeTask cancelled(String reason) {
        return new ExchangeTask(ID, 2, "LOCAL-1", WorkflowState.CANCELLED,
                TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                reason, null, null, null, NOW.minusSeconds(60));
    }

    private void active(String... roles) {
        when(repository.hasActiveMembership("clinician-a")).thenReturn(true);
        when(repository.activeRoles("clinician-a")).thenReturn(List.of(roles));
    }

    /**
     * Maximum-length orderRef (128 chars, valid charset) is accepted and stored
     * unchanged, proving the {@code <= 128} boundary passes.
     */
    @Test
    void createAcceptsMaxLengthOrderReference() {
        active("clinician");
        String orderRef = "A".repeat(128);
        when(repository.find(any())).thenReturn(Optional.of(new ExchangeTask(ID, 1, orderRef,
                WorkflowState.REQUESTED, TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                null, null, null, null, NOW.minusSeconds(60))));

        ExchangeTask created = service.create(new CreateExchangeRequest(orderRef));

        assertEquals(orderRef, created.orderRef());
        ArgumentCaptor<String> id = ArgumentCaptor.forClass(String.class);
        verify(repository).insert(eq(ORG), id.capture(), eq(orderRef));
        verify(repository).appendEvent(id.getValue(), 1, ExchangeDimension.WORKFLOW,
                "EXCHANGE_CREATE", null, "requested", null, null);
    }

    /**
     * Arabic text, RTL mark and emoji are rejected in orderRef because the
     * service enforces a printable ASCII identifier charset.
     */
    @Test
    void createRejectsOrderReferenceWithArabicRtlOrEmoji() {
        assertApi(422, "INVALID_ORDER_REF", () -> service.create(new CreateExchangeRequest("طلب-123")));
        assertApi(422, "INVALID_ORDER_REF", () -> service.create(new CreateExchangeRequest("order\u200Fmark")));
        assertApi(422, "INVALID_ORDER_REF", () -> service.create(new CreateExchangeRequest("order-😀")));
        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Maximum-length reason (500 chars) is accepted on REJECT and passed through
     * to the state update and workflow event, proving the length==500 pass branch.
     */
    @Test
    void rejectAcceptsMaxLengthReason() {
        active("lab_collector");
        String reason = "x".repeat(500);
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);
        when(repository.find(ID)).thenReturn(Optional.of(rejected(reason)));

        ExchangeTask result = service.execute(ID, 1, ExchangeCommand.REJECT, reason);

        assertEquals(reason, result.reason());
        ArgumentCaptor<ExchangeTask> next = ArgumentCaptor.forClass(ExchangeTask.class);
        verify(repository).updateState(eq(ID), eq(1), next.capture());
        assertEquals(reason, next.getValue().reason());
        verify(repository).appendEvent(ID, 2, ExchangeDimension.WORKFLOW,
                "EXCHANGE_REJECT", "requested", "rejected", reason, null);
    }

    /**
     * Arabic text, RTL mark and emoji are accepted in a workflow reason because
     * the service only trims and length-checks reason text.
     */
    @Test
    void rejectAcceptsUnicodeReason() {
        active("lab_collector");
        String reason = "سبب الرفض \u200F 😀";
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);
        when(repository.find(ID)).thenReturn(Optional.of(rejected(reason)));

        ExchangeTask result = service.execute(ID, 1, ExchangeCommand.REJECT, reason);

        assertEquals(reason, result.reason());
        ArgumentCaptor<ExchangeTask> next = ArgumentCaptor.forClass(ExchangeTask.class);
        verify(repository).updateState(eq(ID), eq(1), next.capture());
        assertEquals(reason, next.getValue().reason());
        verify(repository).appendEvent(ID, 2, ExchangeDimension.WORKFLOW,
                "EXCHANGE_REJECT", "requested", "rejected", reason, null);
    }

    /**
     * Cancel also accepts Unicode reason text, covering the other reason-required
     * workflow command path.
     */
    @Test
    void cancelAcceptsUnicodeReason() {
        active("lab_collector");
        String reason = "إلغاء مؤقت 🙂";
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);
        when(repository.find(ID)).thenReturn(Optional.of(cancelled(reason)));

        ExchangeTask result = service.execute(ID, 1, ExchangeCommand.CANCEL, reason);

        assertEquals(reason, result.reason());
        verify(repository).appendEvent(ID, 2, ExchangeDimension.WORKFLOW,
                "EXCHANGE_CANCEL", "requested", "cancelled", reason, null);
    }

    /**
     * A caller without the workflow permission (reception) is denied on execute
     * and no task lookup, state write or event is performed.
     */
    @Test
    void executeWorkflowDeniedForWrongRole() {
        active("reception");

        ApiException failure = assertThrows(ApiException.class,
                () -> service.execute(ID, 1, ExchangeCommand.ACCEPT, null));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(repository, never()).loadForUpdate(any());
        verify(repository, never()).updateState(any(), org.mockito.ArgumentMatchers.anyInt(), any());
        verify(repository, never()).appendEvent(any(), org.mockito.ArgumentMatchers.anyInt(),
                any(), any(), any(), any(), any(), any());
        verify(audit).append(any(), eq("EXCHANGE_WORKFLOW"), eq("EXCHANGE_WORKFLOW"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("DENIED"));
    }

    /**
     * A caller without transmission permission (reception) is denied on a
     * transmission command and no task lookup, state write or event is performed.
     */
    @Test
    void executeTransmissionDeniedForWrongRole() {
        active("reception");

        ApiException failure = assertThrows(ApiException.class,
                () -> service.execute(ID, 1, ExchangeCommand.SEND, null));

        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(repository, never()).loadForUpdate(any());
        verify(repository, never()).updateState(any(), org.mockito.ArgumentMatchers.anyInt(), any());
        verify(repository, never()).appendEvent(any(), org.mockito.ArgumentMatchers.anyInt(),
                any(), any(), any(), any(), any(), any());
        verify(audit).append(any(), eq("EXCHANGE_TRANSMISSION"), eq("EXCHANGE_TRANSMISSION"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("DENIED"));
    }

    /**
     * Cross-tenant or missing identifier is concealed as NOT_FOUND on read and
     * execute. The mock returning empty models the RLS-concealed row; this proves
     * the service decision only (real PostgreSQL FORCE RLS isolation is proven by
     * existing Postgres integration tests).
     */
    @Test
    void crossTenantIdentifierLooksNotFound() {
        active("clinician");
        when(repository.find(ID)).thenReturn(Optional.empty());
        when(repository.loadForUpdate(ID)).thenReturn(Optional.empty());

        ApiException getFailure = assertThrows(ApiException.class, () -> service.get(ID));
        assertEquals(404, getFailure.status());
        assertEquals("NOT_FOUND", getFailure.code());
        verify(repository, never()).history(any());
        verify(audit, never()).append(any(), eq("EXCHANGE_READ"), eq("EXCHANGE_READ"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("SUCCESS"));

        ApiException execFailure = assertThrows(ApiException.class,
                () -> service.execute(ID, 1, ExchangeCommand.ACCEPT, null));
        assertEquals(404, execFailure.status());
        assertEquals("NOT_FOUND", execFailure.code());
        verify(repository, never()).updateState(any(), org.mockito.ArgumentMatchers.anyInt(), any());
        verify(repository, never()).appendEvent(any(), org.mockito.ArgumentMatchers.anyInt(),
                any(), any(), any(), any(), any(), any());
        verify(audit, never()).append(any(), eq("EXCHANGE_ACCEPT"), eq("EXCHANGE_ACCEPT"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("SUCCESS"));
    }

    /**
     * A clinical review binds the injected clock instant even at a midnight UTC
     * boundary. The service has no facility time zone field; DST/facility TZ
     * conversion is not applicable to this service input.
     */
    @Test
    void acknowledgeBindsMidnightUtcClockInstant() {
        Instant midnightUtc = Instant.parse("2026-03-29T00:00:00Z");
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        ExchangeTaskService midnightService = new ExchangeTaskService(repository,
                new ExchangeActionPolicy(), new TransactionTemplate(manager), audit,
                Clock.fixed(midnightUtc, ZoneOffset.UTC));

        active("clinician");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);
        ExchangeTask acknowledged = new ExchangeTask(ID, 2, "LOCAL-1", WorkflowState.REQUESTED,
                TransmissionState.PENDING, ClinicalReviewState.ACKNOWLEDGED,
                null, null, midnightUtc, 1, NOW.minusSeconds(60));
        when(repository.find(ID)).thenReturn(Optional.of(acknowledged));

        ExchangeTask result = midnightService.execute(ID, 1, ExchangeCommand.ACKNOWLEDGE, null);

        ArgumentCaptor<ExchangeTask> next = ArgumentCaptor.forClass(ExchangeTask.class);
        verify(repository).updateState(eq(ID), eq(1), next.capture());
        assertEquals(midnightUtc, next.getValue().reviewedAt());
        assertEquals(1, next.getValue().reviewedRevision());
        assertNull(next.getValue().reviewedBy());
        assertEquals(midnightUtc, result.reviewedAt());
        verify(repository).appendEvent(ID, 2, ExchangeDimension.CLINICAL_REVIEW,
                "EXCHANGE_ACKNOWLEDGE", "unreviewed", "acknowledged", null, 1);
    }

    private static void assertApi(int status, String code, org.junit.jupiter.api.function.Executable action) {
        ApiException failure = assertThrows(ApiException.class, action);
        assertEquals(status, failure.status());
        assertEquals(code, failure.code());
    }
}
