package com.aurevia.it.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * HTTP acceptance for revocation-enforced mediated attachment download (MSG-07, ARC-02).
 *
 * <p>Every request traverses the real Spring controller, the injected
 * {@code AttachmentService} and the PostgreSQL-backed stores with forced RLS.
 * The revocation guard is bound to the connection stored on the attachment and
 * must fail closed: a revoked connection yields HTTP 403 with no object handle
 * and no {@code DOWNLOADED} fact. Active-connection success and cross-tenant
 * concealment are proven through the same entry point. All identifiers and
 * payloads are synthetic.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_attachment_download_http_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class AttachmentDownloadHttpIntegrationTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PEER = "22222222-2222-2222-2222-222222222222";
    private static final String UNIT = "33333333-3333-3333-3333-333333333333";
    private static final String PATIENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CONNECTION_ACTIVE = "44444444-4444-4444-4444-444444444444";
    private static final String CONNECTION_REVOKED = "55555555-5555-5555-5555-555555555555";
    private static final String ATTACHMENT_ACTIVE = "66666666-6666-6666-6666-666666666666";
    private static final String ATTACHMENT_REVOKED = "77777777-7777-7777-7777-777777777777";
    private static final String ATTACHMENT_PEER = "88888888-8888-8888-8888-888888888888";
    private static final String SUBJECT_PATIENT = "patient-download-afh";
    private static final String SUBJECT_PEER = "patient-peer-download-afh";
    private static final String SEEDER = "seeder-download-afh";
    private static final String CHECKSUM = "b".repeat(64);
    private static final String BASE = "/api/v1/patient/files";
    private static final String URL =
            "jdbc:postgresql://127.0.0.1:5432/aurevia_attachment_download_http_it";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private RestClient rest;

    /** Recreate the ephemeral database and seed two isolated tenants. */
    @BeforeAll
    static void prepare() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DO $$ BEGIN "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_migrate') THEN "
                    + "CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_app') THEN "
                    + "CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;");
            statement.execute("DROP DATABASE IF EXISTS aurevia_attachment_download_http_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_attachment_download_http_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            bind(statement, ORG);
            statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES ('"
                    + ORG + "', 'Synthetic download 1111')");
            statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES ('"
                    + PEER + "', 'Synthetic download 2222')");
            seedIdentity(statement, ORG, SEEDER);
            seedIdentity(statement, ORG, SUBJECT_PATIENT);
            seedMember(statement, ORG, SUBJECT_PATIENT, "patient");

            // Governance connection refs (V62) - revocation source of truth for the guard.
            statement.execute("INSERT INTO public.messaging_connection "
                    + "(organization_id, id, unit_id, patient_id, revoked_at) VALUES ('"
                    + ORG + "', '" + CONNECTION_ACTIVE + "', '" + UNIT + "', '" + PATIENT_ID + "', NULL)");
            statement.execute("INSERT INTO public.messaging_connection "
                    + "(organization_id, id, unit_id, patient_id, revoked_at) VALUES ('"
                    + ORG + "', '" + CONNECTION_REVOKED + "', '" + UNIT + "', '" + PATIENT_ID + "', now())");

            // Attachment connection grants (V82) bound to the same connection ids.
            statement.execute("INSERT INTO public.attachment_connection_grant "
                    + "(organization_id, connection_id, unit_id, patient_id, active) VALUES ('"
                    + ORG + "', '" + CONNECTION_ACTIVE + "', '" + UNIT + "', '" + PATIENT_ID + "', true)");
            statement.execute("INSERT INTO public.attachment_connection_grant "
                    + "(organization_id, connection_id, unit_id, patient_id, active) VALUES ('"
                    + ORG + "', '" + CONNECTION_REVOKED + "', '" + UNIT + "', '" + PATIENT_ID + "', true)");

            seedPublishedAttachment(statement, ORG, ATTACHMENT_ACTIVE, CONNECTION_ACTIVE, PATIENT_ID);
            seedPublishedAttachment(statement, ORG, ATTACHMENT_REVOKED, CONNECTION_REVOKED, PATIENT_ID);

            bind(statement, PEER);
            seedIdentity(statement, PEER, SEEDER);
            seedIdentity(statement, PEER, SUBJECT_PEER);
            seedMember(statement, PEER, SUBJECT_PEER, "patient");
            statement.execute("INSERT INTO public.messaging_connection "
                    + "(organization_id, id, unit_id, patient_id, revoked_at) VALUES ('"
                    + PEER + "', '" + CONNECTION_ACTIVE + "', '" + UNIT + "', '" + PATIENT_ID + "', NULL)");
            statement.execute("INSERT INTO public.attachment_connection_grant "
                    + "(organization_id, connection_id, unit_id, patient_id, active) VALUES ('"
                    + PEER + "', '" + CONNECTION_ACTIVE + "', '" + UNIT + "', '" + PATIENT_ID + "', true)");
            seedPublishedAttachment(statement, PEER, ATTACHMENT_PEER, CONNECTION_ACTIVE, PATIENT_ID);
        }
    }

    /** Drop the ephemeral database so the suite can be replayed on a clean schema. */
    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_attachment_download_http_it WITH (FORCE)");
        }
    }

    /** Bind a RestClient to the random application port before each scenario. */
    @BeforeEach
    void initRestClient(@org.springframework.boot.test.web.server.LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

    private static void bind(Statement statement, String org) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + SEEDER + "'");
    }

    private static void seedIdentity(Statement statement, String org, String subject) throws Exception {
        bind(statement, org);
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "')");
    }

    private static void seedMember(Statement statement, String org, String subject, String role)
            throws Exception {
        bind(statement, org);
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity "
                + "WHERE subject = '" + subject + "' AND organization_id = CAST('" + org + "' AS uuid)");
        statement.execute("INSERT INTO public.role_assignment "
                + "(organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE u.subject = '" + subject + "' AND u.organization_id = CAST('" + org + "' AS uuid)");
    }

    private static void seedPublishedAttachment(Statement statement, String org, String id,
                                                String connectionId, String patientId) throws Exception {
        bind(statement, org);
        statement.execute("INSERT INTO public.attachment "
                + "(organization_id, id, version, uploader_subject, connection_id, unit_id, patient_id, "
                + "file_name, file_type, size_bytes, checksum, object_key, object_version, verdict, "
                + "state, message_id, recipient_unit_id, created_at) "
                + "VALUES ('" + org + "', '" + id + "', 3, '" + SEEDER + "', '" + connectionId
                + "', '" + UNIT + "', '" + patientId
                + "', 'consent.pdf', 'application/pdf', 128, '" + CHECKSUM + "', 'object-" + id
                + "', 1, 'clean', 'published', 'message-1', '" + UNIT + "', now())");
    }

    private Connection scoped(String org) throws Exception {
        Connection connection = DriverManager.getConnection(URL, "aurevia_app", "");
        connection.setAutoCommit(false);
        try (PreparedStatement bind = connection.prepareStatement(
                "SELECT set_config('app.current_org', CAST(? AS text), true), "
                        + "set_config('app.actor', CAST(? AS text), true)")) {
            bind.setString(1, org);
            bind.setString(2, SUBJECT_PATIENT);
            bind.execute();
        }
        return connection;
    }

    private long downloadFacts(String org, String attachmentId) throws Exception {
        try (Connection connection = scoped(org);
             PreparedStatement query = connection.prepareStatement(
                     "SELECT count(*) FROM public.attachment_event "
                             + "WHERE attachment_id = ? AND event_type = 'downloaded'")) {
            query.setString(1, attachmentId);
            try (ResultSet rows = query.executeQuery()) {
                return rows.next() ? rows.getLong(1) : -1L;
            }
        }
    }

    private ResponseEntity<String> get(String subject, String org, String id, String ifMatch) {
        RestClient.RequestHeadersSpec<?> spec = rest.get()
                .uri(BASE + "/" + id + "/download")
                .accept(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .header("X-Active-Organization", org);
        if (subject != null) {
            spec = spec.header("X-Synthetic-Subject", subject);
        }
        return spec.retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    private static JsonNode tree(ResponseEntity<String> response) {
        try {
            return MAPPER.readTree(response.getBody());
        } catch (Exception exception) {
            throw new IllegalStateException("cannot parse download response", exception);
        }
    }

    /** Active connection allows mediated download and records the download fact. */
    @Test
    void activeConnectionDownloadReturnsHandleAndRecordsFact() throws Exception {
        long before = downloadFacts(ORG, ATTACHMENT_ACTIVE);

        ResponseEntity<String> response = get(SUBJECT_PATIENT, ORG, ATTACHMENT_ACTIVE, "3");

        assertEquals(200, response.getStatusCode().value(), response.getBody());
        JsonNode body = tree(response);
        assertEquals("object-" + ATTACHMENT_ACTIVE, body.get("objectKey").asText());
        assertEquals(1, body.get("objectVersion").asInt());
        assertEquals(CHECKSUM, body.get("checksum").asText());
        assertEquals("application/pdf", body.get("contentType").asText());
        assertEquals(128, body.get("sizeBytes").asLong());
        assertEquals(before + 1, downloadFacts(ORG, ATTACHMENT_ACTIVE));
    }

    /** Revoked connection fails closed with no handle and no download fact. */
    @Test
    void revokedConnectionDownloadIsForbiddenWithoutHandleOrFact() throws Exception {
        long before = downloadFacts(ORG, ATTACHMENT_REVOKED);

        ResponseEntity<String> response = get(SUBJECT_PATIENT, ORG, ATTACHMENT_REVOKED, "3");

        assertEquals(403, response.getStatusCode().value(), response.getBody());
        JsonNode body = tree(response);
        assertEquals("ATTACHMENT_ACCESS_REVOKED", body.get("code").asText());
        assertFalse(body.has("objectKey"), "revoked download must not expose an object key");
        assertFalse(body.has("checksum"), "revoked download must not expose a checksum");
        assertEquals(before, downloadFacts(ORG, ATTACHMENT_REVOKED),
                "revoked download must not record a DOWNLOADED fact");
    }

    /** Foreign-tenant same IDs are concealed and produce no mutation in the owning tenant. */
    @Test
    void foreignTenantDownloadIsConcealedWithNoMutation() throws Exception {
        long before = downloadFacts(ORG, ATTACHMENT_ACTIVE);

        ResponseEntity<String> response = get(SUBJECT_PEER, PEER, ATTACHMENT_ACTIVE, "3");

        assertEquals(404, response.getStatusCode().value(), response.getBody());
        JsonNode body = tree(response);
        assertEquals("NOT_FOUND", body.get("code").asText());
        assertFalse(body.has("objectKey"), "cross-tenant refusal must not expose an object key");
        assertEquals(before, downloadFacts(ORG, ATTACHMENT_ACTIVE),
                "cross-tenant request must not mutate the owning tenant");
    }
}
