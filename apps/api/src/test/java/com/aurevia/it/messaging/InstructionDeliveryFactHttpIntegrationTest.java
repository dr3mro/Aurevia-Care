package com.aurevia.it.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * MSG-05 HTTP acceptance for durable instruction delivery facts over the real
 * controller, service and forced-RLS JDBC store. Every request carries only a
 * synthetic subject and an explicitly selected active organization. The fact
 * trail is read back through the HTTP GET route and again through a fresh
 * database connection, and a peer tenant with identical local identifiers is
 * refused. All fixtures are synthetic.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_instruction_delivery_http_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class InstructionDeliveryFactHttpIntegrationTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String UNIT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String CONNECTION = "conn-instruction-delivery-it";
    private static final String SUBJECT_A = "clinician-a";
    private static final String SUBJECT_B = "clinician-b";
    private static final String BASE = "/api/v1/patient-instructions";
    private static final String URL =
            "jdbc:postgresql://127.0.0.1:5432/aurevia_instruction_delivery_http_it";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private RestClient rest;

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
            statement.execute("DROP DATABASE IF EXISTS aurevia_instruction_delivery_http_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_instruction_delivery_http_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seedTenant(statement, ORG_A, SUBJECT_A, "order-a");
            seedTenant(statement, ORG_B, SUBJECT_B, "order-b");
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_instruction_delivery_http_it WITH (FORCE)");
        }
    }

    private static void seedTenant(Statement statement, String org, String subject, String reference)
            throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + subject + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Org " + subject + "')");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "')");
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity WHERE subject = '" + subject + "'");
        statement.execute("INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, 'clinician', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE u.subject = '" + subject + "'");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', '" + PATIENT + "', 1, 'MRN-DELIVERY-HTTP', 'CLINIC', "
                + "'Synthetic Delivery Patient', 'synthetic delivery patient', DATE '1990-05-20')");
        statement.execute("INSERT INTO public.instruction_fact_unit_assignment "
                + "(organization_id, subject, unit_id) VALUES ('" + org + "', '" + subject + "', '"
                + UNIT + "')");
        statement.execute("INSERT INTO public.patient_unit_connection "
                + "(organization_id, patient_id, unit_id, context, context_reference, "
                + "relationship_id, state, verified_by, verified_at) "
                + "VALUES ('" + org + "', '" + PATIENT + "', '" + UNIT + "', 'order', '"
                + reference + "', '" + org + "', 'active', '" + subject + "', now())");
    }

    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

    private ResponseEntity<String> request(String method, String uri, String body,
                                           String subject, String org, String ifMatch) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Synthetic-Subject", subject);
        headers.set("X-Active-Organization", org);
        if (ifMatch != null) {
            headers.set("If-Match", ifMatch);
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        RestClient.RequestBodySpec spec = rest.method(HttpMethod.valueOf(method))
                .uri(uri).headers(http -> http.addAll(headers));
        return (body == null ? spec : spec.body(body))
                .retrieve().onStatus(status -> true, (req, response) -> { }).toEntity(String.class);
    }

    private static JsonNode tree(String json) {
        try {
            return MAPPER.readTree(json);
        } catch (Exception exception) {
            throw new IllegalStateException("cannot parse instruction response", exception);
        }
    }

    private static String field(String json, String key) {
        String needle = "\"" + key + "\":";
        int start = json.indexOf(needle);
        if (start < 0) {
            return "";
        }
        int from = start + needle.length();
        if (json.charAt(from) == '"') {
            from++;
        }
        return json.substring(from, json.indexOf('"', from));
    }

    private static List<String> types(String json) {
        List<String> result = new ArrayList<>();
        for (JsonNode fact : tree(json).path("facts")) {
            result.add(fact.path("type").asText());
        }
        return result;
    }

    private static String sendBody() {
        return "{\"patientId\":\"" + PATIENT + "\",\"connectionId\":\"" + CONNECTION
                + "\",\"unitId\":\"" + UNIT + "\",\"templateId\":null,\"kind\":\"COLLECTION\","
                + "\"title\":\"Fasting\",\"text\":\"Fast before 9am\",\"language\":\"en\","
                + "\"contextType\":\"ORDER\",\"contextId\":\"order-1\",\"attachmentIds\":[]}";
    }

    private String view(String threadId, String subject, String org) {
        return request("GET", BASE + "/" + threadId, null, subject, org, null).getBody();
    }

    @Test
    void sendReplaceWithdrawAppendDurableDeliveryFactsInOrder() {
        ResponseEntity<String> sent = request("POST", BASE, sendBody(), SUBJECT_A, ORG_A, null);
        assertEquals(201, sent.getStatusCode().value(), sent.getBody());
        String threadId = field(sent.getBody(), "threadId");
        assertFalse(threadId.isEmpty(), sent.getBody());
        assertEquals(List.of("SENT", "DISPATCHED", "DELIVERED"), types(view(threadId, SUBJECT_A, ORG_A)));

        ResponseEntity<String> replaced = request("POST", BASE + "/" + threadId + "/replace",
                "{\"title\":\"Updated\",\"text\":\"New body\",\"language\":\"en\",\"actionDueAt\":null,"
                        + "\"attachmentIds\":[],\"reason\":\"site rescheduled\"}",
                SUBJECT_A, ORG_A, "\"1\"");
        assertEquals(200, replaced.getStatusCode().value(), replaced.getBody());
        assertEquals(2, tree(replaced.getBody()).path("revision").asInt());
        JsonNode afterReplace = tree(view(threadId, SUBJECT_A, ORG_A));
        assertEquals(List.of("SENT", "DISPATCHED", "DELIVERED", "REPLACED", "SUPERSEDED",
                "DISPATCHED", "DELIVERED"), types(afterReplace.toString()));
        assertEquals("DELIVERED", afterReplace.path("facts").get(6).path("type").asText());
        assertEquals(2, afterReplace.path("facts").get(6).path("revision").asInt());

        ResponseEntity<String> withdrawn = request("POST", BASE + "/" + threadId + "/withdraw",
                "{\"reason\":\"cancelled by site\"}", SUBJECT_A, ORG_A, "\"2\"");
        assertEquals(200, withdrawn.getStatusCode().value(), withdrawn.getBody());
        assertEquals("WITHDRAWN", field(withdrawn.getBody(), "state"));
        List<String> all = types(view(threadId, SUBJECT_A, ORG_A));
        assertEquals(9, all.size());
        assertEquals(List.of("WITHDRAWN", "DELIVERED"), all.subList(7, 9));
        assertFalse(all.contains("DELIVERY_FAILED"));
    }

    @Test
    void peerTenantCannotSeeDeliveryFacts() throws Exception {
        ResponseEntity<String> sent = request("POST", BASE, sendBody(), SUBJECT_A, ORG_A, null);
        assertEquals(201, sent.getStatusCode().value(), sent.getBody());
        String threadId = field(sent.getBody(), "threadId");

        ResponseEntity<String> peerView = request("GET", BASE + "/" + threadId,
                null, SUBJECT_B, ORG_B, null);
        assertEquals(404, peerView.getStatusCode().value(), peerView.getBody());
        assertTrue(peerView.getBody().contains("\"code\":\"NOT_FOUND\""), peerView.getBody());
        ResponseEntity<String> peerList = request("POST", BASE + "/search",
                "{\"patientId\":\"" + PATIENT + "\"}", SUBJECT_B, ORG_B, null);
        assertEquals(200, peerList.getStatusCode().value(), peerList.getBody());
        assertTrue(tree(peerList.getBody()).isEmpty(), peerList.getBody());

        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_B + "'");
            try (ResultSet rows = statement.executeQuery(
                    "SELECT count(*) FROM public.instruction_fact WHERE thread_id = '" + threadId + "'")) {
                assertTrue(rows.next());
                assertEquals(0, rows.getInt(1), "the peer tenant wrote no fact");
            }
        }
        assertTrue(types(view(threadId, SUBJECT_A, ORG_A)).contains("DELIVERED"));
    }

    @Test
    void deliveryFactsSurviveFreshConnectionReload() throws Exception {
        ResponseEntity<String> sent = request("POST", BASE, sendBody(), SUBJECT_A, ORG_A, null);
        assertEquals(201, sent.getStatusCode().value(), sent.getBody());
        String threadId = field(sent.getBody(), "threadId");
        request("POST", BASE + "/" + threadId + "/withdraw",
                "{\"reason\":\"cancelled by site\"}", SUBJECT_A, ORG_A, "\"1\"");

        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            try (ResultSet rows = statement.executeQuery(
                    "SELECT type, revision FROM public.instruction_fact WHERE thread_id = '"
                            + threadId + "' ORDER BY seq")) {
                List<String> actualTypes = new ArrayList<>();
                List<Integer> actualRevisions = new ArrayList<>();
                while (rows.next()) {
                    actualTypes.add(rows.getString("type"));
                    actualRevisions.add(rows.getInt("revision"));
                }
                assertEquals(List.of("sent", "dispatched", "delivered", "withdrawn", "delivered"),
                        actualTypes);
                assertEquals(List.of(1, 1, 1, 1, 1), actualRevisions);
            }
        }
    }
}
