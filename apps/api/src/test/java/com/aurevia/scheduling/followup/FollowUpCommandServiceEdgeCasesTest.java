package com.aurevia.scheduling.followup;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.time.LocalDate;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;

/**
 * Edge-case coverage for {@link FollowUpCommandService} (CLN-01, ARC-02). The
 * command boundary owns transaction delegation only; these tests prove that
 * edge inputs, denial/conflict outcomes and date strings are passed through or
 * rethrown unchanged by the real command wrapper. Domain validation, timezone
 * arithmetic and idempotency behavior belong to {@link FollowUpService} and are
 * covered by its tests; this class does not fabricate command inputs that do not
 * exist.
 */
class FollowUpCommandServiceEdgeCasesTest {

    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String EPOCH = "2026-03-06T15:00:00Z";
    private static final String UNICODE_REASON = "مراجعة\u200F🙂 reason";

    private FollowUpService service;
    private TransactionTemplate transactions;
    private FollowUpCommandService commands;
    private FollowUpSuggestion suggestion;
    private CareTeamTask task;

    @BeforeEach
    void setUp() {
        service = mock(FollowUpService.class);
        transactions = mock(TransactionTemplate.class);
        // Run the callback without a database: the fake stands in for the
        // tenant-guarded template so this tier stays fast and deterministic.
        when(transactions.execute(any(TransactionCallback.class))).thenAnswer(invocation -> {
            TransactionCallback<?> callback = (TransactionCallback<?>) invocation.getArgument(0);
            return callback.doInTransaction(null);
        });
        commands = new FollowUpCommandService(service, transactions);
        suggestion = new FollowUpSuggestion(ID, "org", "patient", "CLINIC", "FOLLOW",
                Instant.parse(EPOCH), "UTC", LocalDate.of(2026, 3, 20), 14, "CONFIGURED_INTERVAL",
                "rule", null, false, null, 1);
        task = new CareTeamTask("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "org", ID, "nurse",
                LocalDate.of(2026, 3, 18), "call", CareTeamTask.OPEN, null, "clinician",
                Instant.parse(EPOCH));
    }

    @Test
    void suggestPassesMidnightAndDstEncounterInstantsThrough() {
        String midnightUtc = "2026-03-02T00:00:00Z";
        String dstFallBackInstant = "2026-11-01T05:30:00Z";
        when(service.suggest("patient", "CLINIC", "FOLLOW", midnightUtc)).thenReturn(suggestion);
        when(service.suggest("patient", "CLINIC_A", "FOLLOW", dstFallBackInstant)).thenReturn(suggestion);

        assertSame(suggestion, commands.suggest("patient", "CLINIC", "FOLLOW", midnightUtc));
        assertSame(suggestion, commands.suggest("patient", "CLINIC_A", "FOLLOW", dstFallBackInstant));

        verify(service).suggest("patient", "CLINIC", "FOLLOW", midnightUtc);
        verify(service).suggest("patient", "CLINIC_A", "FOLLOW", dstFallBackInstant);
    }

    @Test
    void overridePassesUnicodeRtlEmojiAndMaxLengthReasonThrough() {
        String maxReason = "x".repeat(200);
        String requestedDate = "2026-03-30";
        when(service.override(ID, requestedDate, UNICODE_REASON)).thenReturn(suggestion);
        when(service.override(ID, requestedDate, maxReason)).thenReturn(suggestion);

        assertSame(suggestion, commands.override(ID, requestedDate, UNICODE_REASON));
        assertSame(suggestion, commands.override(ID, requestedDate, maxReason));

        verify(service).override(ID, requestedDate, UNICODE_REASON);
        verify(service).override(ID, requestedDate, maxReason);
    }

    @Test
    void createTaskPassesUnicodeRtlEmojiAndMaxLengthFieldsThrough() {
        String unicodeOwner = "ممرضة\u200F-A🙂";
        String unicodeInstruction = "اتصل بالمريض\u200F🙂 before visit";
        String maxOwner = "o".repeat(64);
        String maxInstruction = "i".repeat(500);
        String dstBoundaryDate = "2026-11-01";
        when(service.createTask(ID, unicodeOwner, "2026-03-18", unicodeInstruction)).thenReturn(task);
        when(service.createTask(ID, maxOwner, dstBoundaryDate, maxInstruction)).thenReturn(task);

        assertSame(task, commands.createTask(ID, unicodeOwner, "2026-03-18", unicodeInstruction));
        assertSame(task, commands.createTask(ID, maxOwner, dstBoundaryDate, maxInstruction));

        verify(service).createTask(ID, unicodeOwner, "2026-03-18", unicodeInstruction);
        verify(service).createTask(ID, maxOwner, dstBoundaryDate, maxInstruction);
    }

    @Test
    void completeTaskPassesUnicodeRtlEmojiAndMaxLengthOutcomeThrough() {
        String unicodeOutcome = "تم الاتصال\u200F🙂 confirmed";
        String maxOutcome = "z".repeat(200);
        CareTeamTask completed = task.complete(unicodeOutcome);
        CareTeamTask completedMax = task.complete(maxOutcome);
        when(service.completeTask(task.id(), unicodeOutcome)).thenReturn(completed);
        when(service.completeTask(task.id(), maxOutcome)).thenReturn(completedMax);

        assertSame(completed, commands.completeTask(task.id(), unicodeOutcome));
        assertSame(completedMax, commands.completeTask(task.id(), maxOutcome));

        verify(service).completeTask(task.id(), unicodeOutcome);
        verify(service).completeTask(task.id(), maxOutcome);
    }

    @Test
    void nullAndEmptyInputsPropagateServiceInvalidInputAsIs() {
        ApiException nullPatient = new ApiException(422, "INVALID_PATIENT_ID", "PATIENT_ID must be a UUID");
        ApiException emptyEncounter = new ApiException(422, "INVALID_ENCOUNTER_AT", "ENCOUNTER_AT must be a UTC instant");
        ApiException nullSuggestion = new ApiException(422, "INVALID_SUGGESTION_ID", "SUGGESTION_ID must be a UUID");
        ApiException emptyReason = new ApiException(422, "INVALID_REASON", "REASON must be 1-200 characters");
        ApiException emptyOwner = new ApiException(422, "INVALID_OWNER", "OWNER must be 1-64 characters");
        ApiException nullTask = new ApiException(422, "INVALID_TASK_ID", "TASK_ID must be a UUID");
        when(service.suggest(null, "CLINIC", "FOLLOW", EPOCH)).thenThrow(nullPatient);
        when(service.suggest("patient", "CLINIC", "FOLLOW", "")).thenThrow(emptyEncounter);
        when(service.override(null, "2026-03-25", "why")).thenThrow(nullSuggestion);
        when(service.override(ID, "2026-03-25", "")).thenThrow(emptyReason);
        when(service.createTask(ID, "", "2026-03-18", "call")).thenThrow(emptyOwner);
        when(service.completeTask(null, "done")).thenThrow(nullTask);

        assertSame(nullPatient, assertThrows(ApiException.class,
                () -> commands.suggest(null, "CLINIC", "FOLLOW", EPOCH)));
        assertSame(emptyEncounter, assertThrows(ApiException.class,
                () -> commands.suggest("patient", "CLINIC", "FOLLOW", "")));
        assertSame(nullSuggestion, assertThrows(ApiException.class,
                () -> commands.override(null, "2026-03-25", "why")));
        assertSame(emptyReason, assertThrows(ApiException.class,
                () -> commands.override(ID, "2026-03-25", "")));
        assertSame(emptyOwner, assertThrows(ApiException.class,
                () -> commands.createTask(ID, "", "2026-03-18", "call")));
        assertSame(nullTask, assertThrows(ApiException.class,
                () -> commands.completeTask(null, "done")));

        verify(service).suggest(null, "CLINIC", "FOLLOW", EPOCH);
        verify(service).suggest("patient", "CLINIC", "FOLLOW", "");
        verify(service).override(null, "2026-03-25", "why");
        verify(service).override(ID, "2026-03-25", "");
        verify(service).createTask(ID, "", "2026-03-18", "call");
        verify(service).completeTask(null, "done");
    }

    @Test
    void wrongRoleDenialPropagatesAsForbidden() {
        ApiException denial = new ApiException(403, "FORBIDDEN", "missing action permission");
        when(service.createTask(ID, "nurse", "2026-03-18", "call")).thenThrow(denial);

        ApiException thrown = assertThrows(ApiException.class,
                () -> commands.createTask(ID, "nurse", "2026-03-18", "call"));

        assertSame(denial, thrown);
        assertEquals(403, thrown.status());
        assertEquals("FORBIDDEN", thrown.code());
        verify(service).createTask(ID, "nurse", "2026-03-18", "call");
    }

    @Test
    void crossTenantIdentifierPropagatesAsNotFound() {
        // Cross-tenant lookups must be concealed as not found (404), never as a
        // different-tenant data leak.
        ApiException concealed = new ApiException(404, "NOT_FOUND", "follow-up suggestion not found");
        when(service.override(ID, "2026-03-25", "why")).thenThrow(concealed);
        when(service.tasks(ID)).thenThrow(new ApiException(404, "NOT_FOUND", "follow-up suggestion not found"));

        ApiException overrideThrown = assertThrows(ApiException.class,
                () -> commands.override(ID, "2026-03-25", "why"));
        ApiException tasksThrown = assertThrows(ApiException.class, () -> commands.tasks(ID));

        assertSame(concealed, overrideThrown);
        assertEquals(404, overrideThrown.status());
        assertEquals("NOT_FOUND", overrideThrown.code());
        assertEquals(404, tasksThrown.status());
        assertEquals("NOT_FOUND", tasksThrown.code());
        verify(service).override(ID, "2026-03-25", "why");
        verify(service).tasks(ID);
    }

    @Test
    void staleVersionPropagatesAsPreconditionFailed() {
        ApiException stale = new ApiException(412, "STALE_VERSION", "the suggestion changed since it was read");
        when(service.confirm(ID, 1)).thenThrow(stale);

        ApiException thrown = assertThrows(ApiException.class, () -> commands.confirm(ID, 1));

        assertSame(stale, thrown);
        assertEquals(412, thrown.status());
        assertEquals("STALE_VERSION", thrown.code());
        verify(service).confirm(ID, 1);
    }
}
