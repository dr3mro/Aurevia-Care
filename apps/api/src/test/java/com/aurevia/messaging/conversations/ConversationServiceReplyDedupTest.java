package com.aurevia.messaging.conversations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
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
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.api.contract.IdempotencyKey;
import com.aurevia.audit.AuditAppender;
import com.aurevia.messaging.conversations.ConversationContract.Conversation;
import com.aurevia.messaging.conversations.ConversationContract.Message;
import com.aurevia.messaging.conversations.ConversationContract.ReplyRequest;
import com.aurevia.messaging.conversations.ConversationContract.SenderKind;
import com.aurevia.messaging.conversations.ConversationContract.State;
import com.aurevia.messaging.conversations.ConversationContract.UnitKey;
import com.aurevia.messaging.conversations.ConversationContract.View;
import com.aurevia.messaging.units.CareUnitDirectoryService;
import com.aurevia.messaging.units.InMemoryMessagingStore;
import com.aurevia.messaging.units.MessagingActions;
import com.aurevia.messaging.units.MessagingContract.CareUnit;
import com.aurevia.messaging.units.MessagingContract.ConnectionContext;
import com.aurevia.messaging.units.MessagingContract.ConnectionState;
import com.aurevia.messaging.units.MessagingContract.PatientUnitConnection;
import com.aurevia.tenant.TenantContext;

/**
 * Deterministic unit coverage for conversation reply deduplication race and replay-conflict
 * branches that are hard to force through the HTTP/PostgreSQL path.
 *
 * <p>These tests pin the service behavior when {@code insertMessageIfAbsent} reports a concurrent
 * winner: same body replays the accepted message view with no second durable write, while a missing
 * raced row or different body is refused as {@code IDEMPOTENCY_CONFLICT}.</p>
 */
@ExtendWith(MockitoExtension.class)
class ConversationServiceReplyDedupTest {

    private static final IdempotencyKey KEY = IdempotencyKey.parse("reply-dedup-race-1");
    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT_ID = "22222222-2222-2222-2222-222222222222";
    private static final String CONVERSATION_ID = "33333333-3333-3333-3333-333333333333";
    private static final String CONNECTION_ID = "44444444-4444-4444-4444-444444444444";
    private static final String LAB_UNIT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String PATIENT = "patient-a";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");

    @Mock
    private ConversationRepository repository;
    @Mock
    private TransactionTemplate transactions;
    @Mock
    private AuditAppender audit;

    private ConversationService service;

    /**
     * Build the service with real action and connection matrices and a synchronous transaction
     * template so the race branch can be driven deterministically.
     */
    @BeforeEach
    void setUp() {
        InMemoryMessagingStore unitStore = new InMemoryMessagingStore();
        CareUnitDirectoryService directory = new CareUnitDirectoryService(unitStore, new MessagingActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        service = new ConversationService(repository, new ConversationActions(), transactions, audit, directory);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, PATIENT, "PURPOSE", "corr-reply-dedup"));
        unitStore.addMember(ORG, PATIENT, "patient", true);
        unitStore.addPatient(ORG, PATIENT_ID);
        unitStore.linkPatient(ORG, PATIENT, PATIENT_ID);
        unitStore.addUnit(new CareUnit(LAB_UNIT_ID, ORG, "facility-1", "Synthetic Lab",
                List.of("results"), true, "lab"));
        unitStore.insertConnection(ORG, new PatientUnitConnection(CONNECTION_ID, ORG, PATIENT_ID,
                LAB_UNIT_ID, ConnectionContext.ORDER, "order-ref-" + CONNECTION_ID, "rel-" + CONNECTION_ID,
                ConnectionState.ACTIVE, PATIENT, NOW, NOW, null));
        lenient().when(repository.hasActiveMembership(PATIENT)).thenReturn(true);
        lenient().when(repository.activeRoles(PATIENT)).thenReturn(List.of("patient"));
    }

    /** Clear the thread-local tenant context after each test. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static Conversation conversation() {
        return new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT, "lab", CONNECTION_ID,
                "topic", State.RESOLVED, null, 0, 0, NOW);
    }

    private static Message racedMessage(String body) {
        return new Message("55555555-5555-5555-5555-555555555555", CONVERSATION_ID, 4,
                SenderKind.PATIENT, PATIENT, "patient", body, NOW);
    }

    private void stubAuthorizedReply() {
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(conversation()));
        when(repository.patientLinkActive(PATIENT, PATIENT_ID)).thenReturn(true);
    }

    /**
     * A concurrent insert winner with the same body is replayed as the original outcome and does
     * not append a second state transition, event or outbox fact.
     */
    @Test
    void raceInsertWithSameBodyReplaysWithoutSecondWrite() {
        stubAuthorizedReply();
        when(repository.findMessageByClientId(CONVERSATION_ID, KEY.value()))
                .thenReturn(Optional.empty(), Optional.of(racedMessage("one more question")));
        when(repository.insertMessageIfAbsent(eq(CONVERSATION_ID), anyInt(), eq("patient"),
                eq(PATIENT), eq("patient"), eq("one more question"), eq(KEY.value()))).thenReturn(false);
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(
                new Conversation(CONVERSATION_ID, 3, PATIENT_ID, PATIENT, "lab", CONNECTION_ID,
                        "topic", State.AWAITING_STAFF, null, 0, 0, NOW)));
        when(repository.messages(CONVERSATION_ID)).thenReturn(List.of(racedMessage("one more question")));
        when(repository.events(CONVERSATION_ID)).thenReturn(List.of());

        View view = service.reply(CONVERSATION_ID, new ReplyRequest("one more question"), 2, KEY);

        assertEquals(State.AWAITING_STAFF, view.conversation().state());
        assertEquals(3, view.conversation().version());
        assertEquals(1, view.messages().size());
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }

    /**
     * A concurrent insert winner that cannot be re-read is refused as an idempotency conflict
     * without durable second-write side effects.
     */
    @Test
    void raceInsertWithMissingRacedRowIsConflict() {
        stubAuthorizedReply();
        when(repository.findMessageByClientId(CONVERSATION_ID, KEY.value()))
                .thenReturn(Optional.empty(), Optional.empty());
        when(repository.insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString())).thenReturn(false);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.reply(CONVERSATION_ID, new ReplyRequest("one more question"), 2, KEY));

        assertEquals(409, failure.status());
        assertEquals("IDEMPOTENCY_CONFLICT", failure.code());
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }

    /**
     * A concurrent insert winner whose stored body differs from the retried command is refused as
     * an idempotency conflict with no second-write side effects.
     */
    @Test
    void raceInsertWithDifferentBodyIsConflict() {
        stubAuthorizedReply();
        when(repository.findMessageByClientId(CONVERSATION_ID, KEY.value()))
                .thenReturn(Optional.empty(), Optional.of(racedMessage("original body")));
        when(repository.insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString())).thenReturn(false);

        ApiException failure = assertThrows(ApiException.class,
                () -> service.reply(CONVERSATION_ID, new ReplyRequest("changed body"), 2, KEY));

        assertEquals(409, failure.status());
        assertEquals("IDEMPOTENCY_CONFLICT", failure.code());
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }
}
