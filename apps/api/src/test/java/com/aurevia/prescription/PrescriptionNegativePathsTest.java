package com.aurevia.prescription;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * HTTP-boundary refusals of the prescription-draft workflow (RX-01, ARC-02).
 *
 * <p>Neighbouring suites already assert the individual validation primitives and
 * most of the five failure statuses. This class composes them through the real
 * controller, service, repository and forced-RLS tables on a private synthetic
 * PostgreSQL database, and asserts the properties the status-only tests cannot:
 * the machine-readable body code, concealment of another tenant's draft fields,
 * the committed DENIED audit row, and the persisted state after a refused write.
 * The keyed cases prove durable replay: an identical retry returns the frozen
 * response through replay authorization, a changed body is refused, and a
 * caller whose role was revoked cannot replay at all (#1911).</p>
 *
 * <p>Every organization, subject, patient, catalog entry and clinical string in
 * this class is synthetic. No real patient data, credential or token is used.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_start59_it")
@ActiveProfiles("synthetic-auth")
@Timeout(240)
class PrescriptionNegativePathsTest {

    private static final String ORG_A = "61111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "62222222-2222-2222-2222-222222222222";
    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_start59_it";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final String BOOTSTRAP = "bootstrap-start59";
    private static final String CLINICIAN = "clinician-start59";
    private static final String RECEPTION = "reception-start59";
    private static final String MRN = "MRN-S59";
    private static final String ENTRY = "aaaa3333-0000-0000-0000-000000000001";
    private static final String DRUG = "Amoxicillin";

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private RestClient rest;

    /**
     * Start the REST client against the randomly bound application port.
     *
     * @param port port chosen by Spring Boot for this test context
     */
    @BeforeEach
    void initRestClient(@LocalServerPort int port) {
        rest = RestClient.builder().baseUrl("http://localhost:" + port).build();
    }

    /**
     * Build the private fixture: two isolated tenants, a clinician and a
     * non-prescribing reception subject in each, one patient, a verified no-allergy
     * assessment and one approved oral catalog entry.
     *
     * @throws Exception when database setup fails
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
            statement.execute("DROP DATABASE IF EXISTS aurevia_start59_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_start59_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            seed(statement, ORG_A);
            seed(statement, ORG_B);
            // A published version makes the catalog version read deterministic for
            // the selection paths; both organizations otherwise read the baseline.
            for (String org : new String[] {ORG_A, ORG_B}) {
                bind(statement, org);
                statement.execute("INSERT INTO public.medication_catalog_version "
                        + "(organization_id, version, market, provenance) VALUES "
                        + "('" + org + "', 1, 'synthetic-market', 'synthetic-market-v1')");
            }
        }
    }

    /**
     * Drop the private database so concurrent workers never inherit fixtures.
     *
     * @throws Exception when database teardown fails
     */
    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                     "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_start59_it WITH (FORCE)");
        }
    }

    /** Bind the transaction-local tenant and actor before any RLS-visible SQL. */
    private static void bind(Statement statement, String org) throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + BOOTSTRAP + "'");
    }

    /** Seed one tenant's identity, membership, role, patient and catalog facts. */
    private static void seed(Statement statement, String org) throws Exception {
        bind(statement, org);
        statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                + "VALUES ('" + org + "', 'Synthetic Start59')");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + BOOTSTRAP + "', 'Bootstrap'), "
                + "('" + org + "', '" + CLINICIAN + "', 'Clinician'), "
                + "('" + org + "', '" + RECEPTION + "', 'Reception')");
        for (String subject : new String[] {CLINICIAN, RECEPTION}) {
            statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                    + "SELECT '" + org + "', id, 'active' FROM public.user_identity "
                    + "WHERE subject = '" + subject + "'");
        }
        for (String[] assignment : new String[][] {{CLINICIAN, "clinician"}, {RECEPTION, "reception"}}) {
            statement.execute("INSERT INTO public.role_assignment "
                    + "(organization_id, membership_id, role_key, granted_by) "
                    + "SELECT '" + org + "', m.id, '" + assignment[1] + "', u.id "
                    + "FROM public.membership m JOIN public.user_identity u "
                    + "ON u.organization_id = m.organization_id AND u.id = m.user_id "
                    + "WHERE u.subject = '" + assignment[0] + "'");
        }
        statement.execute("INSERT INTO public.patient_record "
                + "(organization_id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                + "VALUES ('" + org + "', 1, '" + MRN + "', 'CLINIC', 'Synthetic Patient', "
                + "'synthetic patient', '1990-05-20')");
        statement.execute("INSERT INTO public.patient_allergy_status "
                + "(organization_id, patient_id, status, source) "
                + "SELECT '" + org + "', id, 'verified_none', 'synthetic.fixture' "
                + "FROM public.patient_record WHERE mrn = '" + MRN + "'");
        statement.execute("INSERT INTO public.drug_catalog_entry "
                + "(organization_id, entry_key, version, generic_name, trade_name, formulation, "
                + " strength_value, strength_unit, route, substance_ids, substance_groups, group_versions, "
                + " approved, effective_from, effective_to, approval_provenance) VALUES "
                + "('" + org + "', '" + ENTRY + "', 1, '" + DRUG + "', 'SyntheticAmox', 'tablet', "
                + " '500', 'mg', 'oral', ARRAY['AMOX-SUB']::text[], ARRAY['BETA_LACTAM']::text[], "
                + " ARRAY[1]::integer[], true, now() - interval '2 days', null, 'synthetic-market-v1')");
    }

    /** Build request headers for one synthetic subject and tenant. */
    private HttpHeaders headers(String org, String subject, String correlation) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Synthetic-Subject", subject);
        headers.set("X-Active-Organization", org);
        headers.set("X-Correlation-Id", correlation);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    /**
     * Send one request and keep the error body readable on every 4xx response.
     *
     * @return the raw HTTP response
     */
    private ResponseEntity<String> send(HttpMethod method, String uri, String body, String org,
                                        String subject, String correlation, Map<String, String> extra) {
        RestClient.RequestBodySpec spec = rest.method(method).uri(uri)
                .headers(httpHeaders -> {
                    httpHeaders.addAll(headers(org, subject, correlation));
                    extra.forEach(httpHeaders::set);
                });
        RestClient.RequestHeadersSpec<?> headerSpec = body == null ? spec : spec.body(body);
        return headerSpec.retrieve()
                .onStatus(status -> true, (request, response) -> { })
                .toEntity(String.class);
    }

    /** Send one request as the seeded clinician with no extra headers. */
    private ResponseEntity<String> send(HttpMethod method, String uri, String body, String org) {
        return send(method, uri, body, org, CLINICIAN, "start59-clinician", Map.of());
    }

    /** Send one medication-selection command, optionally omitting the precondition. */
    private ResponseEntity<String> select(String org, String draftId, String ifMatch, String body,
                                          String subject, String correlation) {
        Map<String, String> extra = ifMatch == null ? Map.of() : Map.of("If-Match", ifMatch);
        return send(HttpMethod.POST, "/api/v1/prescription-drafts/" + draftId + "/select-medication",
                body, org, subject, correlation, extra);
    }

    /** A clinician select with a valid precondition and an otherwise valid body. */
    private ResponseEntity<String> select(String org, String draftId, String ifMatch, String body) {
        return select(org, draftId, ifMatch, body, CLINICIAN, "start59-select");
    }

    /** Build a create-draft body, preserving explicit nulls. */
    private static String createBody(String patientId, String encounterReference, String destination) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patientId", patientId);
        body.put("encounterReference", encounterReference);
        body.put("destination", destination);
        try {
            return MAPPER.writeValueAsString(body);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** Build a valid select body with named fields overridden for negative cases. */
    private static String selectBody(Map<String, Object> overrides) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("catalogEntryId", ENTRY);
        body.put("doseValue", "500");
        body.put("doseUnit", "mg");
        body.put("route", "oral");
        body.put("frequency", "once daily");
        body.put("quantity", "10");
        body.put("quantityUnit", "tablet");
        body.put("instructions", "synthetic instruction");
        body.putAll(overrides);
        try {
            return MAPPER.writeValueAsString(body);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** Parse one response body without leaking raw payloads into failures. */
    private static JsonNode json(ResponseEntity<String> response) {
        try {
            return MAPPER.readTree(response.getBody());
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** Assert the status and machine-readable code of a refusal. */
    private static void assertProblem(ResponseEntity<String> response, int status, String code) {
        assertEquals(status, response.getStatusCode().value(), response.getBody());
        assertEquals(code, json(response).at("/code").asText());
        assertFalse(json(response).at("/message").asText().isBlank());
    }

    /** Create a draft through the real POST route and return its opaque id. */
    private String createDraft(String org, String body, String subject, String correlation) {
        ResponseEntity<String> created = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                body, org, subject, correlation, Map.of());
        assertEquals(201, created.getStatusCode().value(), created.getBody());
        return json(created).at("/id").asText();
    }

    /** Read the persisted draft projection through the real GET route. */
    private JsonNode draft(String org, String id) {
        ResponseEntity<String> response = send(HttpMethod.GET,
                "/api/v1/prescription-drafts/" + id, null, org);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        return json(response).at("/draft");
    }

    /** Read a synthetic patient id under the tenant's forced-RLS policy. */
    private static String patientId(String org) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            try (Statement statement = connection.createStatement()) {
                bind(statement, org);
                try (ResultSet result = statement.executeQuery(
                        "SELECT id::text FROM public.patient_record WHERE mrn = '" + MRN + "'")) {
                    assertTrue(result.next());
                    return result.getString(1);
                }
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** Count committed audit rows for one action, outcome and correlation id. */
    private static int auditCount(String org, String action, String outcome,
                                  String resourceId, String correlation) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            try (Statement statement = connection.createStatement()) {
                bind(statement, org);
                String sql = "SELECT count(*) FROM public.audit_event "
                        + "WHERE action = ? AND outcome = ? AND correlation_id = ?";
                if (resourceId != null) {
                    sql += " AND resource_id = ?";
                }
                try (PreparedStatement query = connection.prepareStatement(sql)) {
                    query.setString(1, action);
                    query.setString(2, outcome);
                    query.setString(3, correlation);
                    if (resourceId != null) {
                        query.setString(4, resourceId);
                    }
                    try (ResultSet result = query.executeQuery()) {
                        assertTrue(result.next());
                        return result.getInt(1);
                    }
                }
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** Count drafts carrying a unique synthetic destination marker. */
    private static int draftCount(String org, String destination) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "")) {
            connection.setAutoCommit(false);
            try (Statement statement = connection.createStatement()) {
                bind(statement, org);
                try (PreparedStatement query = connection.prepareStatement(
                        "SELECT count(*) FROM public.prescription_draft WHERE destination = ?")) {
                    query.setString(1, destination);
                    try (ResultSet result = query.executeQuery()) {
                        assertTrue(result.next());
                        return result.getInt(1);
                    }
                }
            } finally {
                connection.rollback();
            }
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    @Test
    void missingBlankMalformedAndOverlongCreateInputIsRejectedWithFieldCodes() {
        String patient = patientId(ORG_A);
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                "{\"patientId\":", ORG_A), 400, "MALFORMED_REQUEST_BODY");
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                "{}", ORG_A), 422, "INVALID_PATIENTID");
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                createBody("   ", null, null), ORG_A), 422, "INVALID_PATIENTID");
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                createBody("not-a-uuid", null, null), ORG_A), 422, "INVALID_PATIENTID");
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                createBody(patient, "x".repeat(129), null), ORG_A),
                422, "INVALID_ENCOUNTERREFERENCE");
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                createBody(patient, null, "x".repeat(129)), ORG_A), 422, "INVALID_DESTINATION");
    }

    @Test
    void invalidSelectionFieldsAreRejectedBeforeAnyDraftMutation() {
        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-fields-create");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("catalogEntryId", "not-a-uuid"))),
                422, "INVALID_CATALOGENTRYID");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("refills", -1))),
                422, "INVALID_REFILLS");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("refills", 13))),
                422, "INVALID_REFILLS");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("doseValue", "   "))),
                422, "INVALID_DOSEVALUE");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("doseValue", "x".repeat(33)))),
                422, "INVALID_DOSEVALUE");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("instructions", ""))),
                422, "INVALID_INSTRUCTIONS");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of("instructions", "x".repeat(1001)))),
                422, "INVALID_INSTRUCTIONS");
        JsonNode unchanged = draft(ORG_A, draftId);
        assertEquals(1, unchanged.at("/version").asInt());
        assertTrue(unchanged.at("/selectedEntryId").isNull());
    }

    @Test
    void missingBlankMalformedAndNonPositiveIfMatchAreRefused() {
        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-ifmatch-create");
        String body = selectBody(Map.of());
        assertProblem(select(ORG_A, draftId, null, body), 428, "PRECONDITION_REQUIRED");
        assertProblem(select(ORG_A, draftId, "  ", body), 428, "PRECONDITION_REQUIRED");
        assertProblem(select(ORG_A, draftId, "nope", body), 422, "INVALID_IF_MATCH");
        assertProblem(select(ORG_A, draftId, "0", body), 422, "INVALID_IF_MATCH");
        assertProblem(select(ORG_A, draftId, "-2", body), 422, "INVALID_IF_MATCH");
        JsonNode unchanged = draft(ORG_A, draftId);
        assertEquals(1, unchanged.at("/version").asInt());
        assertTrue(unchanged.at("/selectedEntryId").isNull());
    }

    @Test
    void weakAndQuotedPreconditionsAreAcceptedOnFreshDrafts() {
        String body = selectBody(Map.of());
        String weak = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-weak-create");
        assertEquals(200, select(ORG_A, weak, "W/\"1\"", body).getStatusCode().value());
        assertEquals(2, draft(ORG_A, weak).at("/version").asInt());
        String quoted = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-quoted-create");
        assertEquals(200, select(ORG_A, quoted, "\"1\"", body).getStatusCode().value());
        assertEquals(2, draft(ORG_A, quoted).at("/version").asInt());
        assertEquals(ENTRY, draft(ORG_A, quoted).at("/selectedEntryId").asText());
    }

    @Test
    void receptionSubjectCannotCreateOrSelectAndDenialsAreAudited() {
        String deniedDestination = "start59-reception-denied";
        assertProblem(send(HttpMethod.POST, "/api/v1/prescription-drafts",
                        createBody(patientId(ORG_A), null, deniedDestination),
                        ORG_A, RECEPTION, "start59-create-role", Map.of()),
                403, "FORBIDDEN");
        assertEquals(0, draftCount(ORG_A, deniedDestination));
        assertEquals(1, auditCount(ORG_A, "RX_CREATE_DRAFT", "DENIED", null, "start59-create-role"));

        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-role-create");
        assertProblem(select(ORG_A, draftId, "1", selectBody(Map.of()), RECEPTION, "start59-select-role"),
                403, "FORBIDDEN");
        assertEquals(1, auditCount(ORG_A, "RX_SELECT_MEDICATION", "DENIED",
                draftId, "start59-select-role"));
        JsonNode unchanged = draft(ORG_A, draftId);
        assertEquals(1, unchanged.at("/version").asInt());
        assertTrue(unchanged.at("/selectedEntryId").isNull());
    }

    @Test
    void foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing() throws Exception {
        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-foreign-create");
        String patient = patientId(ORG_A);
        ResponseEntity<String> foreign = send(HttpMethod.GET,
                "/api/v1/prescription-drafts/" + draftId, null, ORG_B, CLINICIAN,
                "start59-foreign-get", Map.of());
        assertProblem(foreign, 404, "NOT_FOUND");
        assertEquals(3, json(foreign).size(), "the error body is only the uniform envelope");
        String body = foreign.getBody();
        assertFalse(body.contains(draftId), "foreign draft id leaked");
        assertFalse(body.contains(patient), "foreign patient id leaked");
        assertFalse(body.contains(ENTRY), "foreign catalog entry id leaked");
        assertFalse(body.contains(DRUG), "foreign drug name leaked");
        assertEquals(1, auditCount(ORG_B, "RX_READ_DRAFT", "DENIED",
                draftId, "start59-foreign-get"));
        assertEquals(draftId, draft(ORG_A, draftId).at("/id").asText(),
                "the concealed draft really exists in its own tenant");
    }

    @Test
    void staleVersionReplayIsRefusedWithoutASecondMutation() {
        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-stale-create");
        JsonNode before = draft(ORG_A, draftId);
        assertEquals(1, before.at("/version").asInt());
        assertTrue(before.at("/selectedEntryId").isNull());

        String body = selectBody(Map.of("refills", 2));
        assertEquals(200, select(ORG_A, draftId, "1", body, CLINICIAN, "start59-stale-first")
                .getStatusCode().value());
        JsonNode selected = draft(ORG_A, draftId);
        assertEquals(2, selected.at("/version").asInt());
        assertEquals(ENTRY, selected.at("/selectedEntryId").asText());
        assertEquals("500", selected.at("/doseValue").asText());
        assertEquals(2, selected.at("/refills").asInt());
        assertTrue(json(send(HttpMethod.GET, "/api/v1/prescription-drafts/" + draftId, null, ORG_A))
                .at("/override").isNull());

        assertProblem(select(ORG_A, draftId, "1", body, CLINICIAN, "start59-stale-replay"),
                412, "STALE_VERSION");
        assertEquals(1, auditCount(ORG_A, "RX_SELECT_MEDICATION", "DENIED",
                draftId, "start59-stale-replay"));

        JsonNode afterView = json(send(HttpMethod.GET,
                "/api/v1/prescription-drafts/" + draftId, null, ORG_A));
        JsonNode after = afterView.at("/draft");
        assertEquals(2, after.at("/version").asInt());
        assertEquals(ENTRY, after.at("/selectedEntryId").asText());
        assertEquals("500", after.at("/doseValue").asText());
        assertEquals(2, after.at("/refills").asInt());
        assertTrue(afterView.at("/override").isNull());
    }

    @Test
    void identicalRetryReplaysTheFrozenCreatedDraft() {
        String firstDestination = "start59-idem-once";
        String changedDestination = "start59-idem-changed";
        Map<String, String> key = Map.of("Idempotency-Key", "start59-key-1");
        String body = createBody(patientId(ORG_A), null, firstDestination);
        ResponseEntity<String> created = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                body, ORG_A, CLINICIAN, "start59-idem-first", key);
        assertEquals(201, created.getStatusCode().value(), created.getBody());
        String draftId = json(created).at("/id").asText();

        // The catalog now registers the create command (mapping-only), so a
        // same-key retry re-authorizes and replays the frozen 201 instead of
        // creating a second draft or failing closed (#1911).
        ResponseEntity<String> repeated = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                body, ORG_A, CLINICIAN, "start59-idem-replay", key);
        assertEquals(201, repeated.getStatusCode().value(), repeated.getBody());
        assertEquals(json(created), json(repeated), "replayed body must equal the frozen body");
        assertEquals(draftId, json(repeated).at("/id").asText());

        ResponseEntity<String> reused = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                createBody(patientId(ORG_A), null, changedDestination),
                ORG_A, CLINICIAN, "start59-idem-changed", key);
        assertProblem(reused, 422, "IDEMPOTENCY_KEY_REUSED");
        assertEquals(1, draftCount(ORG_A, firstDestination));
        assertEquals(0, draftCount(ORG_A, changedDestination));
    }

    @Test
    void identicalSelectRetryReplaysTheFrozenSelection() {
        String draftId = createDraft(ORG_A, createBody(patientId(ORG_A), null, null),
                CLINICIAN, "start59-select-idem-create");
        String body = selectBody(Map.of("refills", 2));
        Map<String, String> keyed = Map.of("If-Match", "1", "Idempotency-Key", "start59-select-key-1");
        String uri = "/api/v1/prescription-drafts/" + draftId + "/select-medication";

        ResponseEntity<String> first = send(HttpMethod.POST, uri, body, ORG_A, CLINICIAN,
                "start59-select-first", keyed);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        assertEquals(2, json(first).at("/version").asInt());

        // An identical keyed retry replays the frozen 200 rather than
        // re-running the handler and failing the stale If-Match precondition.
        ResponseEntity<String> retry = send(HttpMethod.POST, uri, body, ORG_A, CLINICIAN,
                "start59-select-retry", keyed);
        assertEquals(200, retry.getStatusCode().value(), retry.getBody());
        assertEquals(json(first), json(retry), "replayed selection must equal the frozen body");

        ResponseEntity<String> reused = send(HttpMethod.POST, uri, selectBody(Map.of("refills", 3)),
                ORG_A, CLINICIAN, "start59-select-changed", keyed);
        assertProblem(reused, 422, "IDEMPOTENCY_KEY_REUSED");
        assertEquals(2, draft(ORG_A, draftId).at("/version").asInt());
    }

    @Test
    void revokedCallerReplayIsConcealed() {
        String subject = "clinician-revoked-59";
        seedDisposableClinician(ORG_A, subject);
        String destination = "start59-revoked-dest";
        Map<String, String> key = Map.of("Idempotency-Key", "start59-revoked-key");
        String body = createBody(patientId(ORG_A), null, destination);
        ResponseEntity<String> created = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                body, ORG_A, subject, "start59-revoked-first", key);
        assertEquals(201, created.getStatusCode().value(), created.getBody());
        String draftId = json(created).at("/id").asText();

        revokeMembership(ORG_A, subject);
        ResponseEntity<String> replay = send(HttpMethod.POST, "/api/v1/prescription-drafts",
                body, ORG_A, subject, "start59-revoked-replay", key);
        assertProblem(replay, 404, "NOT_FOUND");
        assertFalse(replay.getBody().contains(draftId),
                "a revoked caller's replay disclosed the draft id");
        assertEquals(1, draftCount(ORG_A, destination));
    }

    /** Seed one disposable clinician identity, membership and role for a replay case. */
    private static void seedDisposableClinician(String org, String subject) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            bind(statement, org);
            statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                    + "VALUES ('" + org + "', '" + subject + "', 'Revoked Clinician')");
            statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                    + "SELECT '" + org + "', id, 'active' FROM public.user_identity "
                    + "WHERE subject = '" + subject + "'");
            statement.execute("INSERT INTO public.role_assignment "
                    + "(organization_id, membership_id, role_key, granted_by) "
                    + "SELECT '" + org + "', m.id, 'clinician', u.id "
                    + "FROM public.membership m JOIN public.user_identity u "
                    + "ON u.organization_id = m.organization_id AND u.id = m.user_id "
                    + "WHERE u.subject = '" + subject + "'");
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    /**
     * Revoke one subject's membership, as staff deactivation would.
     * Membership rows are append-only, so revocation appends a newer revoked
     * row that {@code current_membership()} then selects over the active one.
     */
    private static void revokeMembership(String org, String subject) {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            bind(statement, org);
            statement.execute("INSERT INTO public.membership "
                    + "(organization_id, user_id, status, valid_from) "
                    + "SELECT '" + org + "', id, 'revoked', now() FROM public.user_identity "
                    + "WHERE organization_id = '" + org + "' AND subject = '" + subject + "'");
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }
}
