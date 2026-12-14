package com.aurevia.staffmsg.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Instant;
import java.util.Optional;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.documents.DocumentContract.Artifact;
import com.aurevia.documents.DocumentContract.ArtifactState;
import com.aurevia.documents.DocumentContract.MediaType;
import com.aurevia.documents.DocumentContract.ScanVerdict;
import com.aurevia.documents.DocumentStore;
import com.aurevia.documents.storage.ObjectStorePort;
import com.aurevia.staffmsg.attachments.StaffAttachmentContract.StaffAttachment;
import com.aurevia.staffmsg.model.StaffMessagingContract.ScanState;

/**
 * MSG-03 durable draft binding for staff attachments (#1953).
 *
 * <p>An unsent attachment is bound to a draft (an instant conversation id or
 * a mail-draft id), never to a published message, so V108 stores that binding
 * in {@code draft_id} and leaves {@code message_id} null until the atomic
 * bind publishes it. These tests run the JDBC store against real PostgreSQL
 * with forced RLS, where the pre-V108 schema rejected every pending upload
 * through the message foreign key. Synthetic data only.</p>
 */
@Tag("integration")
class StaffAttachmentDraftLinkIntegrationTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String FACILITY_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String FACILITY_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String MAIL_THREAD = "33333333-3333-3333-3333-333333333333";
    private static final String MAIL_A = "44444444-4444-4444-4444-444444444444";
    private static final String MAIL_B = "55555555-5555-5555-5555-555555555555";
    private static final String INSTANT_CONVERSATION = "66666666-6666-6666-6666-666666666666";
    private static final String INSTANT_MESSAGE = "77777777-7777-7777-7777-777777777777";
    private static final String MAIL_DRAFT = "88888888-8888-8888-8888-888888888888";
    private static final String DATABASE = "aurevia_attachment_draft_it";
    private static final String PREFIX = "jdbc:postgresql://127.0.0.1:5432/";
    private static final String MIGRATE = "aurevia_migrate";
    private static final String APP = "aurevia_app";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final Instant AT = Instant.parse("2026-11-20T10:00:00Z");

    private SingleConnectionDataSource dataSource;
    private Connection connection;
    private DocumentStore documents;

    /** Rebuild a fresh synthetic database with the approved migrations. */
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
        documents = mock(DocumentStore.class);
        connection = DriverManager.getConnection(PREFIX + DATABASE, APP, "");
        dataSource = new SingleConnectionDataSource(connection, true);
    }

    /** Release the guarded connection and drop the synthetic database. */
    @AfterEach
    void tearDown() throws Exception {
        if (dataSource != null) {
            dataSource.destroy();
        }
        try (Connection root = DriverManager.getConnection(PREFIX + "postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DATABASE + " WITH (FORCE)");
        }
    }

    /** Unsent uploads persist against both draft bindings on real PostgreSQL. */
    @Test
    void pendingUploadPersistsForDraftIdsNotInStaffMessage() throws Exception {
        as(ORG_A);
        JdbcStaffAttachmentStore store = store();
        stubArtifact(ArtifactState.QUARANTINED);
        StaffAttachment instant = pending("11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222", INSTANT_CONVERSATION);
        StaffAttachment mail = pending("33333333-3333-3333-3333-333333333333",
                "44444444-4444-4444-4444-444444444444", MAIL_DRAFT);
        store.putAttachment(instant);
        store.putAttachment(mail);

        assertEquals(1, store.attachmentsForDraft(ORG_A, INSTANT_CONVERSATION).size());
        assertEquals(1, store.attachmentsForDraft(ORG_A, MAIL_DRAFT).size());
        assertEquals(1, store.countForDraft(ORG_A, INSTANT_CONVERSATION));
        StaffAttachment read = store.attachment(ORG_A, instant.id()).orElseThrow();
        assertFalse(read.sent());
        assertEquals(null, read.messageId());
        assertEquals(INSTANT_CONVERSATION, read.draftId());

        // A fresh store over the same database reads the links back: the
        // pending binding is durable, not an in-memory coincidence.
        JdbcStaffAttachmentStore fresh = store();
        assertTrue(fresh.attachment(ORG_A, mail.id()).isPresent());
        assertEquals(MAIL_DRAFT, fresh.attachment(ORG_A, mail.id()).orElseThrow().draftId());
    }

    /** Publishing binds atomically; a same-message replay reports false. */
    @Test
    void bindMovesPendingToSentAndReplayReturnsFalse() throws Exception {
        as(ORG_A);
        JdbcStaffAttachmentStore store = store();
        stubArtifact(ArtifactState.QUARANTINED);
        StaffAttachment instant = pending("11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222", INSTANT_CONVERSATION);
        store.putAttachment(instant);

        StaffAttachment binding = sent(instant, INSTANT_MESSAGE);
        assertTrue(store.bindToMessage(binding));
        assertFalse(store.bindToMessage(binding), "a same-message retry is a replay, not a rebind");

        stubArtifact(ArtifactState.COMPLETED);
        assertEquals(1, store.attachmentsForMessage(ORG_A, INSTANT_MESSAGE).size());
        assertEquals(INSTANT_MESSAGE,
                store.attachmentsForMessage(ORG_A, INSTANT_MESSAGE).get(0).messageId());
        assertEquals(0, store.countForDraft(ORG_A, INSTANT_CONVERSATION),
                "a published file no longer counts against the draft limit");
    }

    /** A bind from the wrong draft, or to a second message, leaves state intact. */
    @Test
    void bindToOtherMessageIsConflictAndLeavesRowPending() throws Exception {
        as(ORG_A);
        JdbcStaffAttachmentStore store = store();
        stubArtifact(ArtifactState.QUARANTINED);
        StaffAttachment mail = pending("33333333-3333-3333-3333-333333333333",
                "44444444-4444-4444-4444-444444444444", MAIL_DRAFT);
        store.putAttachment(mail);

        StaffAttachment wrongDraft = sent(
                new StaffAttachment(mail.organizationId(), mail.id(), mail.uploaderSubject(),
                        INSTANT_CONVERSATION, mail.documentId(), mail.fileName(), mail.contentType(),
                        mail.sizeBytes(), mail.checksum(), mail.objectKey(), mail.objectVersion(),
                        ScanState.CLEAN, MAIL_A, true, mail.createdAt()),
                MAIL_A);
        ApiException wrongDraftFailure = assertThrows(ApiException.class,
                () -> store.bindToMessage(wrongDraft));
        assertEquals(409, wrongDraftFailure.status());
        assertEquals("ALREADY_SENT", wrongDraftFailure.code());
        assertEquals(1, store.countForDraft(ORG_A, MAIL_DRAFT),
                "a refused bind must leave the row pending on its own draft");
        assertTrue(store.attachmentsForMessage(ORG_A, MAIL_A).isEmpty());

        assertTrue(store.bindToMessage(sent(mail, MAIL_A)));
        ApiException secondBinding = assertThrows(ApiException.class,
                () -> store.bindToMessage(sent(mail, MAIL_B)));
        assertEquals(409, secondBinding.status());
        assertEquals("ALREADY_SENT", secondBinding.code());
        stubArtifact(ArtifactState.COMPLETED);
        assertEquals(1, store.attachmentsForMessage(ORG_A, MAIL_A).size());
        assertTrue(store.attachmentsForMessage(ORG_A, MAIL_B).isEmpty());
    }

    /** Forced RLS hides another tenant's pending links entirely. */
    @Test
    void crossTenantDraftLookupIsEmpty() throws Exception {
        as(ORG_A);
        JdbcStaffAttachmentStore store = store();
        stubArtifact(ArtifactState.QUARANTINED);
        StaffAttachment instant = pending("11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222", INSTANT_CONVERSATION);
        store.putAttachment(instant);

        as(ORG_B);
        assertTrue(store.attachmentsForDraft(ORG_B, INSTANT_CONVERSATION).isEmpty());
        assertTrue(store.attachment(ORG_B, instant.id()).isEmpty());
        assertEquals(0, store.countForDraft(ORG_B, INSTANT_CONVERSATION));
    }

    private JdbcStaffAttachmentStore store() {
        return new JdbcStaffAttachmentStore(new NamedParameterJdbcTemplate(dataSource), transactions(),
                documents, mock(ObjectStorePort.class));
    }

    private TransactionTemplate transactions() {
        return new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    }

    private void stubArtifact(ArtifactState state) {
        Mockito.reset(documents);
        when(documents.artifact(anyString(), anyString())).thenAnswer(invocation -> {
            String documentId = invocation.getArgument(1);
            return Optional.of(new Artifact(ORG_A, documentId, 1, "nurse-a", INSTANT_CONVERSATION,
                    null, "note.pdf", MediaType.PDF, 12L, "checksum", "object-key", 1,
                    ScanVerdict.PENDING, state, AT));
        });
    }

    private static StaffAttachment pending(String id, String documentId, String draftId) {
        return new StaffAttachment(ORG_A, id, "nurse-a", draftId, documentId, "note.pdf",
                "application/pdf", 12L, "checksum", "quarantine/org/doc/v1", 1,
                ScanState.PENDING, null, false, AT);
    }

    private static StaffAttachment sent(StaffAttachment pending, String messageId) {
        return new StaffAttachment(pending.organizationId(), pending.id(), pending.uploaderSubject(),
                pending.draftId(), pending.documentId(), pending.fileName(), pending.contentType(),
                pending.sizeBytes(), pending.checksum(), pending.objectKey(), pending.objectVersion(),
                ScanState.CLEAN, messageId, true, pending.createdAt());
    }

    private void as(String organization) throws Exception {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + organization + "'");
            statement.execute("SET app.actor = 'nurse-a'");
        }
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
            for (String[] tenant : new String[][] {{ORG_A, FACILITY_A, "fa", "Facility A"},
                    {ORG_B, FACILITY_B, "fb", "Facility B"}}) {
                statement.execute("SET app.current_org = '" + tenant[0] + "'");
                statement.execute("SET app.actor = 'nurse-a'");
                statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                        + "VALUES ('" + tenant[0] + "', '" + tenant[3] + "')");
                statement.execute("INSERT INTO public.facility (organization_id, id, code, name) "
                        + "VALUES ('" + tenant[0] + "', '" + tenant[1] + "', '" + tenant[2]
                        + "', '" + tenant[3] + "')");
            }
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("SET app.actor = 'nurse-a'");
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + ORG_A + "', 'nurse-a', 'nurse-a')");
            statement.execute("SET app.current_org = '" + ORG_B + "'");
            statement.execute("SET app.actor = 'nurse-a'");
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + ORG_B + "', 'nurse-a', 'nurse-a')");
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("SET app.actor = 'nurse-a'");
            statement.execute("INSERT INTO public.staff_conversation "
                    + "(organization_id, id, facility_id, kind, topic) VALUES ('" + ORG_A + "', '"
                    + MAIL_THREAD + "', '" + FACILITY_A + "', 'mail_thread', 'handover')");
            statement.execute("INSERT INTO public.staff_conversation "
                    + "(organization_id, id, facility_id, kind, topic) VALUES ('" + ORG_A + "', '"
                    + INSTANT_CONVERSATION + "', '" + FACILITY_A + "', 'direct', 'chat')");
            statement.execute("INSERT INTO public.staff_message "
                    + "(organization_id, id, conversation_id, client_message_id, sender_role, body) VALUES "
                    + "('" + ORG_A + "', '" + MAIL_A + "', '" + MAIL_THREAD + "', 'mail-a', 'staff', 'body'), "
                    + "('" + ORG_A + "', '" + MAIL_B + "', '" + MAIL_THREAD + "', 'mail-b', 'staff', 'body'), "
                    + "('" + ORG_A + "', '" + INSTANT_MESSAGE + "', '" + INSTANT_CONVERSATION
                    + "', 'instant-1', 'staff', 'body')");
        }
    }
}
