package com.aurevia.messaging.conversations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.audit.AuditAppender;
import com.aurevia.messaging.conversations.ConversationContract.Conversation;
import com.aurevia.messaging.conversations.ConversationContract.Message;
import com.aurevia.messaging.conversations.ConversationContract.SenderKind;
import com.aurevia.messaging.conversations.ConversationContract.State;
import com.aurevia.messaging.conversations.PatientConnectionVerifier.VerifiedConnection;
import com.aurevia.tenant.TenantContext;

/**
 * Hostile and boundary inputs for the MSG-01 conversation lifecycle driven through the real
 * {@link ConversationController}.
 *
 * <p>Requests travel through the controller, {@link ConversationService} and
 * {@link ConversationActions} with mocked repository, transaction, audit and connection
 * boundaries. The assertions pin behavior that exists today: validation before durable access,
 * role/unit concealment, version preconditions, and reply idempotency (replay, conflict, and the
 * deterministic race branch). Every identifier and text value is synthetic. No date/time/timezone
 * request field exists on conversation commands, so midnight/DST/facility-time-zone cases are not
 * applicable (recorded in the task notes). Cross-tenant concealment here proves only the service
 * decision when the repository returns no row; PostgreSQL FORCE RLS is proven by
 * {@code com.aurevia.it.messaging.ConversationHttpSecurityTest}.</p>
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ConversationControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT_ID = "22222222-2222-2222-2222-222222222222";
    private static final String CONVERSATION_ID = "33333333-3333-3333-3333-333333333333";
    private static final String CONNECTION_ID = "44444444-4444-4444-4444-444444444444";
    private static final String PATIENT_SUBJECT = "patient-a";
    private static final String RECEPTION_SUBJECT = "reception-a";
    private static final String LAB_SUBJECT = "lab-collector-a";
    private static final String ADMIN_SUBJECT = "tenant-admin-a";
    private static final String NOW = "2026-11-22T00:00:00Z";
    private static final Instant CREATED_AT = Instant.parse(NOW);

    @Mock
    private ConversationRepository repository;
    @Mock
    private TransactionTemplate transactions;
    @Mock
    private AuditAppender audit;
    @Mock
    private PatientConnectionVerifier connections;

    private MockMvc mvc;
    private final AtomicReference<String> persistedPatient = new AtomicReference<>();
    private final AtomicReference<String> persistedSubject = new AtomicReference<>();
    private final AtomicReference<String> persistedUnit = new AtomicReference<>();
    private final AtomicReference<String> persistedConnection = new AtomicReference<>();
    private final AtomicReference<String> persistedTopic = new AtomicReference<>();
    private final AtomicReference<String> persistedState = new AtomicReference<>();

    /** Wire the real controller/service/actions over synchronous transactions and explicit role stubs. */
    @BeforeEach
    void setUp() {
        ConversationService service = new ConversationService(repository, new ConversationActions(),
                transactions, audit, connections);
        doAnswer(invocation -> ((TransactionCallback<Object>) invocation.getArgument(0))
                .doInTransaction((TransactionStatus) null)).when(transactions).execute(any());
        lenient().when(repository.hasActiveMembership(anyString())).thenReturn(true);
        lenient().when(repository.activeRoles(PATIENT_SUBJECT)).thenReturn(List.of("patient"));
        lenient().when(repository.activeRoles(RECEPTION_SUBJECT)).thenReturn(List.of("reception"));
        lenient().when(repository.activeRoles(LAB_SUBJECT)).thenReturn(List.of("lab_collector"));
        lenient().when(repository.activeRoles(ADMIN_SUBJECT)).thenReturn(List.of("tenant_admin"));
        lenient().when(repository.patientExists(anyString())).thenReturn(true);
        lenient().when(repository.patientLinkActive(anyString(), anyString())).thenReturn(true);
        doAnswer(invocation -> {
            persistedPatient.set(invocation.getArgument(1));
            persistedSubject.set(invocation.getArgument(2));
            persistedUnit.set(invocation.getArgument(3));
            persistedConnection.set(invocation.getArgument(4));
            persistedTopic.set(invocation.getArgument(5));
            persistedState.set(invocation.getArgument(6));
            return 1;
        }).when(repository).insertConversation(anyString(), anyString(), anyString(), anyString(),
                anyString(), any(), anyString());
        lenient().when(repository.find(anyString())).thenAnswer(invocation -> Optional.of(new Conversation(
                invocation.getArgument(0), 1, persistedPatient.get(), persistedSubject.get(),
                persistedUnit.get(), persistedConnection.get(), persistedTopic.get(),
                persistedState.get() == null ? State.AWAITING_PATIENT : State.from(persistedState.get()),
                null, 0, 0, CREATED_AT)));
        lenient().when(connections.requireActive(anyString(), anyString(), anyString()))
                .thenReturn(new VerifiedConnection(PATIENT_ID, CONNECTION_ID, "clinic"));
        mvc = MockMvcBuilders.standaloneSetup(new ConversationController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .build();
        bindSubject(PATIENT_SUBJECT);
    }

    /** Clear the thread-local tenant context after each request. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static void bindSubject(String subject) {
        TenantContext.set(new TenantContext(ORG, subject, "CONVERSATION_ACCESS", "corr-edge"));
    }

    private static String openRequest(String patientId, String patientSubject, String unitKey,
                                      String connectionId, String topic) {
        return "{\"patientId\":" + json(patientId) + ",\"patientSubject\":" + json(patientSubject)
                + ",\"unitKey\":" + json(unitKey) + ",\"connectionId\":" + json(connectionId)
                + ",\"topic\":" + json(topic) + "}";
    }

    private static String replyRequest(String body) {
        return "{\"body\":" + json(body) + "}";
    }

    private static String assignRequest(String assignee, String reason) {
        return "{\"assigneeSubject\":" + json(assignee) + ",\"reason\":" + json(reason) + "}";
    }

    private static String reasonRequest(String reason) {
        return "{\"reason\":" + json(reason) + "}";
    }

    private static String json(String value) {
        if (value == null) {
            return "null";
        }
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    private ResultActions open(String body) throws Exception {
        return mvc.perform(post("/api/v1/conversations")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body.getBytes(StandardCharsets.UTF_8)));
    }

    private ResultActions reply(String id, String body, String ifMatch, String idempotencyKey) throws Exception {
        return mvc.perform(post("/api/v1/conversations/{id}/reply", id)
                .contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .header("Idempotency-Key", idempotencyKey)
                .content(body.getBytes(StandardCharsets.UTF_8)));
    }

    private ResultActions assign(String id, String body, String ifMatch) throws Exception {
        return mvc.perform(post("/api/v1/conversations/{id}/assign", id)
                .contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .content(body.getBytes(StandardCharsets.UTF_8)));
    }

    private ResultActions resolve(String id, String body, String ifMatch) throws Exception {
        return mvc.perform(post("/api/v1/conversations/{id}/resolve", id)
                .contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .content(body.getBytes(StandardCharsets.UTF_8)));
    }

    private ResultActions close(String id, String body, String ifMatch) throws Exception {
        return mvc.perform(post("/api/v1/conversations/{id}/close", id)
                .contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .content(body.getBytes(StandardCharsets.UTF_8)));
    }

    private static void assertError(ResultActions result, int status, String code) throws Exception {
        result.andExpect(status().is(status)).andExpect(jsonPath("$.code").value(code));
    }

    /** Null, blank and overlong message bodies are rejected before durable access. */
    @Test
    void replyRejectsNullBlankAndOverlongBody() throws Exception {
        assertError(reply(CONVERSATION_ID, replyRequest(null), "\"1\"", "key-1"), 422, "INVALID_BODY");
        assertError(reply(CONVERSATION_ID, replyRequest("   "), "\"1\"", "key-2"), 422, "INVALID_BODY");
        assertError(reply(CONVERSATION_ID, replyRequest("b".repeat(4001)), "\"1\"", "key-3"), 422, "INVALID_BODY");
        verify(repository, never()).loadForUpdate(anyString());
    }

    /** A maximum-length body is accepted on a valid reply path (boundary). */
    @Test
    void replyAcceptsMaximumLengthBody() throws Exception {
        String body = "b".repeat(4000);
        stubPatientReplySuccess(State.AWAITING_STAFF, 2, 1);
        when(repository.insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), eq(body), eq("key-max"))).thenReturn(true);

        reply(CONVERSATION_ID, replyRequest(body), "\"2\"", "key-max")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conversation.state").value("awaiting_staff"));

        verify(repository, times(1)).insertMessageIfAbsent(eq(CONVERSATION_ID), eq(1), eq("patient"),
                eq(PATIENT_SUBJECT), eq("patient"), eq(body), eq("key-max"));
    }

    /** Malformed conversation ids are rejected with the stable field code. */
    @Test
    void malformedConversationIdIsRejected() throws Exception {
        assertError(reply("not-a-uuid", replyRequest("hello"), "\"1\"", "key-1"), 422, "INVALID_ID");
        mvc.perform(get("/api/v1/conversations/{id}", "not-a-uuid"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ID"));
    }

    /** Open rejects null/malformed identifiers and unit keys before any store access. */
    @Test
    void openRejectsMalformedIdentifiers() throws Exception {
        assertError(open(openRequest(null, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t")), 422, "INVALID_PATIENTID");
        assertError(open(openRequest("not-a-uuid", PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t")), 422, "INVALID_PATIENTID");
        assertError(open(openRequest(PATIENT_ID, null, "clinic", CONNECTION_ID, "t")), 422, "INVALID_PATIENTSUBJECT");
        assertError(open(openRequest(PATIENT_ID, "Bad Subject", "clinic", CONNECTION_ID, "t")), 422, "INVALID_PATIENTSUBJECT");
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, null, CONNECTION_ID, "t")), 422, "INVALID_UNITKEY");
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "ward", CONNECTION_ID, "t")), 422, "INVALID_UNITKEY");
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", null, "t")), 422, "INVALID_CONNECTIONID");
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", "bad space", "t")), 422, "INVALID_CONNECTIONID");
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", "c".repeat(129), "t")), 422, "INVALID_CONNECTIONID");
        verify(repository, never()).insertConversation(any(), any(), any(), any(), any(), any(), any());
    }

    /** A topic over 128 characters is rejected; an empty topic is normalized to null and accepted. */
    @Test
    void topicLengthBoundaryAndEmptyNormalization() throws Exception {
        assertError(open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t".repeat(129))),
                422, "INVALID_TOPIC");

        bindSubject(RECEPTION_SUBJECT);
        open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "   "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.topic").isEmpty());
        assertEquals(null, persistedTopic.get());
    }

    /** A maximum-length topic (128 chars) is accepted. */
    @Test
    void openAcceptsMaximumLengthTopic() throws Exception {
        String topic = "t".repeat(128);
        bindSubject(RECEPTION_SUBJECT);
        open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, topic))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.topic").value(topic));
        assertEquals(topic, persistedTopic.get());
    }

    /** Arabic text, a right-to-left mark and emoji pass through unchanged in topic, body and reason. */
    @Test
    void unicodeTextPassesThroughUnchanged() throws Exception {
        String text = "\u0645\u0631\u062D\u0628\u0627 \u200F \uD83D\uDE42";

        // Topic on open (staff caller).
        bindSubject(RECEPTION_SUBJECT);
        open(openRequest(PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, text))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.topic").value(text));
        assertEquals(text, persistedTopic.get());

        // Body on reply (patient caller).
        bindSubject(PATIENT_SUBJECT);
        stubPatientReplySuccess(State.AWAITING_STAFF, 2, 1);
        when(repository.insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), eq(text), eq("key-unicode"))).thenReturn(true);
        reply(CONVERSATION_ID, replyRequest(text), "\"2\"", "key-unicode").andExpect(status().isOk());
        verify(repository).insertMessageIfAbsent(eq(CONVERSATION_ID), eq(1), eq("patient"),
                eq(PATIENT_SUBJECT), eq("patient"), eq(text), eq("key-unicode"));

        // Reason on resolve (staff caller).
        bindSubject(RECEPTION_SUBJECT);
        Conversation openConversation = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(openConversation));
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(new Conversation(CONVERSATION_ID, 3,
                PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t", State.RESOLVED, null, 0, 0, CREATED_AT)));
        resolve(CONVERSATION_ID, reasonRequest(text), "\"2\"").andExpect(status().isOk());
        verify(repository).appendEvent(eq(CONVERSATION_ID), eq(3), eq("resolved"), eq(RECEPTION_SUBJECT),
                eq("awaiting_staff"), eq("resolved"), eq(text));
    }

    /** A patient cannot run staff work-item commands; the work queue is also staff-only. */
    @Test
    void patientIsForbiddenOnStaffWorkItemCommands() throws Exception {
        bindSubject(PATIENT_SUBJECT);
        assertError(assign(CONVERSATION_ID, assignRequest(RECEPTION_SUBJECT, "route"), "\"1\""), 403, "FORBIDDEN");
        assertError(resolve(CONVERSATION_ID, reasonRequest("done"), "\"1\""), 403, "FORBIDDEN");
        assertError(close(CONVERSATION_ID, reasonRequest("done"), "\"1\""), 403, "FORBIDDEN");
        mvc.perform(get("/api/v1/conversations/work-queue"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        verify(repository, never()).loadForUpdate(anyString());
    }

    /** A staff member from another unit cannot read or mutate a foreign-unit thread (concealed as forbidden). */
    @Test
    void wrongUnitStaffIsForbiddenOnThreadAccess() throws Exception {
        Conversation clinicThread = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(clinicThread));
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(clinicThread));

        bindSubject(LAB_SUBJECT);
        mvc.perform(get("/api/v1/conversations/{id}", CONVERSATION_ID))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertError(reply(CONVERSATION_ID, replyRequest("hello"), "\"2\"", "key-wrong-unit"), 403, "FORBIDDEN");
        verify(repository, never()).insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
    }

    /**
     * An identifier that is absent from the caller's visible store is reported as not found.
     *
     * <p>This standalone test proves only the service concealment decision when the repository
     * returns empty; PostgreSQL FORCE RLS for cross-tenant isolation is proven by
     * {@code com.aurevia.it.messaging.ConversationHttpSecurityTest}.</p>
     */
    @Test
    void foreignOrCrossTenantIdentifierLooksNotFound() throws Exception {
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.empty());
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.empty());

        bindSubject(RECEPTION_SUBJECT);
        mvc.perform(get("/api/v1/conversations/{id}", CONVERSATION_ID))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("conversation not found"));

        bindSubject(PATIENT_SUBJECT);
        assertError(reply(CONVERSATION_ID, replyRequest("hello"), "\"1\"", "key-missing"), 404, "NOT_FOUND");
    }

    /** A stale If-Match version is refused with 412 on a mutating command. */
    @Test
    void staleVersionIsRejected() throws Exception {
        Conversation current = new Conversation(CONVERSATION_ID, 3, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        bindSubject(RECEPTION_SUBJECT);

        assertError(resolve(CONVERSATION_ID, reasonRequest("done"), "\"2\""), 412, "STALE_VERSION");
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
    }

    /** Missing or malformed If-Match is rejected before durable mutation. */
    @Test
    void missingOrMalformedIfMatchIsRejected() throws Exception {
        // Missing If-Match -> 428 (header absent)
        mvc.perform(post("/api/v1/conversations/{id}/resolve", CONVERSATION_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reasonRequest("done").getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        // Malformed If-Match -> 422
        assertError(resolve(CONVERSATION_ID, reasonRequest("done"), "not-a-number"), 422, "INVALID_IF_MATCH");
        assertError(resolve(CONVERSATION_ID, reasonRequest("done"), "\"0\""), 422, "INVALID_IF_MATCH");
        verify(repository, never()).loadForUpdate(anyString());
    }

    /** Missing or malformed Idempotency-Key on reply is rejected before durable access. */
    @Test
    void missingOrMalformedIdempotencyKeyOnReplyIsRejected() throws Exception {
        // Missing header.
        mvc.perform(post("/api/v1/conversations/{id}/reply", CONVERSATION_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("If-Match", "\"1\"")
                        .content(replyRequest("hello").getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REQUIRED"));

        // Blank / malformed.
        assertError(reply(CONVERSATION_ID, replyRequest("hello"), "\"1\"", "   "), 428, "IDEMPOTENCY_KEY_REQUIRED");
        assertError(reply(CONVERSATION_ID, replyRequest("hello"), "\"1\"", "bad key!"), 422, "INVALID_IDEMPOTENCY_KEY");
        verify(repository, never()).loadForUpdate(anyString());
    }

    /** The same idempotency key replayed with the same body returns the original view with no second insert. */
    @Test
    void sameIdempotencyKeySameBodyReplaysOriginalView() throws Exception {
        Conversation current = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        Message accepted = new Message("55555555-5555-5555-5555-555555555555", CONVERSATION_ID, 1,
                SenderKind.PATIENT, PATIENT_SUBJECT, "patient", "hello", CREATED_AT);
        when(repository.findMessageByClientId(CONVERSATION_ID, "key-replay")).thenReturn(Optional.of(accepted));
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(new Conversation(CONVERSATION_ID, 3,
                PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT)));
        when(repository.messages(CONVERSATION_ID)).thenReturn(List.of(accepted));
        when(repository.events(CONVERSATION_ID)).thenReturn(List.of());

        reply(CONVERSATION_ID, replyRequest("hello"), "\"1\"", "key-replay")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conversation.version").value(3))
                .andExpect(jsonPath("$.messages[0].body").value("hello"));

        verify(repository, never()).insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }

    /** The same idempotency key reused with a different body is refused as a conflict. */
    @Test
    void sameIdempotencyKeyDifferentBodyConflicts() throws Exception {
        Conversation current = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        Message accepted = new Message("55555555-5555-5555-5555-555555555555", CONVERSATION_ID, 1,
                SenderKind.PATIENT, PATIENT_SUBJECT, "patient", "original", CREATED_AT);
        when(repository.findMessageByClientId(CONVERSATION_ID, "key-conflict")).thenReturn(Optional.of(accepted));

        assertError(reply(CONVERSATION_ID, replyRequest("changed"), "\"2\"", "key-conflict"), 409, "IDEMPOTENCY_CONFLICT");
        verify(repository, never()).insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
    }

    /**
     * A deterministic race: insert reports conflict, then lookup finds the accepted same-body message (replay).
     *
     * <p>No real threads are used; the race is modelled by repository stubs in sequence.</p>
     */
    @Test
    void concurrentSameIdempotencyKeySameBodyReplaysDeterministically() throws Exception {
        Conversation current = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        Message accepted = new Message("55555555-5555-5555-5555-555555555555", CONVERSATION_ID, 1,
                SenderKind.PATIENT, PATIENT_SUBJECT, "patient", "hello", CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        when(repository.findMessageByClientId(CONVERSATION_ID, "key-race"))
                .thenReturn(Optional.empty(), Optional.of(accepted));
        when(repository.insertMessageIfAbsent(eq(CONVERSATION_ID), anyInt(), eq("patient"),
                eq(PATIENT_SUBJECT), eq("patient"), eq("hello"), eq("key-race"))).thenReturn(false);
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(new Conversation(CONVERSATION_ID, 3,
                PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT)));
        when(repository.messages(CONVERSATION_ID)).thenReturn(List.of(accepted));
        when(repository.events(CONVERSATION_ID)).thenReturn(List.of());

        reply(CONVERSATION_ID, replyRequest("hello"), "\"2\"", "key-race")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conversation.state").value("awaiting_staff"));

        verify(repository).insertMessageIfAbsent(eq(CONVERSATION_ID), anyInt(), eq("patient"),
                eq(PATIENT_SUBJECT), eq("patient"), eq("hello"), eq("key-race"));
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }

    /**
     * A deterministic race: insert reports conflict and the raced message has a different body (conflict).
     */
    @Test
    void concurrentSameIdempotencyKeyDifferentBodyConflictsDeterministically() throws Exception {
        Conversation current = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        Message accepted = new Message("55555555-5555-5555-5555-555555555555", CONVERSATION_ID, 1,
                SenderKind.PATIENT, PATIENT_SUBJECT, "patient", "original", CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        when(repository.findMessageByClientId(CONVERSATION_ID, "key-race2"))
                .thenReturn(Optional.empty(), Optional.of(accepted));
        when(repository.insertMessageIfAbsent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), eq("key-race2"))).thenReturn(false);

        assertError(reply(CONVERSATION_ID, replyRequest("changed"), "\"2\"", "key-race2"), 409, "IDEMPOTENCY_CONFLICT");
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).insertNotificationOutbox(any(), anyString());
    }

    /** Null, blank and overlong reasons are rejected before durable access. */
    @Test
    void resolveRejectsNullBlankAndOverlongReason() throws Exception {
        assertError(resolve(CONVERSATION_ID, reasonRequest(null), "\"1\""), 422, "INVALID_REASON");
        assertError(resolve(CONVERSATION_ID, reasonRequest("   "), "\"1\""), 422, "INVALID_REASON");
        assertError(resolve(CONVERSATION_ID, reasonRequest("r".repeat(501)), "\"1\""), 422, "INVALID_REASON");
        assertError(close(CONVERSATION_ID, reasonRequest(""), "\"1\""), 422, "INVALID_REASON");
        verify(repository, never()).loadForUpdate(anyString());
    }

    /** A closed conversation is read-only for mutating commands. */
    @Test
    void closedThreadRejectsMutation() throws Exception {
        Conversation closed = new Conversation(CONVERSATION_ID, 4, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.CLOSED, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(closed));
        bindSubject(RECEPTION_SUBJECT);

        assertError(resolve(CONVERSATION_ID, reasonRequest("done"), "\"4\""), 409, "CLOSED_THREAD");
        verify(repository, never()).updateState(anyString(), anyInt(), anyString());
        verify(repository, never()).appendEvent(anyString(), anyInt(), anyString(), anyString(),
                anyString(), anyString(), anyString());
    }

    /** A maximum-length reason (500 chars) is accepted on a valid resolve path. */
    @Test
    void resolveAcceptsMaximumLengthReason() throws Exception {
        String reason = "r".repeat(500);
        Conversation current = new Conversation(CONVERSATION_ID, 2, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", State.AWAITING_STAFF, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(new Conversation(CONVERSATION_ID, 3,
                PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t", State.RESOLVED, null, 0, 0, CREATED_AT)));
        bindSubject(RECEPTION_SUBJECT);

        resolve(CONVERSATION_ID, reasonRequest(reason), "\"2\"").andExpect(status().isOk());
        verify(repository).appendEvent(eq(CONVERSATION_ID), eq(3), eq("resolved"), eq(RECEPTION_SUBJECT),
                eq("awaiting_staff"), eq("resolved"), eq(reason));
    }

    private void stubPatientReplySuccess(State state, int version, int nextSequence) {
        Conversation current = new Conversation(CONVERSATION_ID, version, PATIENT_ID, PATIENT_SUBJECT,
                "clinic", CONNECTION_ID, "t", state, null, 0, 0, CREATED_AT);
        when(repository.loadForUpdate(CONVERSATION_ID)).thenReturn(Optional.of(current));
        when(repository.findMessageByClientId(eq(CONVERSATION_ID), anyString())).thenReturn(Optional.empty());
        when(repository.nextSequence(CONVERSATION_ID)).thenReturn(nextSequence);
        when(repository.find(CONVERSATION_ID)).thenReturn(Optional.of(new Conversation(CONVERSATION_ID,
                version + 1, PATIENT_ID, PATIENT_SUBJECT, "clinic", CONNECTION_ID, "t",
                State.AWAITING_STAFF, null, 0, 0, CREATED_AT)));
        when(repository.messages(CONVERSATION_ID)).thenReturn(List.of(new Message(
                "55555555-5555-5555-5555-555555555555", CONVERSATION_ID, nextSequence,
                SenderKind.PATIENT, PATIENT_SUBJECT, "patient", "b".repeat(1), CREATED_AT)));
        when(repository.events(CONVERSATION_ID)).thenReturn(List.of());
    }
}
