package com.aurevia.exchange.task;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.audit.AuditAppender;
import com.aurevia.tenant.TenantContext;

/**
 * Controller-boundary edge cases for {@link ExchangeTaskController} (XCH-01, ARC-02).
 *
 * <p>These tests drive the real controller and real {@link ExchangeTaskService}
 * through MockMvc with a mocked {@link ExchangeTaskRepository} and
 * {@link AuditAppender}, an inline {@link TransactionTemplate} that executes the
 * callback immediately, a real {@link ExchangeActionPolicy}, and a fixed
 * {@link Clock}. They pin HTTP status/code and service decisions that were not
 * exercised by the existing controller tests.</p>
 *
 * <p>Not applicable by design (no such input exists): there is no idempotency-key
 * field/header on create or execute (nearest real protection is the duplicate
 * {@code orderRef} unique constraint surfaced as {@link DuplicateKeyException},
 * asserted here as a 409 conflict; "same key at the same time" is not applicable
 * because there is no idempotency key and no concurrent request input). There is
 * no date/timezone/DST/facility-time-zone request field; the service binds only
 * the injected {@link Clock} instant (midnight UTC bound already pinned by the
 * service edge-case test).</p>
 */
class ExchangeTaskControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String SUBJECT = "clinician-a";
    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final Instant FIXED_NOW = Instant.parse("2026-03-29T01:00:00Z");

    private ExchangeTaskRepository repository;
    private AuditAppender audit;
    private MockMvc mvc;

    /** Wire real service behind the controller with deterministic mocked boundaries. */
    @BeforeEach
    void setUp() {
        TenantContext.set(new TenantContext(ORG, SUBJECT, "EXCHANGE", "corr-edge-ctrl-1"));
        repository = mock(ExchangeTaskRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        ExchangeTaskService service = new ExchangeTaskService(repository, new ExchangeActionPolicy(),
                transactions, audit, Clock.fixed(FIXED_NOW, ZoneOffset.UTC));
        mvc = MockMvcBuilders.standaloneSetup(new ExchangeTaskController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static ExchangeTask initial() {
        return new ExchangeTask(ID, 1, "LOCAL-1", WorkflowState.REQUESTED,
                TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                null, null, null, null, FIXED_NOW.minusSeconds(60));
    }

    private static ExchangeTask rejected(String reason) {
        return new ExchangeTask(ID, 2, "LOCAL-1", WorkflowState.REJECTED,
                TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                reason, null, null, null, FIXED_NOW.minusSeconds(60));
    }

    private void active(String... roles) {
        when(repository.hasActiveMembership(SUBJECT)).thenReturn(true);
        when(repository.activeRoles(SUBJECT)).thenReturn(List.of(roles));
    }

    /**
     * Null, empty and blank orderRef are rejected at the HTTP boundary with the
     * service's validation error (missing/empty input case).
     */
    @Test
    void createRejectsNullEmptyAndBlankOrderRef() throws Exception {
        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"   \"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Over-maximum and bad-charset orderRef are rejected at the HTTP boundary.
     */
    @Test
    void createRejectsOverMaxAndBadCharsetOrderRef() throws Exception {
        String overMax = "A".repeat(129);
        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"" + overMax + "\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"bad ref!\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Arabic text, RTL mark and emoji in orderRef are rejected by the real
     * printable-ASCII identifier rule (text-field unicode case, controller boundary).
     */
    @Test
    void createRejectsOrderRefWithArabicRtlOrEmoji() throws Exception {
        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"طلب-123\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"order\\u200Fmark\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"order-😀\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_REF"));

        verify(repository, never()).insert(any(), any(), any());
    }

    /**
     * Maximum-length 128-char printable ASCII orderRef is accepted end-to-end
     * through the controller and real service.
     */
    @Test
    void createAcceptsMaxLengthOrderRef() throws Exception {
        active("clinician");
        String orderRef = "A".repeat(128);
        when(repository.find(any())).thenReturn(Optional.of(new ExchangeTask(ID, 1, orderRef,
                WorkflowState.REQUESTED, TransmissionState.PENDING, ClinicalReviewState.UNREVIEWED,
                null, null, null, null, FIXED_NOW.minusSeconds(60))));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"" + orderRef + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/exchange-tasks/" + ID))
                .andExpect(jsonPath("$.orderRef").value(orderRef))
                .andExpect(jsonPath("$.workflowState").value("requested"));

        ArgumentCaptor<String> id = ArgumentCaptor.forClass(String.class);
        verify(repository).insert(eq(ORG), id.capture(), eq(orderRef));
        verify(repository).appendEvent(id.getValue(), 1, ExchangeDimension.WORKFLOW,
                "EXCHANGE_CREATE", null, "requested", null, null);
        verify(audit).append(any(), eq("EXCHANGE_CREATE"), eq("EXCHANGE_CREATE"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(id.getValue()), eq("SUCCESS"));
    }

    /**
     * A duplicate order reference is refused as 409 CONFLICT by the real service.
     * This is the nearest real protection for "same idempotency key twice": no
     * idempotency-key field exists on this endpoint.
     */
    @Test
    void createDuplicateOrderRefConflicts() throws Exception {
        active("clinician");
        when(repository.insert(eq(ORG), any(), eq("LOCAL-1")))
                .thenThrow(new DuplicateKeyException("duplicate order reference"));

        mvc.perform(post("/api/v1/exchange-tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderRef\":\"LOCAL-1\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        verify(audit).append(any(), eq("EXCHANGE_CREATE"), eq("EXCHANGE_CREATE"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq("LOCAL-1"), eq("CONFLICT"));
        verify(repository, never()).appendEvent(any(), anyInt(), any(), any(), any(), any(), any(), any());
    }

    /**
     * Missing or blank reason on reject/cancel is rejected at the HTTP boundary.
     * The no-body request exercises the controller's {@code request == null} path.
     */
    @Test
    void rejectAndCancelRejectMissingOrBlankReason() throws Exception {
        active("lab_collector");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/reject")
                        .header("If-Match", "1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/reject")
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"   \"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/cancel")
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":null}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));

        verify(repository, never()).updateState(any(), anyInt(), any());
        verify(repository, never()).appendEvent(any(), anyInt(), any(), any(), any(), any(), any(), any());
    }

    /**
     * Over-maximum reason is rejected at the HTTP boundary.
     */
    @Test
    void rejectRejectsOverMaxReason() throws Exception {
        active("lab_collector");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        String overMax = "x".repeat(501);

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/reject")
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"" + overMax + "\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        verify(repository, never()).updateState(any(), anyInt(), any());
    }

    /**
     * Maximum-length 500-char reason is accepted through the controller and the
     * normalized reason is stored and emitted on the transition event.
     */
    @Test
    void rejectAcceptsMaxLengthReason() throws Exception {
        active("lab_collector");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);

        String maxReason = "r".repeat(500);
        when(repository.find(ID)).thenReturn(Optional.of(rejected(maxReason)));
        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/reject")
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"" + maxReason + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reason").value(maxReason));

        ArgumentCaptor<ExchangeTask> next = ArgumentCaptor.forClass(ExchangeTask.class);
        verify(repository).updateState(eq(ID), eq(1), next.capture());
        org.junit.jupiter.api.Assertions.assertEquals(maxReason, next.getValue().reason());
        ArgumentCaptor<String> eventReason = ArgumentCaptor.forClass(String.class);
        verify(repository).appendEvent(eq(ID), eq(2), eq(ExchangeDimension.WORKFLOW),
                eq("EXCHANGE_REJECT"), eq("requested"), eq("rejected"), eventReason.capture(), eq(null));
        org.junit.jupiter.api.Assertions.assertEquals(maxReason, eventReason.getValue());
    }

    /**
     * Unicode/RTL/emoji reason is accepted through the controller and propagated
     * to the stored state and transition event.
     */
    @Test
    void rejectAcceptsUnicodeRtlAndEmojiReason() throws Exception {
        active("lab_collector");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.of(initial()));
        when(repository.updateState(eq(ID), eq(1), any())).thenReturn(1);

        String unicodeReason = "سبب الرفض \u200F 😀";
        when(repository.find(ID)).thenReturn(Optional.of(rejected(unicodeReason)));
        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/reject")
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"سبب الرفض \\u200F 😀\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reason").value(unicodeReason));

        ArgumentCaptor<ExchangeTask> next = ArgumentCaptor.forClass(ExchangeTask.class);
        verify(repository).updateState(eq(ID), eq(1), next.capture());
        org.junit.jupiter.api.Assertions.assertEquals(unicodeReason, next.getValue().reason());
        verify(repository).appendEvent(eq(ID), eq(2), eq(ExchangeDimension.WORKFLOW),
                eq("EXCHANGE_REJECT"), eq("requested"), eq("rejected"), eq(unicodeReason), eq(null));
    }

    /**
     * Wrong-role caller is denied on execute (workflow and transmission commands)
     * with no task load, state write or transition event.
     */
    @Test
    void executeDeniedForWrongRole() throws Exception {
        active("reception");

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/accept")
                        .header("If-Match", "1"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/send")
                        .header("If-Match", "1"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).loadForUpdate(any());
        verify(repository, never()).updateState(any(), anyInt(), any());
        verify(repository, never()).appendEvent(any(), anyInt(), any(), any(), any(), any(), any(), any());
        verify(audit).append(any(), eq("EXCHANGE_WORKFLOW"), eq("EXCHANGE_WORKFLOW"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("DENIED"));
        verify(audit).append(any(), eq("EXCHANGE_TRANSMISSION"), eq("EXCHANGE_TRANSMISSION"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("DENIED"));
    }

    /**
     * A cross-tenant/missing identifier is concealed as 404 on execute. The
     * authorized membership/roles are stubbed so the request reaches the
     * repository lookup and returns NOT_FOUND (not 403).
     */
    @Test
    void executeConcealsMissingOrCrossTenantIdentifier() throws Exception {
        active("clinician");
        when(repository.loadForUpdate(ID)).thenReturn(Optional.empty());

        mvc.perform(post("/api/v1/exchange-tasks/" + ID + "/accept")
                        .header("If-Match", "1"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("exchange task not found"));

        verify(repository, never()).updateState(any(), anyInt(), any());
        verify(repository, never()).appendEvent(any(), anyInt(), any(), any(), any(), any(), any(), any());
        verify(audit, never()).append(any(), eq("EXCHANGE_ACCEPT"), eq("EXCHANGE_ACCEPT"),
                eq("EXCHANGE_TASK"), eq("EXCHANGE"), eq(ID), eq("SUCCESS"));
    }
}
