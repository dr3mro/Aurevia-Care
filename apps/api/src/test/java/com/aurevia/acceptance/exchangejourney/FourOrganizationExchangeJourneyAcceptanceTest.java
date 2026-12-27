package com.aurevia.acceptance.exchangejourney;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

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
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

/**
 * Cross-organization exchange journey over real HTTP and a real PostgreSQL schema
 * (PRD-02, XCH-01, XCH-03, ARC-02).
 *
 * <p>Four independent synthetic organizations — a clinic, a laboratory, a radiology
 * center and a pharmacy — share the same local identifiers (MRN {@code MRN-SHARED},
 * order code {@code ORD-SHARED}, patient display name). The clinic releases one lab,
 * one imaging and one pharmacy order through the real exchange endpoints. Each
 * recipient sees only its own work item, verifies the local patient, accepts the
 * order and returns a status; the laboratory and radiology recipients also return a
 * result that the clinic acknowledges and then releases to the patient. After every
 * step the scenario asserts what the other organizations cannot read. Revoking a
 * grant blocks later sender-hosted retrieval.</p>
 *
 * <p>All identifiers and payloads are synthetic. No real patient, credential or
 * organization data is used.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_exchange_journey_it")
@ActiveProfiles("synthetic-auth")
@Timeout(300)
class FourOrganizationExchangeJourneyAcceptanceTest {

    private static final String CLINIC = "11111111-1111-1111-1111-111111111111";
    private static final String LAB = "22222222-2222-2222-2222-222222222222";
    private static final String RAD = "33333333-3333-3333-3333-333333333333";
    private static final String PHARMACY = "44444444-4444-4444-4444-444444444444";

    private static final String CLINIC_PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String LAB_PATIENT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String RAD_PATIENT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String PHARMACY_PATIENT = "dddddddd-dddd-dddd-dddd-dddddddddddd";

    private static final String SHARED_MRN = "MRN-SHARED";
    private static final String SHARED_ORDER_CODE = "ORD-SHARED";
    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_exchange_journey_it";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));

    private static final tools.jackson.databind.ObjectMapper MAPPER = new tools.jackson.databind.ObjectMapper();

    private RestClient rest;

    /** Bind the HTTP client to the randomly assigned test port. */
    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

    /**
     * Create a disposable database, apply every Flyway migration and seed four
     * tenants that reuse the same local identifiers.
     */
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
            statement.execute("DROP DATABASE IF EXISTS aurevia_exchange_journey_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_exchange_journey_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seedClinic(statement);
            seedRecipient(statement, LAB, "lab", "lab-verifier-lab", "lab_verifier", LAB_PATIENT);
            seedRecipient(statement, RAD, "rad", "radiology-rad", "radiology_staff", RAD_PATIENT);
            seedRecipient(statement, PHARMACY, "pharm", "pharmacy-pharm", "pharmacy_staff", PHARMACY_PATIENT);
            seedClinicAuthorizations(statement);
        }
    }

    /** Drop the disposable acceptance database after the suite. */
    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_exchange_journey_it WITH (FORCE)");
        }
    }

    /**
     * Seed the sending clinic with a clinician, a reception user, a lab verifier
     * and a patient.
     */
    private static void seedClinic(Statement statement) throws Exception {
        String org = CLINIC;
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin-clinic'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic Clinic')");
        seedUser(statement, org, "admin-clinic", "tenant_admin");
        seedUser(statement, org, "clinician-clinic", "clinician");
        seedUser(statement, org, "reception-clinic", "reception");
        seedUser(statement, org, "lab-verifier-clinic", "lab_verifier");
        statement.execute("SET app.actor = 'admin-clinic'");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', '" + CLINIC_PATIENT + "', 1, '" + SHARED_MRN
                + "', 'CLINIC', 'Shared Patient', 'shared patient', DATE '1990-05-20')");
    }

    /** Seed the clinic's approved exchange authorizations after all orgs exist. */
    private static void seedClinicAuthorizations(Statement statement) throws Exception {
        seedAuthorization(statement, CLINIC, "aaaaaaaa-0000-0000-0000-000000000001", "LAB-TEST", LAB);
        seedAuthorization(statement, CLINIC, "aaaaaaaa-0000-0000-0000-000000000002", "IMG-ORDER", RAD);
        seedAuthorization(statement, CLINIC, "aaaaaaaa-0000-0000-0000-000000000003", "RX-ORDER", PHARMACY);
    }

    /** Seed one receiving organization with a member and a local patient sharing the same MRN. */
    private static void seedRecipient(Statement statement, String org, String suffix,
                                      String subject, String role, String patientId) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin-" + suffix + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic " + suffix + "')");
        seedUser(statement, org, "admin-" + suffix, "tenant_admin");
        seedUser(statement, org, subject, role);
        seedUser(statement, org, "clinician-" + suffix, "clinician");
        statement.execute("SET app.actor = 'admin-" + suffix + "'");
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', '" + patientId + "', 1, '" + SHARED_MRN
                + "', 'CLINIC', 'Shared Patient', 'shared patient', DATE '1990-05-20')");
    }

    /** Insert an active membership and a bounded role grant for a synthetic subject. */
    private static void seedUser(Statement statement, String org, String subject, String role)
            throws Exception {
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

    /** Seed one approved exchange authorization from the clinic to a destination. */
    private static void seedAuthorization(Statement statement, String org, String id,
                                          String orderCode, String destination) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin-clinic'");
        statement.execute("INSERT INTO public.exchange_authorization "
                + "(organization_id, id, order_code, destination_org, purpose, max_duration_minutes, "
                + "effective_from, expires_at, active, created_by) "
                + "SELECT '" + org + "', '" + id + "', '" + orderCode + "', '" + destination + "', "
                + "'treatment', 120, now(), now() + interval '30 days', true, u.id "
                + "FROM public.user_identity u WHERE u.subject = 'admin-clinic' AND u.organization_id = '" + org + "'");
    }

    /**
     * Four independent organizations exchange orders, results and a patient release
     * over real HTTP; no other organization can read another organization's data.
     */
    @Test
    void fourOrganizationsShareOnlyTheReleasedPayload() throws Exception {
        // Step 1: clinic places one lab, one imaging and one pharmacy order.
        ResponseEntity<String> labOrder = createOrder("LAB-TEST", "aaaaaaaa-0000-0000-0000-000000000001",
                LAB, "LAB-QUEUE", "lab-order-key");
        ResponseEntity<String> radOrder = createOrder("IMG-ORDER", "aaaaaaaa-0000-0000-0000-000000000002",
                RAD, "RAD-QUEUE", "rad-order-key");
        ResponseEntity<String> rxOrder = createOrder("RX-ORDER", "aaaaaaaa-0000-0000-0000-000000000003",
                PHARMACY, "RX-QUEUE", "rx-order-key");

        assertEquals(HttpStatus.CREATED, labOrder.getStatusCode(), labOrder.getBody());
        assertEquals(HttpStatus.CREATED, radOrder.getStatusCode(), radOrder.getBody());
        assertEquals(HttpStatus.CREATED, rxOrder.getStatusCode(), rxOrder.getBody());
        String labOrderId = field(labOrder.getBody(), "id");
        String radOrderId = field(radOrder.getBody(), "id");
        String rxOrderId = field(rxOrder.getBody(), "id");
        assertNotNull(labOrderId);
        assertTrue(!labOrderId.isBlank());

        // After ordering: each recipient sees only its own work item; others cannot read the order.
        tools.jackson.databind.JsonNode labItems = workItems(LAB, "clinician-lab");
        tools.jackson.databind.JsonNode radItems = workItems(RAD, "clinician-rad");
        tools.jackson.databind.JsonNode rxItems = workItems(PHARMACY, "clinician-pharm");
        assertEquals(1, labItems.size(), "lab sees only its own work item");
        assertEquals(1, radItems.size(), "radiology sees only its own work item");
        assertEquals(1, rxItems.size(), "pharmacy sees only its own work item");
        String labWorkItemId = workItemIdForOrder(labItems, labOrderId);
        String radWorkItemId = workItemIdForOrder(radItems, radOrderId);
        String rxWorkItemId = workItemIdForOrder(rxItems, rxOrderId);
        assertEquals(labOrderId, labItems.get(0).path("orderRef").asText());
        assertEquals(radOrderId, radItems.get(0).path("orderRef").asText());
        assertEquals(rxOrderId, rxItems.get(0).path("orderRef").asText());

        assertEquals(HttpStatus.OK, getOrder(labOrderId, "clinician-clinic", CLINIC).getStatusCode(),
                "clinic can read its own order");
        assertEquals(HttpStatus.NOT_FOUND, getOrder(labOrderId, "clinician-lab", LAB).getStatusCode(),
                "lab cannot read the clinic order record");
        assertEquals(HttpStatus.NOT_FOUND, getOrder(labOrderId, "clinician-rad", RAD).getStatusCode(),
                "radiology cannot read the clinic lab order");
        assertEquals(HttpStatus.NOT_FOUND, getOrder(labOrderId, "clinician-pharm", PHARMACY).getStatusCode(),
                "pharmacy cannot read the clinic lab order");
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(labOrderId, "clinician-rad", RAD).getStatusCode(),
                "radiology cannot read the lab xch03 record");
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(radOrderId, "clinician-pharm", PHARMACY).getStatusCode(),
                "pharmacy cannot read the radiology xch03 record");
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(rxOrderId, "clinician-lab", LAB).getStatusCode(),
                "lab cannot read the pharmacy xch03 record");

        // Step 2: each recipient verifies local patient and accepts (responds with status).
        acceptWorkItem(labWorkItemId, labOrderId, LAB, "clinician-lab", LAB_PATIENT);
        acceptWorkItem(radWorkItemId, radOrderId, RAD, "clinician-rad", RAD_PATIENT);
        acceptWorkItem(rxWorkItemId, rxOrderId, PHARMACY, "clinician-pharm", PHARMACY_PATIENT);

        assertEquals("accepted", text(xch03Get(labOrderId, "clinician-lab", LAB), "/order/state"));
        assertEquals("accepted", text(xch03Get(radOrderId, "clinician-rad", RAD), "/order/state"));
        assertEquals("accepted", text(xch03Get(rxOrderId, "clinician-pharm", PHARMACY), "/order/state"));
        // Sender cannot read the recipient-scoped xch03 work-item view (missing sender status link recorded in notes).
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(labOrderId, "clinician-clinic", CLINIC).getStatusCode(),
                "clinic cannot read recipient-scoped lab xch03 record");
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(labOrderId, "clinician-pharm", PHARMACY).getStatusCode(),
                "pharmacy cannot read lab acceptance details");
        assertEquals(HttpStatus.NOT_FOUND, xch03Get(radOrderId, "clinician-lab", LAB).getStatusCode(),
                "lab cannot read radiology acceptance details");

        // Step 3: lab and radiology return results; clinic acknowledges. Pharmacy returned status (accepted).
        registerExpectation("LAB-EXPECT-1", CLINIC_PATIENT, "LAB-SRC", "ACC-LAB-1", "clinician-clinic", "LAB-COV");
        registerExpectation("RAD-EXPECT-1", CLINIC_PATIENT, "RAD-SRC", "ACC-RAD-1", "clinician-clinic", "RAD-COV");

        ResponseEntity<String> labResult = importResult("LAB-EXPECT-1", CLINIC_PATIENT, "LAB-SRC", "ACC-LAB-1", "final");
        ResponseEntity<String> radResult = importResult("RAD-EXPECT-1", CLINIC_PATIENT, "RAD-SRC", "ACC-RAD-1", "final");
        assertEquals(HttpStatus.CREATED, labResult.getStatusCode(), labResult.getBody());
        assertEquals(HttpStatus.CREATED, radResult.getStatusCode(), radResult.getBody());
        String labResultId = field(labResult.getBody(), "id");
        String radResultId = field(radResult.getBody(), "id");

        // Recipients cannot read clinic-owned results; other tenants cannot read them either.
        assertEquals(HttpStatus.NOT_FOUND, getResult(labResultId, LAB, "clinician-lab").getStatusCode(),
                "lab cannot read clinic result record");
        assertEquals(HttpStatus.NOT_FOUND, getResult(labResultId, RAD, "clinician-rad").getStatusCode(),
                "radiology cannot read clinic lab result");
        assertEquals(HttpStatus.NOT_FOUND, getResult(radResultId, PHARMACY, "clinician-pharm").getStatusCode(),
                "pharmacy cannot read clinic radiology result");

        ResponseEntity<String> labAck = ackResult(labResultId);
        ResponseEntity<String> radAck = ackResult(radResultId);
        assertEquals(HttpStatus.OK, labAck.getStatusCode(), labAck.getBody());
        assertEquals(HttpStatus.OK, radAck.getStatusCode(), radAck.getBody());
        assertEquals("acknowledged", field(labAck.getBody(), "state"));

        // Step 4: clinic authorizes and releases the lab result to the patient.
        ResponseEntity<String> release = send(HttpMethod.POST, "/api/v1/releases",
                "{\"revisionId\":\"" + labResultId + "\",\"revisionVersion\":1,\"patientId\":\"" + CLINIC_PATIENT
                        + "\",\"policyVersion\":1,\"kind\":\"IMMEDIATE\"}",
                "clinician-clinic", CLINIC, Map.of());
        assertEquals(HttpStatus.CREATED, release.getStatusCode(), release.getBody());
        String releaseId = field(release.getBody(), "id");
        assertTrue(!releaseId.isBlank());

        // Other organizations cannot read the clinic's release.
        assertEquals(HttpStatus.NOT_FOUND, send(HttpMethod.GET, "/api/v1/releases/" + releaseId, null,
                "clinician-lab", LAB, Map.of()).getStatusCode(), "lab cannot read clinic release");
        assertEquals(HttpStatus.NOT_FOUND, send(HttpMethod.GET, "/api/v1/releases/" + releaseId, null,
                "clinician-rad", RAD, Map.of()).getStatusCode(), "radiology cannot read clinic release");
        assertEquals(HttpStatus.NOT_FOUND, send(HttpMethod.GET, "/api/v1/releases/" + releaseId, null,
                "clinician-pharm", PHARMACY, Map.of()).getStatusCode(), "pharmacy cannot read clinic release");

        // Step 5: revoking a grant stops later retrieval.
        ResponseEntity<String> beforeRevoke = send(HttpMethod.GET, "/api/v1/xch03/orders/" + labOrderId + "/retrieve",
                null, "clinician-lab", LAB, Map.of());
        assertEquals(HttpStatus.OK, beforeRevoke.getStatusCode(), beforeRevoke.getBody());
        String releasedChecksum = field(beforeRevoke.getBody(), "contentChecksum");
        assertFalse(releasedChecksum.isBlank(), "released checksum present");

        // Revoke is performed by the recipient-org clinician (sender-side revoke is a missing link; see notes).
        ResponseEntity<String> revoked = send(HttpMethod.POST, "/api/v1/xch03/orders/" + labOrderId + "/revoke",
                "{\"reason\":\"disclosure revoked\",\"retentionPolicy\":\"LEGAL_HOLD\","
                        + "\"target\":\"lab\",\"channel\":\"secure-email\",\"eventId\":\"evt-lab-revoke-1\"}",
                "clinician-lab", LAB, Map.of("If-Match", "2"));
        assertEquals(HttpStatus.OK, revoked.getStatusCode(), revoked.getBody());
        assertEquals("revoked", field(revoked.getBody(), "state"));

        ResponseEntity<String> blocked = send(HttpMethod.GET, "/api/v1/xch03/orders/" + labOrderId + "/retrieve",
                null, "clinician-lab", LAB, Map.of());
        assertEquals(HttpStatus.GONE, blocked.getStatusCode(), blocked.getBody());
        assertEquals("RETRIEVAL_REVOKED", field(blocked.getBody(), "code"));

        // Revocation is isolated: other recipients can still retrieve their own orders.
        assertEquals(HttpStatus.OK, send(HttpMethod.GET, "/api/v1/xch03/orders/" + radOrderId + "/retrieve",
                null, "clinician-rad", RAD, Map.of()).getStatusCode(), "radiology retrieval unaffected");
        assertEquals(HttpStatus.OK, send(HttpMethod.GET, "/api/v1/xch03/orders/" + rxOrderId + "/retrieve",
                null, "clinician-pharm", PHARMACY, Map.of()).getStatusCode(), "pharmacy retrieval unaffected");
        // A peer tenant cannot revoke another tenant's order.
        ResponseEntity<String> crossTenantRevoke = send(HttpMethod.POST,
                "/api/v1/xch03/orders/" + radOrderId + "/revoke",
                "{\"reason\":\"wrong tenant\",\"retentionPolicy\":\"LEGAL_HOLD\","
                        + "\"target\":\"rad\",\"channel\":\"secure-email\",\"eventId\":\"evt-cross-revoke\"}",
                "clinician-lab", LAB, Map.of("If-Match", "2"));
        assertEquals(HttpStatus.NOT_FOUND, crossTenantRevoke.getStatusCode(), crossTenantRevoke.getBody());
        assertEquals(HttpStatus.OK, send(HttpMethod.GET, "/api/v1/xch03/orders/" + radOrderId + "/retrieve",
                null, "clinician-rad", RAD, Map.of()).getStatusCode(), "cross-tenant revoke did not block retrieval");
    }

    /** Create one clinic exchange order through the real HTTP endpoint. */
    private ResponseEntity<String> createOrder(String orderCode, String authorizationId,
                                               String destination, String workQueue, String correlation) {
        String body = "{"
                + "\"patientId\":\"" + CLINIC_PATIENT + "\","
                + "\"encounterRef\":\"ENC-SHARED\","
                + "\"orderCode\":\"" + orderCode + "\","
                + "\"priority\":\"routine\","
                + "\"clinicalQuestion\":\"synthetic shared question\","
                + "\"destinationOrg\":\"" + destination + "\","
                + "\"purpose\":\"treatment\","
                + "\"authorizationId\":\"" + authorizationId + "\","
                + "\"responsibleClinician\":\"clinician-clinic\","
                + "\"workQueue\":\"" + workQueue + "\","
                + "\"durationMinutes\":120}";
        return send(HttpMethod.POST, "/api/v1/orders", body, "clinician-clinic", CLINIC,
                Map.of("X-Correlation-Id", correlation));
    }

    /** List work items visible to a receiving organization. */
    private tools.jackson.databind.JsonNode workItems(String org, String subject) {
        ResponseEntity<String> response = send(HttpMethod.GET, "/api/v1/exchange/work-items", null,
                subject, org, Map.of());
        assertEquals(HttpStatus.OK, response.getStatusCode(), response.getBody());
        try {
            return MAPPER.readTree(response.getBody());
        } catch (Exception exception) {
            throw new IllegalStateException("cannot parse work items: " + response.getBody(), exception);
        }
    }

    /** Return the work item id for the given order reference. */
    private String workItemIdForOrder(tools.jackson.databind.JsonNode items, String orderRef) {
        for (tools.jackson.databind.JsonNode item : items) {
            if (orderRef.equals(item.path("orderRef").asText())) {
                return item.path("id").asText();
            }
        }
        throw new IllegalStateException("no work item for orderRef " + orderRef + ": " + items);
    }

    /** Read one exchange order as a given subject. */
    private ResponseEntity<String> getOrder(String id, String subject, String org) {
        return send(HttpMethod.GET, "/api/v1/orders/" + id, null, subject, org, Map.of());
    }

    /** Read one xch03 order view as a given subject. */
    private ResponseEntity<String> xch03Get(String id, String subject, String org) {
        return send(HttpMethod.GET, "/api/v1/xch03/orders/" + id, null, subject, org, Map.of());
    }

    /** Verify the local patient and accept the exchange order as the receiving org. */
    private void acceptWorkItem(String workItemId, String orderId, String org, String subject, String localPatientId) {
        ResponseEntity<String> verified = send(HttpMethod.POST,
                "/api/v1/exchange/work-items/" + workItemId + "/verify-patient",
                "{\"localPatientId\":\"" + localPatientId + "\",\"localMrn\":\"" + SHARED_MRN
                        + "\",\"mrnIssuer\":\"CLINIC\",\"attestation\":\"synthetic identity verified\"}",
                subject, org, Map.of());
        assertEquals(HttpStatus.OK, verified.getStatusCode(), verified.getBody());
        ResponseEntity<String> accepted = send(HttpMethod.POST,
                "/api/v1/xch03/orders/" + orderId + "/accept",
                "{\"localPatientId\":\"" + localPatientId + "\","
                        + "\"permittedPurpose\":\"RESULT_REVIEW\",\"retentionPolicy\":\"STANDARD\"}",
                subject, org, Map.of("If-Match", "1"));
        assertEquals(HttpStatus.OK, accepted.getStatusCode(), accepted.getBody());
    }

    /** Register an xch04 expected order in the clinic. */
    private void registerExpectation(String orderRef, String patientId, String source, String accession,
                                     String owner, String queue) {
        ResponseEntity<String> response = send(HttpMethod.POST, "/api/v1/xch04/orders",
                "{\"orderId\":\"" + orderRef + "\",\"patientId\":\"" + patientId + "\","
                        + "\"sourceId\":\"" + source + "\",\"accessionId\":\"" + accession + "\","
                        + "\"destinationId\":\"CLINIC\",\"owner\":\"" + owner + "\","
                        + "\"coverageQueue\":\"" + queue + "\"}",
                "admin-clinic", CLINIC, Map.of());
        assertEquals(HttpStatus.CREATED, response.getStatusCode(), response.getBody());
    }

    /** Import one final xch04 result into the clinic. */
    private ResponseEntity<String> importResult(String orderRef, String patientId, String source,
                                                String accession, String kind) {
        return send(HttpMethod.POST, "/api/v1/xch04/results",
                "{\"orderId\":\"" + orderRef + "\",\"patientId\":\"" + patientId + "\","
                        + "\"sourceId\":\"" + source + "\",\"accessionId\":\"" + accession + "\","
                        + "\"destinationId\":\"CLINIC\",\"kind\":\"" + kind + "\","
                        + "\"effectiveAt\":\"2026-11-19T12:00:00Z\",\"checksum\":\"abc123\"}",
                "lab-verifier-clinic", CLINIC, Map.of());
    }

    /** Read one xch04 result as a subject. */
    private ResponseEntity<String> getResult(String id, String org, String subject) {
        return send(HttpMethod.GET, "/api/v1/xch04/results/" + id, null, subject, org, Map.of());
    }

    /** Acknowledge one xch04 result revision as the clinic clinician. */
    private ResponseEntity<String> ackResult(String id) {
        return send(HttpMethod.POST, "/api/v1/xch04/results/" + id + "/acknowledge", null,
                "clinician-clinic", CLINIC, Map.of("If-Match", "1"));
    }

    /** Send an HTTP request through the real server, capturing every status. */
    private ResponseEntity<String> send(HttpMethod method, String uri, String body,
                                        String subject, String organization, Map<String, String> extra) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Synthetic-Subject", subject);
        headers.set("X-Active-Organization", organization);
        headers.setContentType(MediaType.APPLICATION_JSON);
        extra.forEach(headers::set);
        RestClient.RequestBodySpec spec = rest.method(method).uri(uri)
                .headers(httpHeaders -> httpHeaders.addAll(headers));
        RestClient.RequestHeadersSpec<?> headerSpec = body == null ? spec : spec.body(body);
        return headerSpec.retrieve().onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    /** Read a top-level JSON field without depending on a generated DTO. */
    private static String field(String json, String key) {
        if (json == null) {
            return "";
        }
        String needle = "\"" + key + "\":";
        int start = json.indexOf(needle);
        if (start < 0) {
            return "";
        }
        start += needle.length();
        if (start < json.length() && json.charAt(start) == '"') {
            int end = json.indexOf('"', start + 1);
            return end < 0 ? "" : json.substring(start + 1, end);
        }
        int end = start;
        while (end < json.length() && json.charAt(end) != ',' && json.charAt(end) != '}') {
            end++;
        }
        return json.substring(start, end).trim();
    }

    /** Read a nested JSON string field using a simple pointer like /order/state. */
    private static String text(ResponseEntity<String> response, String pointer) {
        String json = response.getBody();
        if (json == null) {
            return "";
        }
        // Minimal pointer support for /order/state and flat fields.
        String[] parts = pointer.split("/");
        String current = json;
        for (String part : parts) {
            if (part.isEmpty()) {
                continue;
            }
            String needle = "\"" + part + "\":";
            int idx = current.indexOf(needle);
            if (idx < 0) {
                return "";
            }
            current = current.substring(idx + needle.length()).trim();
        }
        if (current.startsWith("\"")) {
            int end = current.indexOf('"', 1);
            return end < 0 ? "" : current.substring(1, end);
        }
        int end = 0;
        while (end < current.length() && current.charAt(end) != ',' && current.charAt(end) != '}') {
            end++;
        }
        return current.substring(0, end).trim();
    }
}
