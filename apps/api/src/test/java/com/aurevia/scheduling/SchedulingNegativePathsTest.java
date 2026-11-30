package com.aurevia.scheduling;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.audit.AuditAppender;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.scheduling.AppointmentRepository.AppointmentRow;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.AppointmentController;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Negative paths and tenant isolation at the scheduling HTTP entry point (CLN-01, ARC-02).
 *
 * <p>Every case drives the real {@link com.aurevia.web.AppointmentController}, the real
 * {@link com.aurevia.scheduling.AppointmentService}, the real role matrix and the real tenant
 * interceptor through the Spring MVC pipeline. Assertions are on HTTP status and the
 * machine-readable error code, so behavior that exists only in a domain kernel cannot pass.</p>
 *
 * <p>The repository is a mock: an empty {@code Optional} models the fold a peer tenant sees.
 * It does not prove forced row-level security. That proof lives in the database integration
 * suite ({@code SeriesHttpIntegrationTest.peerTenantCannotSeeAnotherTenantsSeries} and
 * {@code SchedulingBookingTest.tenantsWithIdenticalIdentifiersStayIsolated}), which runs two
 * organizations with identical local codes on real PostgreSQL. The slot-conflict case models
 * the real exclusion constraint with SQLState {@code 23P01}. This standalone pipeline registers
 * only the tenant interceptor: production keyed replay is owned by the shared
 * {@code IdempotencyBodyCaptureFilter}/{@code IdempotencyFilter} and the durable ledger, with
 * {@code POST /api/v1/appointments} registered in the command catalog. Those are deliberately
 * absent here, so this class asserts only the unkeyed slot-exclusion conflict and makes no claim
 * about keyed replay.</p>
 *
 * <p>All identifiers, subjects, organizations and reason text are synthetic. This class
 * changes no production code, contract or migration.</p>
 */
class SchedulingNegativePathsTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String APP = "33333333-3333-3333-3333-333333333333";
    private static final String RECEPTION_A = "reception-a";
    private static final String RECEPTION_B = "reception-b";
    private static final String AUDITOR_A = "auditor-a";
    private static final String START = "2026-12-07T07:00:00Z";
    private static final String FROM = "2027-01-01T00:00:00Z";
    private static final String TO = "2027-01-31T00:00:00Z";
    private static final String OVERRIDE_MARKER = "peer-tenant-scheduling-marker";
    private static final Instant NOW = Instant.parse("2026-11-19T00:00:00Z");

    private AppointmentRepository appointments;
    private SchedulingRepository scheduling;
    private MockMvc mvc;

    /** Wire the real controller and service behind the tenant-aware MVC pipeline. */
    @BeforeEach
    void setUp() {
        appointments = mock(AppointmentRepository.class);
        scheduling = mock(SchedulingRepository.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        AppointmentService service = new AppointmentService(appointments, scheduling, new ActionPolicy(),
                transactions, mock(AuditAppender.class), Clock.fixed(NOW, ZoneOffset.UTC));
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new AppointmentController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    /** Release the thread-bound context after each request. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Grant an active membership and a role set to one synthetic subject. */
    private void active(String subject, String... roles) {
        when(scheduling.hasActiveMembership(subject)).thenReturn(true);
        when(scheduling.activeRoles(subject)).thenReturn(List.of(roles));
    }

    /** Build a deterministic synthetic appointment for a given state and version. */
    private static Appointment appointment(AppointmentState state, int version) {
        Instant startsAt = Instant.parse(START);
        return new Appointment(APP, version, PATIENT_A, "MAIN", "DR-A", "ROOM-1", "NEW", startsAt,
                startsAt.plusSeconds(1800), state, null, null, OVERRIDE_MARKER);
    }

    /** Seed the reference data a booking needs so the command reaches the insert boundary. */
    private void referenceData() {
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "UTC")));
        when(scheduling.visitType("NEW")).thenReturn(Optional.of(new VisitTypeView("NEW", 30)));
        when(appointments.patientExists(PATIENT_A)).thenReturn(true);
        when(scheduling.resource("f1", "clinician", "DR-A"))
                .thenReturn(Optional.of(new ResourceView("r-c", "MAIN", "clinician", "DR-A", "Dr A")));
        when(scheduling.resource("f1", "room", "ROOM-1"))
                .thenReturn(Optional.of(new ResourceView("r-r", "MAIN", "room", "ROOM-1", "Room 1")));
        when(scheduling.setting(anyString())).thenReturn(Optional.empty());
        when(scheduling.withinAvailability(anyString(), anyString(), any(), any())).thenReturn(true);
        when(appointments.find(anyString())).thenReturn(Optional.of(appointment(AppointmentState.BOOKED, 1)));
    }

    /** Minimal valid booking command; individual cases corrupt one field at a time. */
    private static String bookingBody() {
        return """
                {"facilityCode":"MAIN","patientId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                 "visitType":"NEW","clinicianCode":"DR-A","roomCode":"ROOM-1",
                 "startsAt":"2026-12-07T07:00:00Z","overrideReason":null}
                """;
    }

    /** Post an unkeyed booking as one synthetic subject. */
    private ResultActions book(String body, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/appointments")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", "corr-" + subject)
                .content(body));
    }

    /** Read one appointment as one synthetic subject. */
    private ResultActions read(String id, String subject, String organization) throws Exception {
        return mvc.perform(get("/api/v1/appointments/{id}", id)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", "corr-" + subject));
    }

    /** List appointments with optional filters as one synthetic subject. */
    private ResultActions list(String subject, String organization, String cursor, String from, String to,
                               String state) throws Exception {
        MockHttpServletRequestBuilder request = get("/api/v1/appointments")
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", "corr-" + subject);
        if (cursor != null) {
            request.param("cursor", cursor);
        }
        if (from != null) {
            request.param("from", from);
        }
        if (to != null) {
            request.param("to", to);
        }
        if (state != null) {
            request.param("state", state);
        }
        return mvc.perform(request);
    }

    /** Post one state command with an optional version precondition and reason body. */
    private ResultActions transition(String action, String id, String ifMatch, String body, String subject,
                                     String organization) throws Exception {
        MockHttpServletRequestBuilder request = post("/api/v1/appointments/{id}/{action}", id, action)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", "corr-" + subject);
        if (ifMatch != null) {
            request.header("If-Match", ifMatch);
        }
        if (body != null) {
            request.content(body);
        }
        return mvc.perform(request);
    }

    /**
     * A peer tenant receives not found on read and reschedule, never the owner's record.
     *
     * <p>The repository answers are keyed on the context bound by the interceptor: the owner sees
     * the synthetic row while the peer gets the empty fold forced RLS produces for the same
     * identifier. The peer's error body carries neither the recorded reason, the patient id nor
     * the owning organization. A mock models the fold; it does not enforce RLS — see the class
     * Javadoc for the database integration suites that do.</p>
     */
    @Test
    void foreignTenantIdentifierIsConcealedAsNotFound() throws Exception {
        active(RECEPTION_A, "reception");
        active(RECEPTION_B, "reception");
        Appointment owned = appointment(AppointmentState.BOOKED, 1);
        when(appointments.find(APP)).thenAnswer(invocation ->
                ORG_A.equals(TenantContext.current().organizationId()) ? Optional.of(owned) : Optional.empty());
        when(appointments.loadForUpdate(APP)).thenAnswer(invocation ->
                ORG_A.equals(TenantContext.current().organizationId()) ? Optional.of(owned) : Optional.empty());
        when(appointments.history(APP)).thenReturn(List.of());
        when(appointments.query(any(), any(), any(), any(), any(), any(), anyInt())).thenAnswer(invocation ->
                ORG_A.equals(TenantContext.current().organizationId())
                        ? List.of(new AppointmentRow(owned, "row-1")) : List.of());

        String ownerBody = read(APP, RECEPTION_A, ORG_A)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.appointment.overrideReason").value(OVERRIDE_MARKER))
                .andReturn().getResponse().getContentAsString();
        assertTrue(ownerBody.contains(OVERRIDE_MARKER));

        String peerGetBody = read(APP, RECEPTION_B, ORG_B)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("appointment not found"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(peerGetBody.contains(OVERRIDE_MARKER));
        assertFalse(peerGetBody.contains(ORG_A));
        assertFalse(peerGetBody.contains(PATIENT_A));
        assertFalse(peerGetBody.contains("\"appointment\""));

        String peerRescheduleBody = transition("reschedule", APP, "1",
                "{\"startsAt\":\"" + START + "\"}", RECEPTION_B, ORG_B)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(peerRescheduleBody.contains(OVERRIDE_MARKER));
        assertFalse(peerRescheduleBody.contains(PATIENT_A));

        list(RECEPTION_B, ORG_B, null, FROM, TO, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0))
                .andExpect(jsonPath("$.items[?(@.appointment.overrideReason=='" + OVERRIDE_MARKER + "')]").doesNotExist());
        list(RECEPTION_A, ORG_A, null, FROM, TO, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1));
    }

    /** Both authorization denial branches fail closed with the same machine code. */
    @Test
    void wrongRoleAndInactiveMembershipFailClosed() throws Exception {
        active(AUDITOR_A, "privacy_auditor");
        book(bookingBody(), AUDITOR_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("missing scheduling permission"));
        read(APP, AUDITOR_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        when(scheduling.hasActiveMembership(RECEPTION_A)).thenReturn(false);
        when(scheduling.activeRoles(RECEPTION_A)).thenReturn(List.of("reception"));
        book(bookingBody(), RECEPTION_A, ORG_A)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("no active membership"));

        verify(appointments, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any());
    }

    /** Missing, overlong and malformed input is rejected with a stable code before persistence. */
    @Test
    void missingAndMalformedInputIsRejectedWithMachineCodes() throws Exception {
        active(RECEPTION_A, "reception");
        book("{}", RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_FACILITYCODE"));
        book(bookingBody().replace(PATIENT_A, "not-a-uuid"), RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENTID"));
        book(bookingBody().replace("\"" + START + "\"", "null"), RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_START"));
        book(bookingBody().replace(START, "2026-13-45T99:00:00Z"), RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_START"));
        book(bookingBody().replace("\"overrideReason\":null",
                "\"overrideReason\":\"" + "x".repeat(201) + "\""), RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));
        book("{not json", RECEPTION_A, ORG_A)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
        read("not-a-uuid", RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ID"));
        transition("reschedule", APP, "1", "{}", RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_START"));

        verify(appointments, never()).insert(any(), any(), any(), any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any());
        verify(appointments, never()).updateSlot(anyString(), anyInt(), anyString(), anyString(), any(),
                any(), anyString());
    }

    /** The version precondition is parsed by the controller before any service call. */
    @Test
    void missingAndMalformedIfMatchIsRejectedBeforeTheServiceRuns() throws Exception {
        active(RECEPTION_A, "reception");
        transition("confirm", APP, null, null, RECEPTION_A, ORG_A)
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
        transition("check-in", APP, null, null, RECEPTION_A, ORG_A)
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
        transition("confirm", APP, "abc", null, RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
        transition("confirm", APP, "0", null, RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
        transition("check-in", APP, "not-a-number", null, RECEPTION_A, ORG_A)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        verify(appointments, never()).loadForUpdate(anyString());
        verify(appointments, never()).updateState(anyString(), anyInt(), any());
    }

    /** A mismatched read version and a lost compare-and-set both surface as 412. */
    @Test
    void staleVersionAndFailedCompareAndSetAreRejected() throws Exception {
        active(RECEPTION_A, "reception");
        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(appointment(AppointmentState.HELD, 1)));
        transition("confirm", APP, "7", null, RECEPTION_A, ORG_A)
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        when(appointments.updateState(APP, 1, AppointmentState.BOOKED)).thenReturn(0);
        transition("confirm", APP, "1", null, RECEPTION_A, ORG_A)
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        verify(appointments, never()).appendEvent(anyString(), anyInt(), any(), any(), any(), any(), any(),
                any());
    }

    /**
     * A repeated unkeyed booking conflicts on the protected slot.
     *
     * <p>No {@code Idempotency-Key} is sent: in production that header is handled by the shared
     * filter and ledger layer, not by the controller or service, and this standalone fixture does
     * not register that layer. The unkeyed conflict is also asserted with real wiring in
     * {@code SchedulingBookingTest.rejectsSlotConflictAndKeepsSingleWinner}; the SQLState stub
     * here models the same exclusion constraint without PostgreSQL.</p>
     */
    @Test
    void repeatedUnkeyedBookingConflictsOnTheProtectedSlot() throws Exception {
        active(RECEPTION_A, "reception");
        referenceData();
        when(appointments.insert(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
                any(), any()))
                .thenReturn(1)
                .thenThrow(new DataIntegrityViolationException("slot", new SQLException("exclusion", "23P01")));

        book(bookingBody(), RECEPTION_A, ORG_A)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNotEmpty())
                .andExpect(jsonPath("$.version").value(1));
        book(bookingBody(), RECEPTION_A, ORG_A)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SLOT_CONFLICT"));

        verify(appointments, times(2)).insert(any(), any(), any(), any(), any(), any(), any(), any(), any(),
                any(), any(), any(), any());
    }

    /** Invalid list filters are rejected before the repository is queried. */
    @Test
    void malformedListParametersAreRejectedBeforeAnyQuery() throws Exception {
        active(RECEPTION_A, "reception");
        list(RECEPTION_A, ORG_A, "not-a-cursor", FROM, TO, null)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CURSOR"));
        list(RECEPTION_A, ORG_A, null, null, TO, null)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_RANGE"));
        list(RECEPTION_A, ORG_A, null, TO, FROM, null)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_RANGE"));
        list(RECEPTION_A, ORG_A, null, FROM, TO, "unknown-state")
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        verify(appointments, never()).query(any(), any(), any(), any(), any(), any(), anyInt());
    }
}
