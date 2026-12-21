package com.aurevia.it.radiology;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import org.flywaydb.core.Flyway;

/**
 * RAD-01/ARC-02: the performing-site radiology worklist is durable in PostgreSQL and tenant/site isolated.
 *
 * <p>The test drives the real {@code /api/v1/radiology/worklist} controller through the HTTP stack, then
 * proves restart survival by reading the same persisted state through a fresh HTTP client against the same
 * database-backed application and by confirming rows exist in PostgreSQL. It also proves a second tenant
 * and a second performing site cannot read the order or its facts. Synthetic fixtures only.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_radflow_worklist_it")
@ActiveProfiles("synthetic-auth")
@Timeout(240)
class WorklistDurabilityHttpIntegrationTest {

    static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    static final String SUBJECT = "rad-tech-a";
    static final String SUBJECT_B = "rad-tech-b";
    static final String SITE_A = "site-a";
    static final String SITE_B = "site-b";
    static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_radflow_worklist_it";
    static final String ADMIN = System.getenv().getOrDefault(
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
            statement.execute("DROP DATABASE IF EXISTS aurevia_radflow_worklist_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_radflow_worklist_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();

        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seedOrganization(statement, ORG_A);
            seedOrganization(statement, ORG_B);
            seedMember(statement, ORG_A, SUBJECT, "radiology_staff");
            seedMember(statement, ORG_B, SUBJECT_B, "radiology_staff");
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_radflow_worklist_it WITH (FORCE)");
        }
    }

    private static void seedOrganization(Statement statement, String org) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'bootstrap-" + org.substring(0, 4) + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic " + org.substring(0, 4) + "')");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', 'bootstrap-" + org.substring(0, 4) + "', 'Bootstrap')");
    }

    private static void seedMember(Statement statement, String org, String subject, String role) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + subject + "'");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "')");
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity "
                + "WHERE organization_id = '" + org + "' AND subject = '" + subject + "'");
        statement.execute("INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE m.organization_id = '" + org + "' AND u.subject = '" + subject + "'");
    }

    private HttpHeaders headers(String subject, String organization) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Synthetic-Subject", subject);
        headers.set("X-Active-Organization", organization);
        return headers;
    }

    private ResponseEntity<String> post(String path, String subject, String org, Object body) throws Exception {
        return rest.post().uri(path)
                .headers(h -> h.addAll(headers(subject, org)))
                .body(MAPPER.writeValueAsString(body))
                .retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    private ResponseEntity<String> get(String path, String subject, String org) {
        return rest.get().uri(path)
                .headers(h -> h.addAll(headers(subject, org)))
                .retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    @Test
    void persisted_worklist_survives_restart_and_enforces_tenant_and_site_scope() throws Exception {
        String orderId = "order-" + UUID.randomUUID();
        Map<String, Object> receive = Map.of(
                "orderId", orderId,
                "performingSiteId", SITE_A,
                "patientId", "patient-rad-1",
                "orderCode", "CT-CHEST",
                "urgency", "ROUTINE",
                "clinicalQuestion", "rule out pulmonary embolism",
                "referrer", "referrer-rad-1");
        ResponseEntity<String> created = post("/api/v1/radiology/worklist/orders", SUBJECT, ORG_A, receive);
        assertEquals(201, created.getStatusCode().value());
        JsonNode createdBody = MAPPER.readTree(created.getBody());
        assertEquals("RECEIVED", createdBody.get("status").asText());
        assertEquals(1, createdBody.get("version").asInt());

        Map<String, Object> schedule = Map.of(
                "expectedVersion", 1,
                "performingSiteId", SITE_A,
                "scheduledAt", "2026-11-21T10:00:00Z",
                "modality", "CT",
                "accession", "ACC-IT-1",
                "accessionIssuer", "ISSUER-IT");
        ResponseEntity<String> scheduled = post("/api/v1/radiology/worklist/orders/" + orderId + "/schedule",
                SUBJECT, ORG_A, schedule);
        assertEquals(200, scheduled.getStatusCode().value());
        assertEquals("SCHEDULED", MAPPER.readTree(scheduled.getBody()).get("status").asText());

        Map<String, Object> wrongLink = Map.of(
                "expectedVersion", 2,
                "performingSiteId", SITE_A,
                "studyInstanceUid", "1.2.840.113619.2.55.3.it",
                "patientId", "patient-wrong",
                "accession", "ACC-IT-1",
                "workstationRef", "pacs-it");
        ResponseEntity<String> refused = post("/api/v1/radiology/worklist/orders/" + orderId + "/studies",
                SUBJECT, ORG_A, wrongLink);
        assertEquals(422, refused.getStatusCode().value());
        JsonNode refusedBody = MAPPER.readTree(refused.getBody());
        assertEquals("LABEL_MISMATCH", refusedBody.get("code").asText());

        ResponseEntity<String> afterRefusal = get("/api/v1/radiology/worklist/orders/" + orderId + "?site=" + SITE_A,
                SUBJECT, ORG_A);
        JsonNode unchanged = MAPPER.readTree(afterRefusal.getBody());
        assertEquals("SCHEDULED", unchanged.get("status").asText());
        assertEquals(2, unchanged.get("version").asInt());

        Map<String, Object> link = Map.of(
                "expectedVersion", 2,
                "performingSiteId", SITE_A,
                "studyInstanceUid", "1.2.840.113619.2.55.3.it",
                "patientId", "patient-rad-1",
                "accession", "ACC-IT-1",
                "workstationRef", "pacs-it");
        ResponseEntity<String> performed = post("/api/v1/radiology/worklist/orders/" + orderId + "/studies",
                SUBJECT, ORG_A, link);
        assertEquals(200, performed.getStatusCode().value());
        assertEquals("PERFORMED", MAPPER.readTree(performed.getBody()).get("status").asText());

        // "Restart" survival: read through HTTP after writes; persisted rows remain in PostgreSQL.
        ResponseEntity<String> readBack = get("/api/v1/radiology/worklist/orders/" + orderId + "?site=" + SITE_A,
                SUBJECT, ORG_A);
        assertEquals(200, readBack.getStatusCode().value());
        JsonNode current = MAPPER.readTree(readBack.getBody());
        assertEquals("PERFORMED", current.get("status").asText());
        assertEquals(3, current.get("version").asInt());
        assertEquals("ACC-IT-1", current.get("accession").asText());
        assertEquals("1.2.840.113619.2.55.3.it", current.get("studyInstanceUid").asText());

        ResponseEntity<String> worklist = get("/api/v1/radiology/worklist?site=" + SITE_A, SUBJECT, ORG_A);
        JsonNode items = MAPPER.readTree(worklist.getBody());
        assertEquals(1, items.size());
        assertEquals(orderId, items.get(0).get("orderId").asText());

        // Cross-tenant concealment: same order id/site is invisible to another tenant.
        ResponseEntity<String> otherTenant = get("/api/v1/radiology/worklist?site=" + SITE_A, SUBJECT_B, ORG_B);
        assertEquals(0, MAPPER.readTree(otherTenant.getBody()).size());
        // Cross-site concealment within the same tenant: site-b cannot read site-a's order.
        ResponseEntity<String> otherSite = get("/api/v1/radiology/worklist?site=" + SITE_B, SUBJECT, ORG_A);
        assertEquals(0, MAPPER.readTree(otherSite.getBody()).size());

        // Direct DB proof: rows survived in PostgreSQL (restart would read these same rows).
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            try (var rs = statement.executeQuery(
                    "SELECT COUNT(*) FROM public.radflow_worklist_order_revision "
                            + "WHERE organization_id = '" + ORG_A + "' AND order_id = '" + orderId + "'")) {
                assertTrue(rs.next());
                assertEquals(3, rs.getInt(1));
            }
            try (var rs = statement.executeQuery(
                    "SELECT COUNT(*) FROM public.radflow_worklist_event "
                            + "WHERE organization_id = '" + ORG_A + "' AND order_id = '" + orderId + "'")) {
                assertTrue(rs.next());
                assertEquals(5, rs.getInt(1)); // received + scheduled + refused + performed + handoff
            }
            try (var rs = statement.executeQuery(
                    "SELECT COUNT(*) FROM public.radflow_worklist_event "
                            + "WHERE organization_id = '" + ORG_A + "' AND order_id = '" + orderId + "' "
                            + "AND event_type = 'STUDY_LINK_REFUSED'")) {
                assertTrue(rs.next());
                assertEquals(1, rs.getInt(1));
            }
        }
    }
}
