package com.aurevia.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.api.contract.IdempotencyKey;
import com.aurevia.api.contract.IdempotencyLedger.Decision;
import com.aurevia.api.contract.IdempotencyLedger.Scope;
import com.aurevia.api.contract.IdempotencyResponseStore;
import com.aurevia.api.contract.RequestDigest;
import com.aurevia.api.contract.ResponseResolution;
import com.aurevia.api.contract.StoredResponse;
import com.aurevia.patient.PatientService;
import com.aurevia.scheduling.AppointmentService;
import com.aurevia.staff.StaffService;
import com.aurevia.tenancy.FacilityService;
import com.aurevia.tenant.TenantContext;

/**
 * WEB-04 / ARC-02 negative-path coverage for the {@code web} package.
 *
 * <p>These tests pin current, observable HTTP behavior at controller boundaries
 * with mocked domain services and the shared {@link com.aurevia.api.ApiErrorHandler}. They do
 * not assert behavior that the code does not have today. All fixtures are
 * synthetic and contain no patient data.</p>
 */
class WebNegativePathsTest {

    private AppointmentService appointmentService;
    private PatientService patientService;
    private FacilityService facilityService;
    private StaffService staffService;
    private MockMvc appointmentMvc;
    private MockMvc patientMvc;
    private MockMvc facilityMvc;
    private MockMvc staffMvc;

    /** Build isolated controller adapters with mocked services for each test. */
    @BeforeEach
    void setUp() {
        appointmentService = mock(AppointmentService.class);
        patientService = mock(PatientService.class);
        facilityService = mock(FacilityService.class);
        staffService = mock(StaffService.class);
        appointmentMvc = MockMvcBuilders.standaloneSetup(new AppointmentController(appointmentService))
                .setControllerAdvice(new ApiErrorHandler()).build();
        patientMvc = MockMvcBuilders.standaloneSetup(new PatientController(patientService))
                .setControllerAdvice(new ApiErrorHandler()).build();
        facilityMvc = MockMvcBuilders.standaloneSetup(new FacilityController(facilityService))
                .setControllerAdvice(new ApiErrorHandler()).build();
        staffMvc = MockMvcBuilders.standaloneSetup(new StaffController(staffService))
                .setControllerAdvice(new ApiErrorHandler()).build();
    }

    /** Clear the thread-local tenant context after each request. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /**
     * A command that requires an If-Match header must fail with 428 when the
     * header is missing; the domain service must not be called.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void confirmRejectsMissingIfMatch() throws Exception {
        appointmentMvc.perform(post("/api/v1/appointments/appt-1/confirm"))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
        verifyNoInteractions(appointmentService);
    }

    /**
     * A malformed If-Match header must fail with 422; the domain service must
     * not be called.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void confirmRejectsMalformedIfMatch() throws Exception {
        appointmentMvc.perform(post("/api/v1/appointments/appt-1/confirm")
                        .header("If-Match", "abc"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
        verifyNoInteractions(appointmentService);
    }

    /**
     * A stale If-Match version is decided by the service; the web layer maps the
     * {@code STALE_VERSION} contract to HTTP 412.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void confirmPropagatesStaleVersionAs412() throws Exception {
        when(appointmentService.confirm("appt-1", 3)).thenThrow(
                new ApiException(412, "STALE_VERSION", "the appointment changed since it was read"));

        appointmentMvc.perform(post("/api/v1/appointments/appt-1/confirm")
                        .header("If-Match", "3"))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(appointmentService).confirm("appt-1", 3);
    }

    /**
     * An identifier that cannot be read under tenant scope must look like not
     * found; the response exposes the {@code NOT_FOUND} code without leaking
     * additional record details.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void patientGetHidesCrossTenantOrMissingIdentifierAsNotFound() throws Exception {
        when(patientService.get("patient-other-tenant")).thenThrow(
                new ApiException(404, "NOT_FOUND", "patient not found"));

        String body = patientMvc.perform(get("/api/v1/patients/patient-other-tenant"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("patient-other-tenant"));

        verify(patientService).get("patient-other-tenant");
    }

    /**
     * Facility reads must also conceal missing or inaccessible identifiers with
     * {@code NOT_FOUND}; the service is the tenant boundary.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void facilityGetHidesCrossTenantOrMissingIdentifierAsNotFound() throws Exception {
        when(facilityService.get("FAC-OTHER")).thenThrow(
                new ApiException(404, "NOT_FOUND", "facility not found"));

        String body = facilityMvc.perform(get("/api/v1/facilities/FAC-OTHER"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("FAC-OTHER"));

        verify(facilityService).get("FAC-OTHER");
    }

    /**
     * A patient search request with no body is rejected before reaching the
     * domain service (existing baseline path) — asserted here to document the
     * covered input-missing case for this package test.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void patientSearchRejectsMissingBody() throws Exception {
        patientMvc.perform(post("/api/v1/patients/search")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
        verifyNoInteractions(patientService);
    }

    /**
     * A malformed JSON body is rejected at the web boundary with the uniform
     * {@code MALFORMED_REQUEST_BODY} contract before the domain service runs.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void patientSearchRejectsMalformedJsonBody() throws Exception {
        patientMvc.perform(post("/api/v1/patients/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
        verifyNoInteractions(patientService);
    }

    /**
     * An input that is too long or otherwise invalid is mapped by the shared web
     * error handler to HTTP 422 with {@code INVALID_INPUT}.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void patientSearchRejectsTooLongInputAsInvalid() throws Exception {
        when(patientService.search(any())).thenThrow(new IllegalArgumentException("name is too long"));

        patientMvc.perform(post("/api/v1/patients/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"synthetic-name-too-long\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.message").value("name is too long"));
    }

    /**
     * A caller without the required role is refused by the domain service; the
     * web layer preserves the {@code FORBIDDEN} contract and does not leak
     * tenant data.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void facilityCreateRejectsWrongRoleAsForbidden() throws Exception {
        when(facilityService.create("FAC-1", "Synthetic Facility", "UTC")).thenThrow(
                new ApiException(403, "FORBIDDEN", "insufficient role"));

        facilityMvc.perform(post("/api/v1/facilities")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"FAC-1\",\"name\":\"Synthetic Facility\",\"timeZone\":\"UTC\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(facilityService).create("FAC-1", "Synthetic Facility", "UTC");
    }

    /**
     * Staff reads must conceal a cross-tenant or missing identifier as
     * {@code NOT_FOUND}, never revealing whether the subject exists elsewhere.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void staffGetHidesCrossTenantOrMissingIdentifierAsNotFound() throws Exception {
        when(staffService.get("staff-other-tenant")).thenThrow(
                new ApiException(404, "NOT_FOUND", "staff member not found"));

        String body = staffMvc.perform(get("/api/v1/staff/staff-other-tenant"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("staff-other-tenant"));

        verify(staffService).get("staff-other-tenant");
    }

    /**
     * A stale If-Match on a state transition is rejected with HTTP 412; the
     * service comparison is the source of truth for version freshness.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void cancelPropagatesStaleVersionAs412() throws Exception {
        when(appointmentService.cancel("appt-2", 4, "synthetic reason")).thenThrow(
                new ApiException(412, "STALE_VERSION", "the appointment changed since it was read"));

        appointmentMvc.perform(post("/api/v1/appointments/appt-2/cancel")
                        .header("If-Match", "4")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"synthetic reason\"}"))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(appointmentService).cancel("appt-2", 4, "synthetic reason");
    }

    /**
     * Repeating the same idempotency key with the same payload replays the first
     * stored response without invoking the command handler again.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void repeatedIdempotencyKeyReplaysStoredResponse() throws Exception {
        CountingIdempotentController controller = new CountingIdempotentController();
        FakeIdempotencyStore store = new FakeIdempotencyStore();
        IdempotencyFilter filter = new IdempotencyFilter(store, (context, command) -> true);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment), filter)
                .addFilters(new IdempotencyBodyCaptureFilter(store))
                .build();

        String body = "{\"marker\":\"synthetic\"}";
        mvc.perform(post("/api/v1/idempotency/web-negative")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .header("Idempotency-Key", "idem-web-negative-1")
                        .header("X-Synthetic-Subject", "synthetic-subject")
                        .header("X-Active-Organization", "11111111-1111-1111-1111-111111111111"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calls").value(1));
        mvc.perform(post("/api/v1/idempotency/web-negative")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .header("Idempotency-Key", "idem-web-negative-1")
                        .header("X-Synthetic-Subject", "synthetic-subject")
                        .header("X-Active-Organization", "11111111-1111-1111-1111-111111111111"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calls").value(1));

        assertEquals(1, controller.calls.get());
        assertFalse(store.rows.isEmpty());
    }

    /**
     * The same idempotency key and body from a different tenant or subject must
     * not replay another caller's stored response; scope isolation is enforced by
     * the idempotency filter.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void repeatedIdempotencyKeyIsIsolatedAcrossTenantsAndSubjects() throws Exception {
        CountingIdempotentController controller = new CountingIdempotentController();
        FakeIdempotencyStore store = new FakeIdempotencyStore();
        IdempotencyFilter filter = new IdempotencyFilter(store, (context, command) -> true);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment), filter)
                .addFilters(new IdempotencyBodyCaptureFilter(store))
                .build();

        String body = "{\"marker\":\"synthetic\"}";
        mvc.perform(post("/api/v1/idempotency/web-negative")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .header("Idempotency-Key", "idem-web-negative-iso")
                        .header("X-Synthetic-Subject", "synthetic-subject-a")
                        .header("X-Active-Organization", "11111111-1111-1111-1111-111111111111"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calls").value(1));

        mvc.perform(post("/api/v1/idempotency/web-negative")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .header("Idempotency-Key", "idem-web-negative-iso")
                        .header("X-Synthetic-Subject", "synthetic-subject-a")
                        .header("X-Active-Organization", "22222222-2222-2222-2222-222222222222"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calls").value(2));

        mvc.perform(post("/api/v1/idempotency/web-negative")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .header("Idempotency-Key", "idem-web-negative-iso")
                        .header("X-Synthetic-Subject", "synthetic-subject-b")
                        .header("X-Active-Organization", "11111111-1111-1111-1111-111111111111"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calls").value(3));

        assertEquals(3, controller.calls.get());
    }

    /** Minimal counting controller for idempotency replay coverage. */
    @RestController
    static class CountingIdempotentController {
        private final AtomicInteger calls = new AtomicInteger();

        /**
         * Count one synthetic command invocation.
         *
         * @param ignored request body ignored by the synthetic probe
         * @return created response carrying the current call count
         */
        @PostMapping("/api/v1/idempotency/web-negative")
        ResponseEntity<Map<String, Integer>> create(@RequestBody(required = false) String ignored) {
            return ResponseEntity.status(201).body(Map.of("calls", calls.incrementAndGet()));
        }
    }

    /**
     * In-memory idempotency store for web-layer replay tests; the JDBC adapter is
     * covered elsewhere.
     */
    static final class FakeIdempotencyStore implements IdempotencyResponseStore {
        private final ConcurrentHashMap<String, Entry> rows = new ConcurrentHashMap<>();

        @Override
        public ResponseResolution evaluate(Scope scope, IdempotencyKey key, RequestDigest digest) {
            Entry stored = rows.get(slot(scope, key));
            if (stored == null) {
                return new ResponseResolution(Decision.PROCEED, null);
            }
            if (!stored.hash().equals(digest.hex())) {
                return new ResponseResolution(Decision.CONFLICT, null);
            }
            return new ResponseResolution(Decision.REPLAY, stored.response());
        }

        @Override
        public void store(Scope scope, IdempotencyKey key, RequestDigest digest, StoredResponse response) {
            rows.putIfAbsent(slot(scope, key), new Entry(digest.hex(), response));
        }

        private static String slot(Scope scope, IdempotencyKey key) {
            return scope.organizationId() + "|" + scope.subject() + "|" + scope.command() + "|" + key.value();
        }

        /** Digest and first response frozen under one key. */
        record Entry(String hash, StoredResponse response) {
        }
    }
}
