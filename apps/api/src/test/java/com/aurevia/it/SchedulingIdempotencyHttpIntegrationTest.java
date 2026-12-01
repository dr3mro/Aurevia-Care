package com.aurevia.it;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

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
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import org.flywaydb.core.Flyway;

/**
 * Proves keyed {@code Idempotency-Key} replay on {@code POST /api/v1/appointments}
 * through the real servlet filter stack and the durable ledger (ARC-03, ARC-04,
 * CommandCatalog entry {@code bookAppointment}).
 *
 * <p>The suite runs against a dedicated PostgreSQL database so the frozen
 * response, the tenant-scoped ledger row and the single appointment insert can
 * be observed directly. Synthetic fixtures only.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_scheduling_idempotency_it")
@ActiveProfiles("synthetic-auth")
@Timeout(240)
class SchedulingIdempotencyHttpIntegrationTest {

    static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_scheduling_idempotency_it";
    static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ZoneId UTC = ZoneId.of("UTC");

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
            statement.execute("DROP DATABASE IF EXISTS aurevia_scheduling_idempotency_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_scheduling_idempotency_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();

        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seedOrganization(statement, ORG_A, "UTC");
            seedOrganization(statement, ORG_B, "UTC");
            seedMember(statement, ORG_A, "reception-a", "reception");
            seedMember(statement, ORG_B, "reception-b", "reception");
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_scheduling_idempotency_it WITH (FORCE)");
        }
    }

    private static void seedOrganization(Statement statement, String org, String timeZone) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin-a'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic " + org.substring(0, 4) + "')");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', 'bootstrap-" + org.substring(0, 4) + "', 'Bootstrap')");
        statement.execute("SET app.actor = 'bootstrap-" + org.substring(0, 4) + "'");
        statement.execute("INSERT INTO public.facility (organization_id, code, name, time_zone) "
                + "VALUES ('" + org + "', 'MAIN', 'Main clinic', '" + timeZone + "')");
        statement.execute("INSERT INTO public.visit_type (organization_id, code, duration_minutes) "
                + "VALUES ('" + org + "', 'NEW', 30)");
        for (String clinician : List.of("DR-A")) {
            statement.execute("INSERT INTO public.scheduling_resource "
                    + "(organization_id, facility_id, kind, code, display_name) "
                    + "SELECT '" + org + "', id, 'clinician', '" + clinician + "', 'Synthetic " + clinician + "' "
                    + "FROM public.facility WHERE code = 'MAIN'");
        }
        for (String room : List.of("ROOM-1")) {
            statement.execute("INSERT INTO public.scheduling_resource "
                    + "(organization_id, facility_id, kind, code, display_name) "
                    + "SELECT '" + org + "', id, 'room', '" + room + "', 'Synthetic " + room + "' "
                    + "FROM public.facility WHERE code = 'MAIN'");
        }
        statement.execute("INSERT INTO public.resource_availability "
                + "(organization_id, resource_id, weekday, start_local, end_local) "
                + "SELECT '" + org + "', r.id, d, TIME '09:00', TIME '17:00' "
                + "FROM public.scheduling_resource r CROSS JOIN generate_series(1, 7) AS d");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', 1, 'MRN-1', 'CLINIC', 'Synthetic Patient', 'synthetic patient', "
                + "'1990-05-20')");
    }

    private static void seedMember(Statement statement, String org, String subject, String role) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + subject + "'");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "')");
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity WHERE subject = '" + subject + "'");
        statement.execute("INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE u.subject = '" + subject + "'");
    }

    private static Instant slot(int daysAhead) {
        return LocalDate.now(UTC).plusDays(daysAhead).atTime(10, 0).atZone(UTC).toInstant();
    }

    private HttpHeaders headers(String subject, String organization, Map<String, String> extra) {
        HttpHeaders h = new HttpHeaders();
        if (subject != null) {
            h.set("X-Synthetic-Subject", subject);
        }
        if (organization != null) {
            h.set("X-Active-Organization", organization);
        }
        h.setContentType(MediaType.APPLICATION_JSON);
        extra.forEach(h::set);
        return h;
    }

    private ResponseEntity<String> send(HttpMethod method, String uri, String body, String subject,
                                        String organization, Map<String, String> extra) {
        HttpHeaders h = headers(subject, organization, extra);
        RestClient.RequestBodySpec spec = rest.method(method).uri(uri)
                .headers(httpHeaders -> httpHeaders.addAll(h));
        RestClient.RequestHeadersSpec<?> headerSpec = body == null ? spec : spec.body(body);
        return headerSpec.retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    private static String patientIdOf(String organization) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, organization, "reception-" + (organization.equals(ORG_A) ? "a" : "b"));
            try (Statement statement = connection.createStatement();
                 ResultSet result = statement.executeQuery(
                         "SELECT id::text FROM public.patient_record WHERE mrn = 'MRN-1'")) {
                assertTrue(result.next(), "seeded patient must exist in " + organization);
                return result.getString(1);
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException("cannot read the synthetic patient", exception);
        }
    }

    private static void bind(Connection connection, String organization, String subject) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(
                "SELECT set_config('app.current_org', CAST(? AS text), true), "
                        + "set_config('app.actor', CAST(? AS text), true)")) {
            statement.setString(1, organization);
            statement.setString(2, subject);
            statement.execute();
        }
    }

    private static String bookingBody(String organization, Instant start) {
        String patient = patientIdOf(organization);
        return "{\"facilityCode\":\"MAIN\",\"patientId\":\"" + patient + "\","
                + "\"visitType\":\"NEW\",\"clinicianCode\":\"DR-A\",\"roomCode\":\"ROOM-1\","
                + "\"startsAt\":\"" + start + "\"}";
    }

    private static long appointmentCount(String organization, Instant start) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            bind(connection, organization, "reception-" + (organization.equals(ORG_A) ? "a" : "b"));
            try (Statement statement = connection.createStatement();
                 ResultSet result = statement.executeQuery(
                         "SELECT count(*) FROM public.appointment "
                                 + "WHERE starts_at = '" + start + "' "
                                 + "AND state IN ('held','booked','checked_in','in_progress')")) {
                assertTrue(result.next());
                return result.getLong(1);
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException("cannot count appointments", exception);
        }
    }

    private static JsonNode json(ResponseEntity<String> response) {
        try {
            return MAPPER.readTree(response.getBody());
        } catch (Exception exception) {
            throw new IllegalStateException("cannot parse " + response.getBody(), exception);
        }
    }

    @Test
    void identicalRetryReplaysFrozenBodyAndDoesNotInsertTwice() {
        Instant start = slot(10);
        String key = "idem-sched-1";
        String body = bookingBody(ORG_A, start);

        ResponseEntity<String> first = send(HttpMethod.POST, "/api/v1/appointments", body,
                "reception-a", ORG_A, Map.of("Idempotency-Key", key));
        assertEquals(HttpStatus.CREATED, first.getStatusCode(), first.getBody());

        ResponseEntity<String> retry = send(HttpMethod.POST, "/api/v1/appointments", body,
                "reception-a", ORG_A, Map.of("Idempotency-Key", key));
        assertEquals(HttpStatus.CREATED, retry.getStatusCode(), retry.getBody());

        JsonNode firstJson = json(first);
        JsonNode retryJson = json(retry);
        assertEquals(firstJson, retryJson, "replayed body must equal the frozen body");

        assertEquals(1, appointmentCount(ORG_A, start),
                "a replayed booking must not insert a second appointment");
    }

    @Test
    void sameKeyWithChangedBodyIsRejectedAndDoesNotRunHandlerAgain() {
        Instant start = slot(11);
        String key = "idem-sched-2";
        String body = bookingBody(ORG_A, start);
        String changed = "{\"facilityCode\":\"MAIN\",\"patientId\":\"" + patientIdOf(ORG_A) + "\","
                + "\"visitType\":\"NEW\",\"clinicianCode\":\"DR-A\",\"roomCode\":\"ROOM-1\","
                + "\"startsAt\":\"" + start + "\",\"overrideReason\":\"changed\"}";

        ResponseEntity<String> first = send(HttpMethod.POST, "/api/v1/appointments", body,
                "reception-a", ORG_A, Map.of("Idempotency-Key", key));
        assertEquals(HttpStatus.CREATED, first.getStatusCode(), first.getBody());

        ResponseEntity<String> conflict = send(HttpMethod.POST, "/api/v1/appointments", changed,
                "reception-a", ORG_A, Map.of("Idempotency-Key", key));
        assertEquals(422, conflict.getStatusCode().value(), conflict.getBody());
        assertTrue(conflict.getBody().contains("IDEMPOTENCY_KEY_REUSED"));

        assertEquals(1, appointmentCount(ORG_A, start),
                "a rejected replay must not create a second appointment");
    }

    @Test
    void peerTenantWithSameKeyCreatesSeparateBooking() {
        Instant start = slot(12);
        String key = "idem-sched-3";
        // ORG_A books first.
        ResponseEntity<String> firstA = send(HttpMethod.POST, "/api/v1/appointments",
                bookingBody(ORG_A, start), "reception-a", ORG_A, Map.of("Idempotency-Key", key));
        assertEquals(HttpStatus.CREATED, firstA.getStatusCode(), firstA.getBody());

        // ORG_B reuses the same key string but in its own tenant scope.
        ResponseEntity<String> firstB = send(HttpMethod.POST, "/api/v1/appointments",
                bookingBody(ORG_B, start), "reception-b", ORG_B, Map.of("Idempotency-Key", key));
        assertEquals(HttpStatus.CREATED, firstB.getStatusCode(), firstB.getBody());

        assertFalse(json(firstA).get("id").asText().equals(json(firstB).get("id").asText()),
                "peer tenant must not replay the other tenant's frozen body");

        assertEquals(1, appointmentCount(ORG_A, start));
        assertEquals(1, appointmentCount(ORG_B, start));
    }

    @Test
    void unkeyedRepeatedBookingStillConflictsOnTheSlot() {
        Instant start = slot(13);
        String body = bookingBody(ORG_A, start);

        ResponseEntity<String> first = send(HttpMethod.POST, "/api/v1/appointments", body,
                "reception-a", ORG_A, Map.of());
        assertEquals(HttpStatus.CREATED, first.getStatusCode(), first.getBody());

        ResponseEntity<String> conflict = send(HttpMethod.POST, "/api/v1/appointments", body,
                "reception-a", ORG_A, Map.of());
        assertEquals(HttpStatus.CONFLICT, conflict.getStatusCode(), conflict.getBody());
        // error code
        assertTrue(conflict.getBody().contains("SLOT_CONFLICT"));
    }
}
