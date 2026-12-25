package com.aurevia.staffmsg.attachments;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.documents.DocumentContract.Artifact;
import com.aurevia.documents.DocumentContract.DocumentEvent;
import com.aurevia.documents.DocumentStore;
import com.aurevia.documents.storage.ObjectStorePort;
import com.aurevia.staff.StaffRepository;
import com.aurevia.staffmsg.attachments.StaffAttachmentContract.StaffAttachment;
import com.aurevia.staffmsg.instant.InstantConversationStore;
import com.aurevia.staffmsg.instant.InstantMessagingController;
import com.aurevia.staffmsg.instant.InstantMessagingService;
import com.aurevia.staffmsg.mail.JdbcMailStore;
import com.aurevia.staffmsg.mail.MailController;
import com.aurevia.staffmsg.mail.MailContract.Recipient;
import com.aurevia.staffmsg.mail.MailService;
import com.aurevia.staffmsg.mail.RecipientDirectory;
import com.aurevia.staffmsg.model.StaffMessagingContract.ConversationKind;
import com.aurevia.staffmsg.model.StaffMessagingContract.ParticipantRole;
import com.aurevia.staffmsg.model.StaffMessagingContract.ScanState;
import com.aurevia.staffmsg.model.StaffMessagingContract.StaffConversation;
import com.aurevia.staffmsg.model.StaffMessagingContract.StaffMessage;
import com.aurevia.staffmsg.model.StaffMessagingContract.StaffParticipant;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * MSG-03 HTTP acceptance over the durable attachment store (#1953): the real
 * attachment controller and both publication paths (instant send and mail
 * send) persist pending links in PostgreSQL through
 * {@link JdbcStaffAttachmentStore}, where an unsent upload previously failed
 * the message foreign key. A clean upload scans, publishes on send and
 * downloads with its original bytes for the audience only; quarantined and
 * foreign-tenant downloads stay refused. Synthetic data only.
 */
@Tag("integration")
class StaffAttachmentJdbcHttpIntegrationTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String FACILITY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String SENDER = "nurse-a";
    private static final String RECIPIENT = "nurse-b";
    private static final String MAIL_RECIPIENT = "clinician-b";
    private static final String STRANGER = "nurse-c";
    private static final String OUTSIDER = "outsider-b";
    private static final String SCANNER = "scanner-a";
    private static final String CONVERSATION = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String MESSAGE = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String MAIL_THREAD = "12121212-1212-1212-1212-121212121212";
    private static final Instant NOW = Instant.parse("2026-11-20T10:00:00Z");
    private static final byte[] PDF = "%PDF-1.4 synthetic staff attachment".getBytes(StandardCharsets.UTF_8);
    private static final String DATABASE = "aurevia_attachment_http_it";
    private static final String PREFIX = "jdbc:postgresql://127.0.0.1:5432/";
    private static final String MIGRATE = "aurevia_migrate";
    private static final String APP = "aurevia_app";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));

    @TempDir
    private java.nio.file.Path objectDir;

    private final ObjectMapper mapper = new ObjectMapper();
    private SingleConnectionDataSource dataSource;
    private Connection connection;
    private DocumentStore documents;
    private ObjectStorePort objects;
    private JdbcStaffAttachmentStore attachments;
    private MockMvc mvc;

    /** Build a fresh database, seed both tenants, and mount the real controllers. */
    @BeforeEach
    void setUp() throws Exception {
        createRoles();
        try (Connection root = DriverManager.getConnection(PREFIX + "postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DATABASE + " WITH (FORCE)");
            statement.execute("CREATE DATABASE " + DATABASE + " OWNER " + MIGRATE);
        }
        Flyway.configure().dataSource(PREFIX + DATABASE, MIGRATE, "")
                .locations("filesystem:../../db/migrations").load().migrate();
        seed();
        connection = DriverManager.getConnection(PREFIX + DATABASE, APP, "");
        dataSource = new SingleConnectionDataSource(connection, true);

        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        objects = new StaffAttachmentConfiguration()
                .staffAttachmentObjectStore(objectDir.toString());
        documents = documentStore();
        attachments = new JdbcStaffAttachmentStore(new NamedParameterJdbcTemplate(dataSource),
                transactions(), documents, objects);
        StaffAttachmentService attachmentService = new StaffAttachmentService(attachments, clock,
                new StaffAttachmentLimits());
        StaffRepository staff = mock(StaffRepository.class);
        for (String subject : List.of(SENDER, RECIPIENT, STRANGER, OUTSIDER)) {
            when(staff.activeRoles(subject)).thenReturn(List.of("nurse"));
        }
        when(staff.activeRoles(MAIL_RECIPIENT)).thenReturn(List.of("clinician"));
        when(staff.activeRoles(SCANNER)).thenReturn(List.of("security_scanner"));
        TransactionTemplate passthrough = mock(TransactionTemplate.class);
        when(passthrough.execute(any())).thenAnswer(call ->
                ((TransactionCallback<?>) call.getArgument(0)).doInTransaction(null));
        StaffAttachmentPublicationService publication =
                new StaffAttachmentPublicationService(attachmentService, staff, passthrough);

        InstantConversationStore instantStore = mock(InstantConversationStore.class);
        when(instantStore.activeStaff(any(String.class), any(String.class))).thenReturn(true);
        when(instantStore.facilityWithinScope(any(String.class), any(String.class), any(String.class)))
                .thenReturn(true);
        when(instantStore.conversation(ORG, CONVERSATION)).thenReturn(Optional.of(
                new StaffConversation(ORG, FACILITY, CONVERSATION, ConversationKind.DIRECT, "topic",
                        SENDER, NOW)));
        when(instantStore.participants(ORG, CONVERSATION)).thenReturn(List.of(
                participant(SENDER, ParticipantRole.OWNER, null),
                participant(RECIPIENT, ParticipantRole.MEMBER, null)));
        when(instantStore.messageByClientId(any(String.class), any(String.class), any(String.class)))
                .thenReturn(Optional.empty());
        when(instantStore.sendMessage(any(String.class), any(String.class), any(String.class),
                any(String.class), any(String.class), any()))
                .thenReturn(new StaffMessage(ORG, MESSAGE, CONVERSATION, 1L, SENDER, "owner",
                        "handover", NOW, null));
        InstantMessagingService instantService = new InstantMessagingService(instantStore, clock, publication);

        RecipientDirectory directory = (organizationId, facilityId, role) ->
                "nurse".equals(role) ? List.of(MAIL_RECIPIENT) : List.of();
        MailService mailService = new MailService(clock, directory,
                new JdbcMailStore(new NamedParameterJdbcTemplate(dataSource), transactions()), publication);

        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(
                        new StaffAttachmentController(attachmentService, staff, passthrough),
                        new InstantMessagingController(instantService),
                        new MailController(mailService))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    /** Release the guarded connection and drop the synthetic database. */
    @AfterEach
    void tearDown() throws Exception {
        TenantContext.clear();
        if (dataSource != null) {
            dataSource.destroy();
        }
        try (Connection root = DriverManager.getConnection(PREFIX + "postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DATABASE + " WITH (FORCE)");
        }
    }

    /** Instant mode: pending upload persists, then publishes and downloads by clean scan only. */
    @Test
    void instantUploadPersistsPublishesAndDownloadsOverPostgres() throws Exception {
        useTenant(ORG, SENDER);
        String id = upload(CONVERSATION);
        StaffAttachment pending = attachments.attachment(ORG, id).orElseThrow();
        assertFalse(pending.sent());
        assertEquals(null, pending.messageId());
        assertEquals(CONVERSATION, pending.draftId());

        useTenant(ORG, SCANNER);
        mvc.perform(withHeaders(post("/api/v1/staff/attachments/{id}/scan", id), SCANNER, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"synthetic detail\"}"))
                .andExpect(status().isOk());

        useTenant(ORG, RECIPIENT);
        assertFalse(download(id, RECIPIENT, ORG).getResponse().getContentAsString().length() > 0
                && download(id, RECIPIENT, ORG).getResponse().getStatus() == 200,
                "an unsent attachment must not download");

        useTenant(ORG, SENDER);
        mvc.perform(withHeaders(post("/api/v1/staff/instant/{conversationId}/messages", CONVERSATION),
                        SENDER, ORG)
                        .header("Idempotency-Key", "jdbc-instant-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(
                                new com.aurevia.staffmsg.instant.InstantMessagingContract.SendRequest(
                                        FACILITY, CONVERSATION, "handover"))))
                .andExpect(status().isOk());

        useTenant(ORG, RECIPIENT);
        StaffAttachment sent = attachments.attachment(ORG, id).orElseThrow();
        assertTrue(sent.sent());
        assertEquals(MESSAGE, sent.messageId());
        MvcResult allowed = download(id, RECIPIENT, ORG);
        assertEquals(200, allowed.getResponse().getStatus());
        assertArrayEquals(PDF, allowed.getResponse().getContentAsByteArray());

        useTenant(ORG, STRANGER);
        assertFalse(download(id, STRANGER, ORG).getResponse().getStatus() == 200,
                "a non-participant must not download");

        useTenant(OTHER_ORG, OUTSIDER);
        assertFalse(download(id, OUTSIDER, OTHER_ORG).getResponse().getStatus() == 200,
                "a foreign tenant must not download");

        // Durability: a fresh store instance reads the committed PostgreSQL link row
        // (sent/messageId/draftId/scanState) and the DB-backed recipient grant.
        useTenant(ORG, RECIPIENT);
        JdbcStaffAttachmentStore fresh = new JdbcStaffAttachmentStore(
                new NamedParameterJdbcTemplate(dataSource), transactions(), documents, objects);
        StaffAttachment durable = fresh.attachment(ORG, id).orElseThrow();
        assertTrue(durable.sent());
        assertEquals(MESSAGE, durable.messageId());
        assertEquals(CONVERSATION, durable.draftId());
        assertEquals(ScanState.CLEAN, durable.scanState());
        assertTrue(fresh.isRecipient(ORG, MESSAGE, RECIPIENT));
        assertFalse(fresh.isRecipient(ORG, MESSAGE, STRANGER));

        // Fresh-store tenant isolation: the other org cannot read the committed row.
        useTenant(OTHER_ORG, OUTSIDER);
        JdbcStaffAttachmentStore otherTenantFresh = new JdbcStaffAttachmentStore(
                new NamedParameterJdbcTemplate(dataSource), transactions(), documents, objects);
        assertTrue(otherTenantFresh.attachment(OTHER_ORG, id).isEmpty(),
                "foreign tenant must not read the attachment row");
    }

    /** Mail mode: pending upload against a mail draft persists and publishes on send. */
    @Test
    void mailUploadPersistsPublishesAndDownloadsOverPostgres() throws Exception {
        useTenant(ORG, SENDER);
        String draft = mvc.perform(withHeaders(post("/api/v1/staff/mail/drafts"), SENDER, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new MailController.ComposeRequest(FACILITY,
                                "Handover", "body", List.of(Recipient.role("nurse")), List.of(), List.of(),
                                List.of()))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String draftId = mapper.readTree(draft).get("id").asText();

        String id = upload(draftId);
        StaffAttachment pending = attachments.attachment(ORG, id).orElseThrow();
        assertFalse(pending.sent());
        assertEquals(draftId, pending.draftId());

        useTenant(ORG, SCANNER);
        mvc.perform(withHeaders(post("/api/v1/staff/attachments/{id}/scan", id), SCANNER, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"synthetic detail\"}"))
                .andExpect(status().isOk());

        useTenant(ORG, SENDER);
        String replaced = "{\"confirmedRecipients\":[\"" + MAIL_RECIPIENT + "\"]}";
        String body = mvc.perform(withHeaders(post("/api/v1/staff/mail/drafts/{id}/send", draftId),
                        SENDER, ORG)
                        .header("Idempotency-Key", "jdbc-mail-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(replaced))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String messageId = mapper.readTree(body).get("message").get("id").asText();
        assertTrue(attachments.attachment(ORG, id).orElseThrow().sent());
        assertEquals(messageId, attachments.attachment(ORG, id).orElseThrow().messageId());

        useTenant(ORG, MAIL_RECIPIENT);
        MvcResult allowed = download(id, MAIL_RECIPIENT, ORG);
        assertEquals(200, allowed.getResponse().getStatus());
        assertArrayEquals(PDF, allowed.getResponse().getContentAsByteArray());

        useTenant(ORG, STRANGER);
        assertFalse(download(id, STRANGER, ORG).getResponse().getStatus() == 200,
                "an unlisted subject must not download");
    }

    /** A quarantined upload never publishes: the instant send refuses its file. */
    @Test
    void quarantinedUploadNeverPublishesOverPostgres() throws Exception {
        useTenant(ORG, SENDER);
        String id = upload(CONVERSATION);

        useTenant(ORG, SCANNER);
        mvc.perform(withHeaders(post("/api/v1/staff/attachments/{id}/scan", id), SCANNER, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"failed\",\"detail\":\"synthetic match\"}"))
                .andExpect(status().isOk());

        useTenant(ORG, SENDER);
        int sendStatus = mvc.perform(withHeaders(
                        post("/api/v1/staff/instant/{conversationId}/messages", CONVERSATION), SENDER, ORG)
                        .header("Idempotency-Key", "jdbc-instant-quarantine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(
                                new com.aurevia.staffmsg.instant.InstantMessagingContract.SendRequest(
                                        FACILITY, CONVERSATION, "handover"))))
                .andReturn().getResponse().getStatus();
        assertFalse(sendStatus == 200, "sending must refuse a quarantined attachment");
        assertTrue(attachments.attachmentsForMessage(ORG, MESSAGE).isEmpty());
        assertEquals(1, attachments.countForDraft(ORG, CONVERSATION));

        // Quarantined/unsent file stays denied on direct HTTP download.
        useTenant(ORG, RECIPIENT);
        MvcResult deniedDownload = download(id, RECIPIENT, ORG);
        assertFalse(deniedDownload.getResponse().getStatus() == 200,
                "quarantined unsent attachment must not download");
        assertEquals("NOT_SENT", mapper.readTree(deniedDownload.getResponse().getContentAsString()).get("code").asText());
    }

    /** A tampered stored object is refused over HTTP after a successful send. */
    @Test
    void tamperedObjectIsRefusedOverHttp() throws Exception {
        useTenant(ORG, SENDER);
        String id = upload(CONVERSATION);

        useTenant(ORG, SCANNER);
        mvc.perform(withHeaders(post("/api/v1/staff/attachments/{id}/scan", id), SCANNER, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verdict\":\"clean\",\"detail\":\"synthetic detail\"}"))
                .andExpect(status().isOk());

        useTenant(ORG, SENDER);
        mvc.perform(withHeaders(post("/api/v1/staff/instant/{conversationId}/messages", CONVERSATION),
                        SENDER, ORG)
                        .header("Idempotency-Key", "jdbc-instant-tamper")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(
                                new com.aurevia.staffmsg.instant.InstantMessagingContract.SendRequest(
                                        FACILITY, CONVERSATION, "handover"))))
                .andExpect(status().isOk());

        useTenant(ORG, RECIPIENT);
        MvcResult allowed = download(id, RECIPIENT, ORG);
        assertEquals(200, allowed.getResponse().getStatus());

        java.nio.file.Path stored;
        try (java.util.stream.Stream<java.nio.file.Path> paths = java.nio.file.Files.walk(objectDir)) {
            stored = paths.filter(path -> path.getFileName().toString().equals("object.bin"))
                    .findFirst().orElseThrow();
        }
        java.nio.file.Files.write(stored, "tampered".getBytes(StandardCharsets.UTF_8));

        MvcResult tampered = download(id, RECIPIENT, ORG);
        assertEquals(409, tampered.getResponse().getStatus());
        assertEquals("OBJECT_MISSING", mapper.readTree(tampered.getResponse().getContentAsString()).get("code").asText());
    }

    private String upload(String draftId) throws Exception {
        useTenant(ORG, SENDER);
        String body = mvc.perform(multipart("/api/v1/staff/attachments/upload")
                        .file(new MockMultipartFile("file", "handover.pdf", "application/pdf", PDF))
                        .param("draftId", draftId)
                        .header("X-Synthetic-Subject", SENDER).header("X-Active-Organization", ORG))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("id").asText();
    }

    private MvcResult download(String id, String subject, String organization) throws Exception {
        useTenant(organization, subject);
        return mvc.perform(get("/api/v1/staff/attachments/{id}/download", id)
                        .header("X-Synthetic-Subject", subject)
                        .header("X-Active-Organization", organization))
                .andReturn();
    }

    private TransactionTemplate transactions() {
        return new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    }

    /** Point the shared connection's RLS GUCs at one tenant and actor. */
    private void useTenant(String organization, String actor) throws Exception {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + organization + "'");
            statement.execute("SET app.actor = '" + actor + "'");
        }
    }

    /** In-memory document metadata answers behind the JDBC store's compose step. */
    private DocumentStore documentStore() {
        DocumentStore documents = mock(DocumentStore.class);
        Map<String, Artifact> artifacts = new ConcurrentHashMap<>();
        List<DocumentEvent> events = new CopyOnWriteArrayList<>();
        when(documents.artifact(any(String.class), any(String.class))).thenAnswer(invocation -> {
            String key = invocation.getArgument(0) + "|" + invocation.getArgument(1);
            return Optional.ofNullable(artifacts.get(key));
        });
        org.mockito.Mockito.doAnswer(invocation -> {
            Artifact artifact = invocation.getArgument(0);
            artifacts.put(artifact.organizationId() + "|" + artifact.id(), artifact);
            return null;
        }).when(documents).putArtifact(any(Artifact.class));
        when(documents.replaceArtifactIfVersion(any(String.class), any(String.class),
                org.mockito.ArgumentMatchers.eq(1), any(Artifact.class))).thenAnswer(invocation -> {
            Artifact artifact = invocation.getArgument(3);
            artifacts.put(artifact.organizationId() + "|" + artifact.id(), artifact);
            return true;
        });
        org.mockito.Mockito.doAnswer(invocation -> {
            events.add(invocation.getArgument(0));
            return null;
        }).when(documents).appendEvent(any(DocumentEvent.class));
        when(documents.events(any(String.class))).thenReturn(events);
        return documents;
    }

    private static StaffParticipant participant(String subject, ParticipantRole role, Instant leftAt) {
        return new StaffParticipant(ORG, CONVERSATION, subject, role, NOW, leftAt, false);
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder withHeaders(
            org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request,
            String subject, String organization) {
        return request.header("X-Synthetic-Subject", subject).header("X-Active-Organization", organization);
    }

    private static void createRoles() throws Exception {
        try (Connection root = DriverManager.getConnection(PREFIX + "postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DO $$ BEGIN "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_migrate') THEN "
                    + "CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_app') THEN "
                    + "CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;");
        }
    }

    private static void seed() throws Exception {
        try (Connection connection = DriverManager.getConnection(PREFIX + DATABASE, MIGRATE, "");
             Statement statement = connection.createStatement()) {
            for (String[] tenant : new String[][] {{ORG, "fa", "Facility A"},
                    {OTHER_ORG, "fb", "Facility B"}}) {
                String facility = tenant[0].equals(ORG) ? FACILITY : "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
                statement.execute("SET app.current_org = '" + tenant[0] + "'");
                statement.execute("SET app.actor = '" + SENDER + "'");
                statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                        + "VALUES ('" + tenant[0] + "', '" + tenant[2] + "')");
                statement.execute("INSERT INTO public.facility (organization_id, id, code, name) "
                        + "VALUES ('" + tenant[0] + "', '" + facility + "', '" + tenant[1]
                        + "', '" + tenant[2] + "')");
                statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                        + "VALUES ('" + tenant[0] + "', '" + SENDER + "', '" + SENDER + "')");
            }
            statement.execute("SET app.current_org = '" + ORG + "'");
            statement.execute("SET app.actor = '" + SENDER + "'");
            statement.execute("INSERT INTO public.staff_conversation "
                    + "(organization_id, id, facility_id, kind, topic) VALUES ('" + ORG + "', '"
                    + CONVERSATION + "', '" + FACILITY + "', 'direct', 'chat')");
            statement.execute("INSERT INTO public.staff_conversation "
                    + "(organization_id, id, facility_id, kind, topic) VALUES ('" + ORG + "', '"
                    + MAIL_THREAD + "', '" + FACILITY + "', 'mail_thread', 'handover')");
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + ORG + "', '" + RECIPIENT + "', '" + RECIPIENT + "'), "
                    + "('" + ORG + "', '" + MAIL_RECIPIENT + "', '" + MAIL_RECIPIENT + "')");
            statement.execute("INSERT INTO public.staff_message "
                    + "(organization_id, id, conversation_id, client_message_id, sender_role, body) VALUES "
                    + "('" + ORG + "', '" + MESSAGE + "', '" + CONVERSATION
                    + "', 'instant-1', 'staff', 'body')");
            statement.execute("INSERT INTO public.staff_participant "
                    + "(organization_id, conversation_id, staff_subject, role, left_at) VALUES "
                    + "('" + ORG + "', '" + CONVERSATION + "', '" + SENDER + "', 'owner', NULL), "
                    + "('" + ORG + "', '" + CONVERSATION + "', '" + RECIPIENT + "', 'member', NULL)");
        }
    }
}
