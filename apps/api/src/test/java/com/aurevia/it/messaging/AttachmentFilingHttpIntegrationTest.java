package com.aurevia.it.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * MSG-03 HTTP acceptance for filing a published patient-supplied attachment.
 *
 * <p>Every request goes through the real Spring controller, the injected domain
 * service and the forced-RLS PostgreSQL stores. Identity, role, staff-unit
 * assignment and chart subject are seeded in the owning tenant; facts are read
 * back through a fresh tenant-bound connection as a restart proxy. All values
 * are synthetic and the two tenants share local identifier shapes.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_attachment_filing_http_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class AttachmentFilingHttpIntegrationTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PEER = "22222222-2222-2222-2222-222222222222";
    private static final String UNIT = "33333333-3333-3333-3333-333333333333";
    private static final String CHART = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String FOREIGN_CHART = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String FILED = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String DRAFT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String CLEAN = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    private static final String ALREADY = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    private static final String REPLAY = "12345678-1234-1234-1234-123456789abc";
    private static final String CLINICIAN = "clinician-afh";
    private static final String OTHER_CLINICIAN = "clinician-unassigned-afh";
    private static final String PEER_CLINICIAN = "clinician-peer-afh";
    private static final String RECEPTION = "reception-afh";
    private static final String SEEDER = "seeder-afh";
    private static final String FIXED_KEY = "11111111-2222-3333-4444-555555555555";
    private static final String CHECKSUM = "a".repeat(64);
    private static final String BASE = "/api/v1/patient/files";
    private static final String URL =
            "jdbc:postgresql://127.0.0.1:5432/aurevia_attachment_filing_http_it";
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
            statement.execute("DROP DATABASE IF EXISTS aurevia_attachment_filing_http_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_attachment_filing_http_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            bind(statement, ORG);
            statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES ('"
                    + ORG + "', 'Synthetic filing 1111')");
            statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES ('"
                    + PEER + "', 'Synthetic filing 2222')");
            seedIdentity(statement, ORG, SEEDER);
            seedIdentity(statement, ORG, CLINICIAN);
            seedIdentity(statement, ORG, OTHER_CLINICIAN);
            seedIdentity(statement, ORG, RECEPTION);
            seedMember(statement, ORG, CLINICIAN, "clinician");
            seedMember(statement, ORG, OTHER_CLINICIAN, "clinician");
            seedMember(statement, ORG, RECEPTION, "reception");
            bind(statement, ORG);
            statement.execute("INSERT INTO public.patient_record "
                    + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                    + "VALUES ('" + ORG + "', '" + CHART + "', 1, 'MRN-AFH', 'CLINIC', "
                    + "'Synthetic Filing Patient', 'synthetic filing patient', DATE '1990-05-20')");
            statement.execute("INSERT INTO public.encounter "
                    + "(organization_id, id, patient_id) VALUES ('" + ORG + "', '" + CHART
                    + "', '" + CHART + "')");
            statement.execute("INSERT INTO public.instruction_fact_unit_assignment "
                    + "(organization_id, subject, unit_id) VALUES ('" + ORG + "', '" + CLINICIAN
                    + "', '" + UNIT + "')");
            seedAttachment(statement, FILED, 3, "clean", "published", "message-1");
            seedAttachment(statement, DRAFT, 1, "pending", "quarantined", null);
            seedAttachment(statement, CLEAN, 2, "clean", "clean", null);
            seedAttachment(statement, ALREADY, 3, "clean", "published", "message-2");
            seedAttachment(statement, REPLAY, 3, "clean", "published", "message-3");
            statement.execute("INSERT INTO public.attachment_event "
                    + "(organization_id, id, attachment_id, event_type, actor_subject, outcome, "
                    + "occurred_at) VALUES ('" + ORG + "', '" + UUID.randomUUID()
                    + "', '" + ALREADY + "', 'filed_to_chart', '" + CLINICIAN + "', 'success', now())");

            bind(statement, PEER);
            seedIdentity(statement, PEER, SEEDER);
            seedIdentity(statement, PEER, PEER_CLINICIAN);
            seedMember(statement, PEER, PEER_CLINICIAN, "clinician");
            statement.execute("INSERT INTO public.patient_record "
                    + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                    + "VALUES ('" + PEER + "', '" + FOREIGN_CHART + "', 1, 'MRN-AFH-2', 'CLINIC', "
                    + "'Synthetic Peer Patient', 'synthetic peer patient', DATE '1991-06-21')");
        }
    }

    /** Drop the ephemeral database so the suite can be replayed on a clean schema. */
    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_attachment_filing_http_it WITH (FORCE)");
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

    private static void seedAttachment(Statement statement, String id, int version, String verdict,
                                       String state, String messageId) throws Exception {
        statement.execute("INSERT INTO public.attachment "
                + "(organization_id, id, version, uploader_subject, connection_id, unit_id, patient_id, "
                + "file_name, file_type, size_bytes, checksum, object_key, object_version, verdict, "
                + "state, message_id, recipient_unit_id, created_at) "
                + "VALUES ('" + ORG + "', '" + id + "', " + version + ", '" + SEEDER
                + "', 'connection-afh', '" + UNIT + "', '" + CHART
                + "', 'consent.pdf', 'application/pdf', 128, '" + CHECKSUM + "', 'object-" + id
                + "', 1, '" + verdict + "', '" + state + "', "
                + (messageId == null ? "NULL" : "'" + messageId + "'") + ", '" + UNIT + "', now())");
    }

    private Connection scoped(String org) throws Exception {
        Connection connection = DriverManager.getConnection(URL, "aurevia_app", "");
        connection.setAutoCommit(false);
        try (PreparedStatement bind = connection.prepareStatement(
                "SELECT set_config('app.current_org', CAST(? AS text), true), "
                        + "set_config('app.actor', CAST(? AS text), true)")) {
            bind.setString(1, org);
            bind.setString(2, CLINICIAN);
            bind.execute();
        }
        return connection;
    }

    private static int count(Connection connection, String sql) throws Exception {
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery(sql)) {
            return rows.next() ? rows.getInt(1) : -1;
        }
    }

    private long filedFacts(String org, String attachmentId) throws Exception {
        try (Connection connection = scoped(org);
             PreparedStatement query = connection.prepareStatement(
                     "SELECT count(*) FROM public.attachment_event "
                             + "WHERE attachment_id = ? AND event_type = 'filed_to_chart'")) {
            query.setString(1, attachmentId);
            try (ResultSet rows = query.executeQuery()) {
                return rows.next() ? rows.getLong(1) : -1L;
            }
        }
    }

    private ResponseEntity<String> post(String subject, String org, String id, String ifMatch,
                                        String key, String encounterId) {
        String body = "{\"encounterId\":\"" + encounterId + "\",\"note\":\"reviewed\"}";
        RestClient.RequestBodySpec spec = rest.method(HttpMethod.POST)
                .uri(BASE + "/" + id + "/file")
                .contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", ifMatch)
                .header("Idempotency-Key", key)
                .header("X-Active-Organization", org);
        if (subject != null) {
            spec.header("X-Synthetic-Subject", subject);
        }
        return spec.body(body).retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    private static JsonNode tree(ResponseEntity<String> response) {
        try {
            return MAPPER.readTree(response.getBody());
        } catch (Exception exception) {
            throw new IllegalStateException("cannot parse filing response", exception);
        }
    }

    /** A clinician files through the real chain; the fact survives a fresh connection. */
    @Test
    void clinicianFilesPublishedAttachmentThroughHttp() throws Exception {
        long before = filedFacts(ORG, FILED);
        ResponseEntity<String> filed = post(CLINICIAN, ORG, FILED, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(200, filed.getStatusCode().value(), filed.getBody());
        assertEquals(3, tree(filed).get("version").asInt());
        assertEquals("published", tree(filed).get("state").asText());
        assertEquals(CHECKSUM, tree(filed).get("checksum").asText());
        assertEquals("object-" + FILED, tree(filed).get("objectKey").asText());
        assertEquals(before + 1, filedFacts(ORG, FILED));
        try (Connection connection = scoped(ORG)) {
            assertEquals(before + 1, count(connection, "SELECT count(*) FROM public.attachment_event "
                    + "WHERE attachment_id = '" + FILED + "' AND event_type = 'filed_to_chart' "
                    + "AND actor_subject = '" + CLINICIAN + "' AND outcome = 'success'"));
            assertEquals(1, count(connection, "SELECT count(*) FROM public.attachment "
                    + "WHERE id = '" + FILED + "' AND version = 3 AND checksum = '" + CHECKSUM + "'"));
        }
    }

    /** Quarantined and clean-but-unpublished files cannot be filed. */
    @Test
    void quarantinedAndCleanUnpublishedFilesAreRefused() throws Exception {
        long draftBefore = filedFacts(ORG, DRAFT);
        long cleanBefore = filedFacts(ORG, CLEAN);
        assertEquals(409, post(CLINICIAN, ORG, DRAFT, "1",
                UUID.randomUUID().toString(), CHART).getStatusCode().value());
        assertEquals(409, post(CLINICIAN, ORG, CLEAN, "2",
                UUID.randomUUID().toString(), CHART).getStatusCode().value());
        assertEquals(draftBefore, filedFacts(ORG, DRAFT));
        assertEquals(cleanBefore, filedFacts(ORG, CLEAN));
    }

    /** Role and live unit assignment are re-derived on every request. */
    @Test
    void unassignedClinicianAndReceptionAreRefused() throws Exception {
        long before = filedFacts(ORG, FILED);
        ResponseEntity<String> wrongUnit = post(OTHER_CLINICIAN, ORG, FILED, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(403, wrongUnit.getStatusCode().value());
        assertEquals("WRONG_UNIT", tree(wrongUnit).get("code").asText());
        ResponseEntity<String> wrongRole = post(RECEPTION, ORG, FILED, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(403, wrongRole.getStatusCode().value());
        assertEquals("FORBIDDEN", tree(wrongRole).get("code").asText());
        assertEquals(before, filedFacts(ORG, FILED));
    }

    /** Forced RLS conceals another tenant's attachment and writes no fact there. */
    @Test
    void peerTenantCannotFileAnotherTenantsAttachment() throws Exception {
        long ownerBefore = filedFacts(ORG, FILED);
        long peerBefore = filedFacts(PEER, FILED);
        ResponseEntity<String> denied = post(PEER_CLINICIAN, PEER, FILED, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(404, denied.getStatusCode().value(), denied.getBody());
        assertEquals("NOT_FOUND", tree(denied).get("code").asText());
        assertEquals(ownerBefore, filedFacts(ORG, FILED));
        assertEquals(peerBefore, filedFacts(PEER, FILED));
    }

    /**
     * A same-key retry is concealed by the production replay gate because the new
     * route has no command-catalog entry yet; a different key reaches the
     * controller ledger, which returns the original outcome without a second fact.
     */
    @Test
    void replayAndDifferentKeyRetryNeverAppendASecondFact() throws Exception {
        long before = filedFacts(ORG, REPLAY);
        assertEquals(0L, before, "the replay fixture starts with no filing fact");
        ResponseEntity<String> first = post(CLINICIAN, ORG, REPLAY, "3", FIXED_KEY, CHART);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        ResponseEntity<String> replay = post(CLINICIAN, ORG, REPLAY, "3", FIXED_KEY, CHART);
        assertEquals(404, replay.getStatusCode().value(),
                "production replay authorization has no catalog entry for this route");
        assertEquals("NOT_FOUND", tree(replay).get("code").asText());
        assertEquals(before + 1, filedFacts(ORG, REPLAY));
        ResponseEntity<String> otherKey = post(CLINICIAN, ORG, REPLAY, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(200, otherKey.getStatusCode().value(), otherKey.getBody());
        assertEquals(first.getBody(), otherKey.getBody());
        assertEquals(before + 1, filedFacts(ORG, REPLAY));
    }

    /** A chart subject from another tenant is refused without a filing fact. */
    @Test
    void foreignChartSubjectIsRefused() throws Exception {
        long before = filedFacts(ORG, FILED);
        ResponseEntity<String> denied = post(CLINICIAN, ORG, FILED, "3",
                UUID.randomUUID().toString(), FOREIGN_CHART);
        assertEquals(404, denied.getStatusCode().value(), denied.getBody());
        assertEquals("NOT_FOUND", tree(denied).get("code").asText());
        assertEquals(before, filedFacts(ORG, FILED));
    }

    @Test
    void staleVersionMalformedKeyAndMissingSubjectAreRefused() throws Exception {
        long before = filedFacts(ORG, FILED);
        ResponseEntity<String> stale = post(CLINICIAN, ORG, FILED, "9",
                UUID.randomUUID().toString(), CHART);
        assertEquals(412, stale.getStatusCode().value());
        assertEquals("STALE_VERSION", tree(stale).get("code").asText());
        ResponseEntity<String> malformed = post(CLINICIAN, ORG, FILED, "3",
                UUID.randomUUID().toString(), "!");
        assertEquals(422, malformed.getStatusCode().value());
        assertEquals("INVALID_ENCOUNTER_ID", tree(malformed).get("code").asText());
        ResponseEntity<String> anonymous = post(null, ORG, FILED, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(401, anonymous.getStatusCode().value());
        assertEquals(before, filedFacts(ORG, FILED));
    }

    /** A prior fact is never disclosed to a caller whose unit assignment lapsed. */
    @Test
    void priorFilingIsNotDisclosedToDeniedCaller() throws Exception {
        long before = filedFacts(ORG, ALREADY);
        assertTrue(before >= 1, "the fixture carries one prior filing fact");
        ResponseEntity<String> denied = post(OTHER_CLINICIAN, ORG, ALREADY, "3",
                UUID.randomUUID().toString(), CHART);
        assertEquals(403, denied.getStatusCode().value());
        assertEquals("WRONG_UNIT", tree(denied).get("code").asText());
        assertEquals(before, filedFacts(ORG, ALREADY));
        try (Connection connection = scoped(ORG)) {
            assertEquals(before, count(connection, "SELECT count(*) FROM public.attachment_event "
                    + "WHERE attachment_id = '" + ALREADY + "' AND event_type = 'filed_to_chart'"));
        }
    }
}
