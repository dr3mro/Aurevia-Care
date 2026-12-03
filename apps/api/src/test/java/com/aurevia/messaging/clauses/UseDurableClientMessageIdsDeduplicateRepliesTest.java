package com.aurevia.messaging.clauses;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import com.aurevia.messaging.conversations.ConversationContract.UnitKey;
import com.aurevia.messaging.units.InMemoryMessagingStore;
import com.aurevia.messaging.units.MessagingContract.CareUnit;
import com.aurevia.messaging.units.MessagingContract.ConnectionContext;
import com.aurevia.messaging.units.MessagingContract.ConnectionState;
import com.aurevia.messaging.units.MessagingContract.PatientUnitConnection;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * ARC-07 clause 6 production-wired HTTP proof: a conversation reply deduplicates by durable client
 * message id so a retried request returns the original outcome without a duplicate message or
 * notification outbox row.
 *
 * <p>The proof drives the real controller, service, repository, Flyway-migrated PostgreSQL schema
 * and tenant row-level security. The message and outbox facts are counted directly in the tenant
 * scope to prove no duplicate row was committed. Synthetic fixtures only.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_reply_dedup_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class UseDurableClientMessageIdsDeduplicateRepliesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String DB = "aurevia_reply_dedup_it";
    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/" + DB;
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final String PATIENT = "patient-1111";
    private static final String LAB_STAFF = "lab-a-1111";
    private static final String PEER_PATIENT = "patient-2222";
    private static final String IDEMPOTENCY_KEY = "Idempotency-Key";

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private RestClient rest;

    /** Synthetic messaging directory shared with the Spring context under test. */
    @Autowired
    private InMemoryMessagingStore messagingStore;

    /**
     * Create the HTTP client against the random server port and seed deterministic directory
     * members for both tenants.
     *
     * @param port server port assigned by Spring Boot
     */
    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
        for (String org : new String[] {ORG_A, ORG_B}) {
            String suffix = org.substring(0, 4);
            messagingStore.addMember(org, "patient-" + suffix, "patient", true);
            messagingStore.addMember(org, "lab-a-" + suffix, "lab_verifier", true);
        }
    }

    /** Recreate the database, apply Flyway and seed the two isolated synthetic tenants. */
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
            statement.execute("DROP DATABASE IF EXISTS " + DB + " WITH (FORCE)");
            statement.execute("CREATE DATABASE " + DB + " OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            for (String org : new String[] {ORG_A, ORG_B}) {
                seedOrganization(statement, org);
            }
            for (String org : new String[] {ORG_A, ORG_B}) {
                String suffix = org.substring(0, 4);
                seedMember(statement, org, "patient-" + suffix, "patient");
                seedMember(statement, org, "lab-a-" + suffix, "lab_verifier");
                seedLink(statement, org, "patient-" + suffix);
            }
        }
    }

    /** Drop the synthetic database. */
    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DB + " WITH (FORCE)");
        }
    }

    private static void seedOrganization(Statement statement, String org) throws Exception {
        String suffix = org.substring(0, 4);
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'bootstrap-" + suffix + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic " + suffix + "')");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', 'bootstrap-" + suffix + "', 'Bootstrap')");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', 1, 'MRN-1', 'CLINIC', 'Synthetic Patient', 'synthetic patient', "
                + "'1990-05-20')");
    }

    private static void seedMember(Statement statement, String org, String subject, String role)
            throws Exception {
        String suffix = org.substring(0, 4);
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'bootstrap-" + suffix + "'");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "')");
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity WHERE subject = '" + subject + "'");
        statement.execute("INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE u.subject = '" + subject + "'");
    }

    private static void seedLink(Statement statement, String org, String subject) throws Exception {
        String suffix = org.substring(0, 4);
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'bootstrap-" + suffix + "'");
        statement.execute("INSERT INTO public.patient_link (organization_id, subject, patient_id, active, created_by) "
                + "SELECT '" + org + "', '" + subject + "', id, true, "
                + "(SELECT id FROM public.user_identity WHERE subject = 'bootstrap-" + suffix + "') "
                + "FROM public.patient_record WHERE mrn = 'MRN-1'");
    }

    /**
     * Seed a verified connection and its tenant care unit in the synthetic directory so a patient
     * can open a thread for that unit.
     *
     * @param org            owning organization
     * @param patientSubject synthetic patient account subject
     * @param unit           care-unit wire key
     * @return the seeded connection identifier
     */
    private String seedConnection(String org, String patientSubject, String unit) {
        UnitKey key = UnitKey.from(unit);
        String unitId = UUID.nameUUIDFromBytes(
                ("conversation-unit:" + key.wire()).getBytes(StandardCharsets.UTF_8)).toString();
        String connectionId = UUID.nameUUIDFromBytes(
                ("conversation-connection:" + org + ":" + unit).getBytes(StandardCharsets.UTF_8)).toString();
        String patientId = patientId(org);
        messagingStore.addMember(org, patientSubject, "patient", true);
        messagingStore.linkPatient(org, patientSubject, patientId);
        messagingStore.addUnit(new CareUnit(unitId, org, "facility-" + unit, "Synthetic " + unit,
                List.of("messages"), true, unit));
        messagingStore.insertConnection(org, new PatientUnitConnection(connectionId, org, patientId, unitId,
                ConnectionContext.ORDER, "order-ref-" + unit, "rel-" + unit, ConnectionState.ACTIVE,
                patientSubject, Instant.now(), Instant.now(), null));
        return connectionId;
    }

    /**
     * Open a fresh synthetic conversation through the normal HTTP entry point.
     *
     * @param org            owning organization
     * @param patientSubject verified patient subject
     * @param unit           recipient care-unit key
     * @return the new conversation identifier
     */
    private String open(String org, String patientSubject, String unit) {
        String connectionId = seedConnection(org, patientSubject, unit);
        String body = "{\"patientId\":\"" + patientId(org) + "\",\"patientSubject\":\"" + patientSubject
                + "\",\"unitKey\":\"" + unit + "\",\"connectionId\":\"" + connectionId
                + "\",\"topic\":\"follow up\"}";
        ResponseEntity<String> response = send(HttpMethod.POST, "/api/v1/conversations", body,
                patientSubject, org, Map.of(), UUID.randomUUID().toString());
        assertEquals(201, response.getStatusCode().value(), response.getBody());
        return text(response, "id");
    }

    private static String patientId(String org) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + org + "'");
            var result = statement.executeQuery("SELECT id::text FROM public.patient_record WHERE mrn = 'MRN-1'");
            assertTrue(result.next());
            return result.getString(1);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private ResponseEntity<String> send(HttpMethod method, String uri, String body, String subject,
                                        String organization, Map<String, String> extra,
                                        String idempotencyKey) {
        RestClient.RequestBodySpec spec = rest.method(method).uri(uri)
                .headers(httpHeaders -> {
                    httpHeaders.set("X-Synthetic-Subject", subject);
                    httpHeaders.set("X-Active-Organization", organization);
                    httpHeaders.set("X-Correlation-Id", UUID.randomUUID().toString());
                    httpHeaders.setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
                    if (idempotencyKey != null) {
                        httpHeaders.set(IDEMPOTENCY_KEY, idempotencyKey);
                    }
                    extra.forEach(httpHeaders::set);
                });
        RestClient.RequestHeadersSpec<?> headerSpec = body == null ? spec : spec.body(body);
        return headerSpec.retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    private static JsonNode tree(ResponseEntity<String> response) throws Exception {
        assertTrue(response.getBody() != null && !response.getBody().isBlank());
        return MAPPER.readTree(response.getBody());
    }

    private static String text(ResponseEntity<String> response, String field) {
        try {
            return tree(response).get(field).asText();
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /**
     * Open a read-only JDBC session bound to the caller's tenant and actor so forced row-level
     * security is exercised on every direct assertion.
     */
    private static Connection scoped(String org, String subject) throws Exception {
        Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
        connection.setAutoCommit(false);
        try (PreparedStatement bind = connection.prepareStatement(
                "SELECT set_config('app.current_org', CAST(? AS text), true), "
                        + "set_config('app.actor', CAST(? AS text), true)")) {
            bind.setString(1, org);
            bind.setString(2, subject);
            bind.execute();
        }
        return connection;
    }

    private static long scalarCount(String sql, String org, String subject, String argument) throws Exception {
        Connection connection = scoped(org, subject);
        try (PreparedStatement query = connection.prepareStatement(sql)) {
            query.setString(1, argument);
            try (ResultSet rows = query.executeQuery()) {
                rows.next();
                return rows.getLong(1);
            }
        } finally {
            connection.rollback();
            connection.close();
        }
    }

    private static long messageCount(String org, String subject, String conversationId) throws Exception {
        return scalarCount("SELECT count(*) FROM public.conversation_message "
                + "WHERE conversation_id = CAST(? AS uuid)", org, subject, conversationId);
    }

    private static long outboxCount(String org, String subject, String conversationId) throws Exception {
        return scalarCount("SELECT count(*) FROM public.delivery_outbox o "
                + "JOIN public.conversation_message m ON m.id = o.aggregate_id "
                + "WHERE m.conversation_id = CAST(? AS uuid)", org, subject, conversationId);
    }

    private static Projection projection(String org, String subject, String conversationId) throws Exception {
        Connection connection = scoped(org, subject);
        try (PreparedStatement query = connection.prepareStatement(
                "SELECT state, version FROM public.conversation WHERE id = CAST(? AS uuid)")) {
            query.setString(1, conversationId);
            try (ResultSet rows = query.executeQuery()) {
                assertTrue(rows.next(), "the conversation must remain visible to its own tenant");
                return new Projection(rows.getString("state"), rows.getInt("version"));
            }
        } finally {
            connection.rollback();
            connection.close();
        }
    }

    /** Durable conversation projection used to prove retries do not bump state or version. */
    private record Projection(String state, int version) {
    }

    /**
     * Same durable client message id and same body retried through the real controller returns the
     * original outcome without a duplicate message, version bump or notification outbox row.
     */
    @Test
    void identicalRetryReturnsOriginalOutcomeWithoutDuplicateRows() throws Exception {
        String id = open(ORG_A, PATIENT, "lab");
        String key = "reply-dedup-same-1";

        ResponseEntity<String> first = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"please bring your results\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "1"), key);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        JsonNode firstView = tree(first);
        assertEquals("awaiting_patient", firstView.get("conversation").get("state").asText());
        assertEquals(2, firstView.get("conversation").get("version").asInt());
        assertEquals(1, firstView.get("messages").size());
        String firstMessageId = firstView.get("messages").get(0).get("id").asText();

        // Retry carries the stale If-Match the caller saw before the first reply; replay must win
        // before the version check so the caller receives the outcome it already owns.
        ResponseEntity<String> replay = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"please bring your results\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "1"), key);
        assertEquals(200, replay.getStatusCode().value(), replay.getBody());
        JsonNode replayView = tree(replay);
        assertEquals(firstView.get("conversation").get("state").asText(),
                replayView.get("conversation").get("state").asText());
        assertEquals(firstView.get("conversation").get("version").asInt(),
                replayView.get("conversation").get("version").asInt());
        assertEquals(1, replayView.get("messages").size());
        assertEquals(firstMessageId, replayView.get("messages").get(0).get("id").asText());
        assertEquals(firstView.get("messages").get(0).get("body").asText(),
                replayView.get("messages").get(0).get("body").asText());

        assertEquals(1L, messageCount(ORG_A, LAB_STAFF, id));
        assertEquals(1L, outboxCount(ORG_A, LAB_STAFF, id));
        assertEquals(0L, outboxCount(ORG_B, PEER_PATIENT, id));
        Projection committed = projection(ORG_A, LAB_STAFF, id);
        assertEquals("awaiting_patient", committed.state());
        assertEquals(2, committed.version());
    }

    /**
     * A different body under the same durable client message id is refused as an idempotency
     * conflict and commits no second message, no extra outbox row and no version bump.
     */
    @Test
    void differentBodyUnderSameClientMessageIdIsConflict() throws Exception {
        String id = open(ORG_A, PATIENT, "lab");
        String key = "reply-dedup-conflict-1";

        ResponseEntity<String> first = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"original body\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "1"), key);
        assertEquals(200, first.getStatusCode().value(), first.getBody());

        ResponseEntity<String> conflict = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"changed body\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "2"), key);
        assertEquals(409, conflict.getStatusCode().value(), conflict.getBody());
        JsonNode error = tree(conflict);
        assertEquals("IDEMPOTENCY_CONFLICT", error.get("code").asText());

        assertEquals(1L, messageCount(ORG_A, LAB_STAFF, id));
        assertEquals(1L, outboxCount(ORG_A, LAB_STAFF, id));
        Projection committed = projection(ORG_A, LAB_STAFF, id);
        assertEquals("awaiting_patient", committed.state());
        assertEquals(2, committed.version());
    }

    /**
     * A reply without an Idempotency-Key is refused before publication so the durable client
     * message id contract is enforced at the real HTTP boundary.
     */
    @Test
    void missingIdempotencyKeyIsRefused() throws Exception {
        String id = open(ORG_A, PATIENT, "lab");

        ResponseEntity<String> refused = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"missing key\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "1"), null);
        assertEquals(428, refused.getStatusCode().value(), refused.getBody());
        assertEquals("IDEMPOTENCY_KEY_REQUIRED", tree(refused).get("code").asText());

        assertEquals(0L, messageCount(ORG_A, LAB_STAFF, id));
        assertEquals(0L, outboxCount(ORG_A, LAB_STAFF, id));
        Projection unchanged = projection(ORG_A, LAB_STAFF, id);
        assertEquals("awaiting_staff", unchanged.state());
        assertEquals(1, unchanged.version());
    }

    /**
     * A malformed Idempotency-Key is refused before publication with the stable validation error.
     */
    @Test
    void malformedIdempotencyKeyIsRefused() throws Exception {
        String id = open(ORG_A, PATIENT, "lab");

        ResponseEntity<String> refused = send(HttpMethod.POST,
                "/api/v1/conversations/" + id + "/reply",
                "{\"body\":\"bad key\"}",
                LAB_STAFF, ORG_A, Map.of("If-Match", "1"), "bad key!");
        assertEquals(422, refused.getStatusCode().value(), refused.getBody());
        assertEquals("INVALID_IDEMPOTENCY_KEY", tree(refused).get("code").asText());

        assertEquals(0L, messageCount(ORG_A, LAB_STAFF, id));
        assertEquals(0L, outboxCount(ORG_A, LAB_STAFF, id));
        Projection unchanged = projection(ORG_A, LAB_STAFF, id);
        assertEquals("awaiting_staff", unchanged.state());
        assertEquals(1, unchanged.version());
    }

    /**
     * Keep this clause proof on the deterministic directory it was written for. The production
     * bean is the JDBC messaging store; a primary test bean overrides it here.
     */
    @TestConfiguration
    static class SyntheticDirectory {
        /**
         * @return the deterministic, test-only messaging directory
         */
        @Bean
        @Primary
        InMemoryMessagingStore inMemoryMessagingStore() {
            return new InMemoryMessagingStore();
        }
    }
}
