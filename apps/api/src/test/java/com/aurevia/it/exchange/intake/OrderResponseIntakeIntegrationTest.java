package com.aurevia.it.exchange.intake;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Objects;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Real-PostgreSQL integration for recipient response-record intake (XCH-01, XCH-02, XCH-03).
 *
 * <p>When an order is released through {@code POST /api/v1/orders}, the recipient's
 * response record must be created in the same transaction from the released snapshot only,
 * owned by the recipient organization. The response record id is the same as the released
 * exchange order id (the work item's {@code orderRef}), so the recipient can read and act on
 * it through {@code /api/v1/xch03/orders/{id}} without a second identifier.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/"
                + OrderResponseIntakeIntegrationTest.DB,
                "AUREVIA_ALLOW_SYNTHETIC_AUTH=true"})
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class OrderResponseIntakeIntegrationTest {

    static final String DB = "aurevia_order_response_intake_it";

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String ORG_C = "33333333-3333-3333-3333-333333333333";
    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/" + DB;
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private RestClient rest;

    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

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
        Flyway.configure().dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations").load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seedTenant(statement, ORG_A);
            seedTenant(statement, ORG_B);
            seedTenant(statement, ORG_C);
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DB + " WITH (FORCE)");
        }
    }

    private static void seedTenant(Statement statement, String org) throws Exception {
        String shortName = org.substring(0, 4);
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin-" + shortName + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic " + shortName + "')");
        for (String member : new String[] {"admin", "clinician", "lab-verifier"}) {
            String subject = member + "-" + shortName;
            String role = switch (member) {
                case "clinician" -> "clinician";
                case "lab-verifier" -> "lab_verifier";
                default -> "tenant_admin";
            };
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + org + "', '" + subject + "', 'Synthetic " + member + "')");
            statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                    + "SELECT '" + org + "', id, 'active' FROM public.user_identity WHERE subject = '" + subject + "'");
            statement.execute("INSERT INTO public.role_assignment "
                    + "(organization_id, membership_id, role_key, granted_by) "
                    + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                    + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                    + "WHERE u.subject = '" + subject + "'");
        }
        statement.execute("SET app.actor = 'clinician-" + shortName + "'");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', 1, 'MRN-1', 'CLINIC', 'Synthetic Patient', 'synthetic patient', "
                + "'1990-05-20')");
    }

    private static void bind(Connection connection, String org, String subject) throws Exception {
        String suffix = org.substring(0, 4);
        try (PreparedStatement statement = connection.prepareStatement(
                "SELECT set_config('app.current_org', CAST(? AS text), true), "
                        + "set_config('app.actor', CAST(? AS text), true)")) {
            statement.setString(1, org);
            statement.setString(2, subject + "-" + suffix);
            statement.execute();
        }
    }

    private static String patientId(String org) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, org, "admin");
            try (Statement statement = connection.createStatement();
                 ResultSet result = statement.executeQuery(
                         "SELECT id::text FROM public.patient_record WHERE mrn = 'MRN-1'")) {
                assertTrue(result.next(), "missing synthetic patient");
                return result.getString(1);
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException("cannot read synthetic patient", exception);
        }
    }

    private ResponseEntity<String> postOrder(String org, String subject, String patientId, String authorizationId,
                                             String purpose, String code) {
        String body = """
                {"patientId":"%s","encounterRef":"enc-1","orderCode":"%s","priority":"routine",
                 "clinicalQuestion":"q","destinationOrg":"%s","purpose":"%s",
                 "authorizationId":"%s","durationMinutes":60,
                 "responsibleClinician":"clinician","workQueue":"lab"}""".formatted(
                patientId, code, ORG_B, purpose, authorizationId);
        return rest.post().uri("/api/v1/orders")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Active-Organization", org)
                .header("X-Synthetic-Subject", subject)
                .body(body)
                .retrieve().toEntity(String.class);
    }

    private String createAuthorization(String code, String purpose) {
        String body = """
                {"orderCode":"%s","destinationOrg":"%s","purpose":"%s",
                 "maxDurationMinutes":120,"validForDays":30}""".formatted(code, ORG_B, purpose);
        ResponseEntity<String> response = rest.post().uri("/api/v1/exchange/authorizations")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Active-Organization", ORG_A)
                .header("X-Synthetic-Subject", "admin-1111")
                .body(body)
                .retrieve().toEntity(String.class);
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        return readTree(response.getBody()).path("id").asText();
    }

    private static JsonNode readTree(String body) {
        try {
            return MAPPER.readTree(Objects.requireNonNull(body));
        } catch (Exception e) {
            throw new IllegalStateException("invalid json", e);
        }
    }

    /**
     * Places an order as sender (org A) to recipient (org B), then the recipient reads history
     * and accepts it. Proves the response record is created at release time, owned by recipient,
     * and keyed by the released order id.
     */
    @Test
    void releasedOrderCreatesRecipientResponseRecordThatCanBeAccepted() throws Exception {
        String authz = createAuthorization("LAB-INTAKE-1", "treatment");
        ResponseEntity<String> placed = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-1");
        assertEquals(HttpStatus.CREATED, placed.getStatusCode());
        JsonNode order = readTree(placed.getBody());
        String orderId = order.path("id").asText();
        assertTrue(orderId.length() > 10);

        // Recipient reads history (response record exists).
        ResponseEntity<String> history = rest.get().uri("/api/v1/xch03/orders/{id}/history", orderId)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "lab-verifier-2222")
                .retrieve().toEntity(String.class);
        assertEquals(HttpStatus.OK, history.getStatusCode());
        JsonNode events = readTree(history.getBody());
        assertTrue(events.isArray() && events.size() >= 1);
        assertEquals("received", events.get(0).path("action").asText());

        // Recipient reads the order and accepts it.
        ResponseEntity<String> view = rest.get().uri("/api/v1/xch03/orders/{id}", orderId)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "lab-verifier-2222")
                .retrieve().toEntity(String.class);
        assertEquals(HttpStatus.OK, view.getStatusCode());
        JsonNode v = readTree(view.getBody());
        assertEquals(orderId, v.path("order").path("id").asText());
        assertEquals("requested", v.path("order").path("state").asText());
        assertEquals("LAB-INTAKE-1", v.path("order").path("orderCode").asText());
        int version = v.path("order").path("version").asInt();

        String acceptBody = """
                {"localPatientId":"%s","assignee":"lab-verifier-2222","permittedPurpose":"TREATMENT","retentionPolicy":"STANDARD"}"""
                .formatted(patientId(ORG_B));
        ResponseEntity<String> accepted = rest.post().uri("/api/v1/xch03/orders/{id}/accept", orderId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "lab-verifier-2222")
                .header("If-Match", "\"" + version + "\"")
                .body(acceptBody)
                .retrieve().toEntity(String.class);
        assertEquals(HttpStatus.OK, accepted.getStatusCode());
        assertEquals("accepted", readTree(accepted.getBody()).path("state").asText());

        // One response record, owned by recipient.
        assertEquals(1, countResponseRows(ORG_B, orderId));
        assertEquals(0, countResponseRows(ORG_A, orderId));
    }

    @Test
    void thirdOrganizationIsRefused() throws Exception {
        String authz = createAuthorization("LAB-INTAKE-2", "treatment");
        ResponseEntity<String> placed = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-2");
        String orderId = readTree(placed.getBody()).path("id").asText();

        ResponseEntity<String> response = rest.get().uri("/api/v1/xch03/orders/{id}", orderId)
                .header("X-Active-Organization", ORG_C)
                .header("X-Synthetic-Subject", "lab-verifier-3333")
                .exchange((req, res) -> ResponseEntity.status(res.getStatusCode())
                        .body(new String(res.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)));
        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
    }

    @Test
    void retriedPlacementCreatesOneRecordPerOrder() throws Exception {
        String authz = createAuthorization("LAB-INTAKE-3", "treatment");
        // Two separate placements create two orders (each with its own response record).
        ResponseEntity<String> first = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-3");
        ResponseEntity<String> second = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-3");
        String id1 = readTree(first.getBody()).path("id").asText();
        String id2 = readTree(second.getBody()).path("id").asText();
        assertTrue(!id1.equals(id2));
        assertEquals(1, countResponseRows(ORG_B, id1));
        assertEquals(1, countResponseRows(ORG_B, id2));

        // Same intake insert is idempotent (no duplicate row) when retried for the same order.
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, ORG_A, "clinician");
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT public.intake_exchange_response_order(CAST(? AS uuid), CAST(? AS uuid), ?, ?, ?)")) {
                ps.setString(1, ORG_B);
                ps.setString(2, id1);
                ps.setString(3, "LAB-INTAKE-3");
                ps.setString(4, "b".repeat(64));
                ps.setString(5, "clinician-1111");
                try (ResultSet rs = ps.executeQuery()) {
                    assertTrue(rs.next());
                    assertEquals(false, rs.getBoolean(1));
                }
            }
            connection.commit();
        }
        assertEquals(1, countResponseRows(ORG_B, id1));
    }

    @Test
    void rolledBackPlacementCreatesNoResponseRecord() throws Exception {
        // A failed placement rolls back the whole transaction, so no recipient response record remains.
        String authz = createAuthorization("LAB-INTAKE-4", "treatment");
        String badBody = """
                {"patientId":"%s","encounterRef":"enc-1","orderCode":"LAB-INTAKE-4","priority":"routine",
                 "clinicalQuestion":"q","destinationOrg":"%s","purpose":"WRONG",
                 "authorizationId":"%s","durationMinutes":60,
                 "responsibleClinician":"clinician","workQueue":"lab"}""".formatted(patientId(ORG_A), ORG_B, authz);
        ResponseEntity<String> failed = rest.post().uri("/api/v1/orders")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Active-Organization", ORG_A)
                .header("X-Synthetic-Subject", "clinician-1111")
                .body(badBody)
                .exchange((req, res) -> ResponseEntity.status(res.getStatusCode())
                        .body(new String(res.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)));
        assertTrue(failed.getStatusCode().is4xxClientError());
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, ORG_B, "admin");
            try (PreparedStatement statement = connection.prepareStatement(
                    "SELECT count(*) FROM public.exchange_response_order WHERE order_code = 'LAB-INTAKE-4'")) {
                try (ResultSet result = statement.executeQuery()) {
                    result.next();
                    assertEquals(0, result.getInt(1));
                }
            } finally {
                connection.rollback();
            }
        }
    }

    @Test
    void revokedAuthorizationBlocksRetrieval() throws Exception {
        // A revoked response order blocks retrieval (410) - proves the response record exists
        // and is governed by recipient lifecycle. We create one via normal release then revoke.
        String authz = createAuthorization("LAB-INTAKE-5", "treatment");
        ResponseEntity<String> placed = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-5");
        String orderId = readTree(placed.getBody()).path("id").asText();
        // Read version as recipient.
        ResponseEntity<String> view = rest.get().uri("/api/v1/xch03/orders/{id}", orderId)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "lab-verifier-2222")
                .retrieve().toEntity(String.class);
        int version = readTree(view.getBody()).path("order").path("version").asInt();
        String revokeBody = """
                {"reason":"policy","retentionPolicy":"STANDARD","target":"downstream","channel":"api","eventId":"evt-intake-1"}""";
        ResponseEntity<String> revoked = rest.post().uri("/api/v1/xch03/orders/{id}/revoke", orderId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "clinician-2222")
                .header("If-Match", "\"" + version + "\"")
                .body(revokeBody)
                .retrieve().toEntity(String.class);
        assertEquals(HttpStatus.OK, revoked.getStatusCode());

        ResponseEntity<String> retrieved = rest.get().uri("/api/v1/xch03/orders/{id}/retrieve", orderId)
                .header("X-Active-Organization", ORG_B)
                .header("X-Synthetic-Subject", "lab-verifier-2222")
                .exchange((req, res) -> ResponseEntity.status(res.getStatusCode())
                        .body(new String(res.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)));
        assertEquals(HttpStatus.GONE, retrieved.getStatusCode());
    }

    @Test
    void unknownActorIsRejectedByLedgerTrigger() throws Exception {
        String authz = createAuthorization("LAB-INTAKE-6", "treatment");
        ResponseEntity<String> placed = postOrder(ORG_A, "clinician-1111", patientId(ORG_A), authz, "treatment", "LAB-INTAKE-6");
        String orderId = readTree(placed.getBody()).path("id").asText();

        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, ORG_B, "unknown-subject");
            try (PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.exchange_response_event "
                            + "(organization_id, order_id, order_version, action, from_state, to_state) "
                            + "VALUES (CAST(? AS uuid), CAST(? AS uuid), 1, 'note', 'requested', 'requested')")) {
                ps.setString(1, ORG_B);
                ps.setString(2, orderId);
                java.sql.SQLException error = assertThrows(java.sql.SQLException.class, ps::executeUpdate);
                assertEquals("42501", error.getSQLState());
            } finally {
                connection.rollback();
            }
        }
    }

    private static int countResponseRows(String org, String orderId) throws Exception {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, org, "admin");
            try (PreparedStatement statement = connection.prepareStatement(
                    "SELECT count(*) FROM public.exchange_response_order WHERE id = CAST(? AS uuid)")) {
                statement.setString(1, orderId);
                try (ResultSet result = statement.executeQuery()) {
                    result.next();
                    return result.getInt(1);
                }
            } finally {
                connection.rollback();
            }
        }
    }
}
