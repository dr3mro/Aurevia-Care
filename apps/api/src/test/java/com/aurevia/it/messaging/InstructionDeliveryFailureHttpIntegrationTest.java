package com.aurevia.it.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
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
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import com.aurevia.messaging.instructions.InstructionNotificationPort;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * MSG-05 HTTP acceptance for a refused delivery boundary. A test-only primary
 * port returns FAILED, so the real controller, service, JDBC store and V104
 * constraint are exercised for the failure outcome. The command still succeeds
 * and leaves a typed delivery_failed fact; the generic notice carries no
 * clinical detail. All fixtures are synthetic.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_instruction_delivery_failure_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class InstructionDeliveryFailureHttpIntegrationTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String UNIT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String CONNECTION = "conn-instruction-delivery-it";
    private static final String SUBJECT = "clinician-a";
    private static final String BASE = "/api/v1/patient-instructions";
    private static final String URL =
            "jdbc:postgresql://127.0.0.1:5432/aurevia_instruction_delivery_failure_it";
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
            statement.execute("DROP DATABASE IF EXISTS aurevia_instruction_delivery_failure_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_instruction_delivery_failure_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG + "'");
            statement.execute("SET app.actor = '" + SUBJECT + "'");
            statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                    + "VALUES ('" + ORG + "', 'Org " + SUBJECT + "')");
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + ORG + "', '" + SUBJECT + "', '" + SUBJECT + "')");
            statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                    + "SELECT '" + ORG + "', id, 'active' FROM public.user_identity WHERE subject = '" + SUBJECT + "'");
            statement.execute("INSERT INTO public.role_assignment "
                    + "(organization_id, membership_id, role_key, granted_by) "
                    + "SELECT '" + ORG + "', m.id, 'clinician', u.id FROM public.membership m "
                    + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                    + "WHERE u.subject = '" + SUBJECT + "'");
            statement.execute("INSERT INTO public.patient_record "
                    + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                    + "VALUES ('" + ORG + "', '" + PATIENT + "', 1, 'MRN-DELIVERY-FAIL', 'CLINIC', "
                    + "'Synthetic Delivery Patient', 'synthetic delivery patient', DATE '1990-05-20')");
            statement.execute("INSERT INTO public.instruction_fact_unit_assignment "
                    + "(organization_id, subject, unit_id) VALUES ('" + ORG + "', '" + SUBJECT + "', '"
                    + UNIT + "')");
            statement.execute("INSERT INTO public.patient_unit_connection "
                    + "(organization_id, patient_id, unit_id, context, context_reference, "
                    + "relationship_id, state, verified_by, verified_at) "
                    + "VALUES ('" + ORG + "', '" + PATIENT + "', '" + UNIT + "', 'order', 'order-a', '"
                    + ORG + "', 'active', '" + SUBJECT + "', now())");
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_instruction_delivery_failure_it WITH (FORCE)");
        }
    }

    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

    /**
     * Keep the delivery boundary deterministic for this class only. The production
     * bean is {@link com.aurevia.messaging.instructions.LocalInstructionNotificationAdapter};
     * this primary test bean replaces it for every method in this class.
     */
    @TestConfiguration
    static class RefusingDelivery {
        /**
         * @return a boundary that refuses every notice without contacting a provider
         */
        @Bean
        @Primary
        InstructionNotificationPort refusingDelivery() {
            return notice -> InstructionNotificationPort.Outcome.FAILED;
        }
    }

    private ResponseEntity<String> request(String method, String uri, String body, String ifMatch) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Synthetic-Subject", SUBJECT);
        headers.set("X-Active-Organization", ORG);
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

    private String view(String threadId) {
        return request("GET", BASE + "/" + threadId, null, null).getBody();
    }

    @Test
    void refusedDeliveryRecordsDeliveryFailedThroughTheHttpEntryPoint() {
        ResponseEntity<String> sent = request("POST", BASE,
                "{\"patientId\":\"" + PATIENT + "\",\"connectionId\":\"" + CONNECTION
                        + "\",\"unitId\":\"" + UNIT + "\",\"templateId\":null,\"kind\":\"COLLECTION\","
                        + "\"title\":\"Fasting\",\"text\":\"Fast before 9am\",\"language\":\"en\","
                        + "\"contextType\":\"ORDER\",\"contextId\":\"order-1\",\"attachmentIds\":[]}",
                null);
        assertEquals(201, sent.getStatusCode().value(), sent.getBody());
        assertEquals("SENT", tree(sent.getBody()).path("state").asText());
        String threadId = field(sent.getBody(), "threadId");
        assertEquals(List.of("SENT", "DISPATCHED", "DELIVERY_FAILED"), types(view(threadId)));
        assertFalse(types(view(threadId)).contains("DELIVERED"));

        JsonNode afterSend = tree(view(threadId));
        assertEquals(1, afterSend.path("facts").get(2).path("revision").asInt());
        assertTrue(afterSend.path("facts").get(2).path("note").isNull(),
                "no failure detail may enter the fact ledger");

        ResponseEntity<String> replaced = request("POST", BASE + "/" + threadId + "/replace",
                "{\"title\":\"Updated\",\"text\":\"New body\",\"language\":\"en\",\"actionDueAt\":null,"
                        + "\"attachmentIds\":[],\"reason\":\"site rescheduled\"}",
                "\"1\"");
        assertEquals(200, replaced.getStatusCode().value(), replaced.getBody());
        assertEquals(2, tree(replaced.getBody()).path("revision").asInt());
        List<String> afterReplace = types(view(threadId));
        assertEquals(List.of("DISPATCHED", "DELIVERY_FAILED"), afterReplace.subList(5, 7));
        assertEquals(2, tree(view(threadId)).path("facts").get(6).path("revision").asInt());

        ResponseEntity<String> withdrawn = request("POST", BASE + "/" + threadId + "/withdraw",
                "{\"reason\":\"cancelled by site\"}", "\"2\"");
        assertEquals(200, withdrawn.getStatusCode().value(), withdrawn.getBody());
        assertEquals("WITHDRAWN", field(withdrawn.getBody(), "state"));
        List<String> afterWithdraw = types(view(threadId));
        assertEquals(List.of("WITHDRAWN", "DELIVERY_FAILED"), afterWithdraw.subList(7, 9));
        assertEquals(9, afterWithdraw.size());
    }
}
