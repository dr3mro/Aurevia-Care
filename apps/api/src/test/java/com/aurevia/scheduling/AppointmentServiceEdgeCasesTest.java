package com.aurevia.scheduling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link AppointmentService} input validation, authorization,
 * version guards and time-zone handling. Cases assert current behavior only. Idempotency
 * keys and real database concurrency/RLS are outside the service unit API and are reported
 * in task notes when not provable here.
 */
class AppointmentServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "reception-a";
    private static final String PATIENT = "22222222-2222-2222-2222-222222222222";
    private static final String START = "2026-12-07T07:00:00Z";
    private static final String APP = "33333333-3333-3333-3333-333333333333";

    private AppointmentRepository appointments;
    private SchedulingRepository scheduling;
    private TransactionTemplate transactions;
    private AppointmentService service;

    @BeforeEach
    void setUp() {
        appointments = mock(AppointmentRepository.class);
        scheduling = mock(SchedulingRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new AppointmentService(appointments, scheduling, new ActionPolicy(), transactions,
                mock(AuditAppender.class),
                Clock.fixed(Instant.parse("2026-11-19T00:00:00Z"), ZoneOffset.UTC));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "SCHEDULING", "corr-1"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(true);
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of(roles));
    }

    private void referenceData() {
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "UTC")));
        when(scheduling.visitType("NEW")).thenReturn(Optional.of(new VisitTypeView("NEW", 30)));
        when(appointments.patientExists(PATIENT)).thenReturn(true);
        when(scheduling.resource("f1", "clinician", "DR-A"))
                .thenReturn(Optional.of(new ResourceView("r-c", "MAIN", "clinician", "DR-A", "Dr A")));
        when(scheduling.resource("f1", "room", "ROOM-1"))
                .thenReturn(Optional.of(new ResourceView("r-r", "MAIN", "room", "ROOM-1", "Room 1")));
        when(scheduling.setting(anyString())).thenReturn(Optional.empty());
        when(scheduling.withinAvailability(anyString(), anyString(), any(), any())).thenReturn(true);
        when(appointments.find(anyString())).thenReturn(Optional.of(booked()));
    }

    private static BookingRequest request(String facility, String patientId, String visitType,
                                          String clinician, String room, String start, String override) {
        return new BookingRequest(facility, patientId, visitType, clinician, room, start, override);
    }

    private static Appointment booked() {
        return new Appointment(APP, 1, PATIENT, "MAIN", "DR-A", "ROOM-1", "NEW",
                Instant.parse(START), Instant.parse(START).plusSeconds(1800), AppointmentState.BOOKED,
                null, null, null);
    }

    private static Appointment appointment(AppointmentState state) {
        return new Appointment(APP, 1, PATIENT, "MAIN", "DR-A", "ROOM-1", "NEW",
                Instant.parse(START), Instant.parse(START).plusSeconds(1800), state, null, null, null);
    }

    @Test
    void rejectsEmptyNullAndBoundaryInputs() {
        authorized("reception");
        ApiException nullStart = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", null, null)));
        assertEquals(422, nullStart.status());
        assertEquals("INVALID_START", nullStart.code());

        ApiException blankStart = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", "  ", null)));
        assertEquals(422, blankStart.status());
        assertEquals("INVALID_START", blankStart.code());

        ApiException badPatient = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", "not-a-uuid", "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, badPatient.status());
        assertEquals("INVALID_PATIENTID", badPatient.code());

        ApiException nullFacility = assertThrows(ApiException.class,
                () -> service.book(request(null, PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, nullFacility.status());
        assertEquals("INVALID_FACILITYCODE", nullFacility.code());

        ApiException blankVisitType = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", PATIENT, "  ", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, blankVisitType.status());
        assertEquals("INVALID_VISITTYPE", blankVisitType.code());

        ApiException nullClinician = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", PATIENT, "NEW", null, "ROOM-1", START, null)));
        assertEquals(422, nullClinician.status());
        assertEquals("INVALID_CLINICIANCODE", nullClinician.code());
    }

    @Test
    void rejectsCodeLengthBoundariesAndAcceptsMaximumLength() {
        authorized("reception");
        ApiException tooLong = assertThrows(ApiException.class,
                () -> service.book(request("A".repeat(33), PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, tooLong.status());
        assertEquals("INVALID_FACILITYCODE", tooLong.code());

        String maxCode = "A".repeat(32);
        when(scheduling.facility(maxCode)).thenReturn(Optional.empty());
        ApiException acceptedFormat = assertThrows(ApiException.class,
                () -> service.book(request(maxCode, PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(404, acceptedFormat.status());
        assertEquals("NOT_FOUND", acceptedFormat.code());
    }

    @Test
    void rejectsAndAcceptsReasonLengthBoundaries() {
        authorized("reception");
        referenceData();
        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(booked()));
        when(appointments.updateState(APP, 1, AppointmentState.CANCELLED)).thenReturn(1);

        ApiException tooLong = assertThrows(ApiException.class,
                () -> service.cancel(APP, 1, "x".repeat(201)));
        assertEquals(422, tooLong.status());
        assertEquals("INVALID_REASON", tooLong.code());

        String maxReason = "x".repeat(200);
        service.cancel(APP, 1, maxReason);
        verify(appointments).appendEvent(eq(APP), eq(2), eq("cancelled"),
                eq(AppointmentState.BOOKED), eq(AppointmentState.CANCELLED), eq(maxReason),
                eq(null), eq(null));
    }

    @Test
    void acceptsUnicodeTextAndRejectsNonAsciiCodes() {
        authorized("reception");
        referenceData();
        String unicodeReason = "سبب \u200Fإلغاء 🙂";
        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(booked()));
        when(appointments.updateState(APP, 1, AppointmentState.CANCELLED)).thenReturn(1);
        service.cancel(APP, 1, unicodeReason);
        verify(appointments).appendEvent(eq(APP), eq(2), eq("cancelled"),
                eq(AppointmentState.BOOKED), eq(AppointmentState.CANCELLED), eq(unicodeReason),
                eq(null), eq(null));

        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(booked()));
        when(appointments.updateSlot(anyString(), eq(1), anyString(), any(), any(), any(), anyString()))
                .thenReturn(1);
        service.reschedule(APP,
                new RescheduleRequest("2026-12-07T08:00:00Z", null, null, unicodeReason), 1);
        verify(appointments).updateSlot(eq(APP), eq(1), eq("r-c"), eq("r-r"), any(), any(), eq(unicodeReason));

        referenceData();
        when(scheduling.withinAvailability(anyString(), anyString(), any(), any())).thenReturn(false);
        Appointment overridden = service.book(
                request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", START, unicodeReason));
        assertEquals(AppointmentState.BOOKED, overridden.state());

        ApiException nonAscii = assertThrows(ApiException.class,
                () -> service.book(request("رمز", PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, nonAscii.status());
        assertEquals("INVALID_FACILITYCODE", nonAscii.code());
    }

    @Test
    void deniesActionsForWrongRoles() {
        authorized("clinician");
        assertForbidden(() -> service.hold(request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertForbidden(() -> service.confirm(APP, 1));
        assertForbidden(() -> service.cancel(APP, 1, "reason"));
        assertForbidden(() -> service.noShow(APP, 1, "reason"));
        assertForbidden(() -> service.reschedule(APP,
                new RescheduleRequest("2026-12-07T08:00:00Z", null, null, null), 1));
        assertForbidden(() -> service.bookSeries(new SeriesRequest(
                "MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", START, null, 1, 2)));

        authorized("reception");
        assertForbidden(() -> service.start(APP, 1));
        assertForbidden(() -> service.complete(APP, 1));

        verify(appointments, never()).insert(anyString(), anyString(), anyString(), anyString(),
                anyString(), any(), anyString(), any(), any(), any(), any(), any(), any());
        verify(appointments, never()).updateState(anyString(), eq(1), any());
        verify(appointments, never()).updateSlot(anyString(), eq(1), anyString(), any(), any(), any(), any());
    }

    private static void assertForbidden(org.junit.jupiter.api.function.Executable action) {
        ApiException failure = assertThrows(ApiException.class, action);
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
    }

    @Test
    void deniesListForWrongRole() {
        authorized("clinician");
        // Clinician can read appointments in ActionPolicy, so use privacy-auditor-like missing role.
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of("unknown_role"));
        ApiException failure = assertThrows(ApiException.class,
                () -> service.list(null, null, "2026-12-07T00:00:00Z", "2026-12-08T00:00:00Z", null, null));
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
    }

    @Test
    void returnsNotFoundWhenIdentifierIsMissingInActiveTenant() {
        authorized("reception");
        when(appointments.find(APP)).thenReturn(Optional.empty());
        ApiException read = assertThrows(ApiException.class, () -> service.get(APP));
        assertEquals(404, read.status());
        assertEquals("NOT_FOUND", read.code());

        when(appointments.loadForUpdate(APP)).thenReturn(Optional.empty());
        ApiException cancelled = assertThrows(ApiException.class, () -> service.cancel(APP, 1, "reason"));
        assertEquals(404, cancelled.status());
        assertEquals("NOT_FOUND", cancelled.code());
    }

    @Test
    void rejectsStaleVersionsOnTransitions() {
        authorized("reception");
        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(appointment(AppointmentState.HELD)));
        ApiException confirm = assertThrows(ApiException.class, () -> service.confirm(APP, 7));
        assertEquals(412, confirm.status());
        assertEquals("STALE_VERSION", confirm.code());

        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(booked()));
        ApiException cancel = assertThrows(ApiException.class, () -> service.cancel(APP, 7, "reason"));
        assertEquals(412, cancel.status());
        assertEquals("STALE_VERSION", cancel.code());

        when(appointments.loadForUpdate(APP)).thenReturn(Optional.of(booked()));
        ApiException noShow = assertThrows(ApiException.class, () -> service.noShow(APP, 7, "reason"));
        assertEquals(412, noShow.status());
        assertEquals("STALE_VERSION", noShow.code());
    }

    @Test
    void acceptsMidnightInstantAndUsesFacilityTimeZone() {
        authorized("reception");
        referenceData();
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "America/New_York")));
        Appointment booked = service.book(
                request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", "2026-12-07T00:00:00Z", null));
        assertEquals(AppointmentState.BOOKED, booked.state());
        verify(scheduling).withinAvailability(eq("r-c"), eq("America/New_York"), any(), any());
    }

    @Test
    void rejectsInvalidFacilityTimeZone() {
        authorized("reception");
        referenceData();
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "Mars/Olympus")));
        ApiException failure = assertThrows(ApiException.class,
                () -> service.book(request("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1", START, null)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_TIME_ZONE", failure.code());
    }

    @Test
    void preservesLocalTimeAcrossDaylightSavingInSeries() {
        authorized("reception");
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "Europe/Berlin")));
        when(scheduling.visitType("NEW")).thenReturn(Optional.of(new VisitTypeView("NEW", 30)));
        when(appointments.patientExists(PATIENT)).thenReturn(true);
        when(scheduling.resource("f1", "clinician", "DR-A"))
                .thenReturn(Optional.of(new ResourceView("r-c", "MAIN", "clinician", "DR-A", "Dr A")));
        when(scheduling.resource("f1", "room", "ROOM-1"))
                .thenReturn(Optional.of(new ResourceView("r-r", "MAIN", "room", "ROOM-1", "Room 1")));
        when(scheduling.setting(anyString())).thenReturn(Optional.empty());
        when(scheduling.withinAvailability(anyString(), anyString(), any(), any())).thenReturn(true);
        when(appointments.find(anyString())).thenReturn(Optional.of(booked()));

        ArgumentCaptor<Instant> starts = ArgumentCaptor.forClass(Instant.class);
        service.bookSeries(new SeriesRequest("MAIN", PATIENT, "NEW", "DR-A", "ROOM-1",
                "2027-03-21T08:00:00Z", null, 1, 3));

        verify(appointments, org.mockito.Mockito.times(3)).insert(anyString(), anyString(), anyString(),
                anyString(), anyString(), anyString(), anyString(), starts.capture(), any(), any(),
                any(), any(), any());
        List<Instant> values = starts.getAllValues();
        assertEquals(Instant.parse("2027-03-21T08:00:00Z"), values.get(0));
        assertEquals(Instant.parse("2027-03-28T07:00:00Z"), values.get(1));
        assertEquals(Instant.parse("2027-04-04T07:00:00Z"), values.get(2));
        for (Instant value : values) {
            assertEquals(9, value.atZone(ZoneId.of("Europe/Berlin")).getHour());
            assertEquals(0, value.atZone(ZoneId.of("Europe/Berlin")).getMinute());
        }
    }

    @Test
    void preservesLocalTimeAcrossDaylightSavingInAmericaNewYorkSeries() {
        authorized("reception");
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "America/New_York")));
        when(scheduling.visitType("NEW")).thenReturn(Optional.of(new VisitTypeView("NEW", 30)));
        when(appointments.patientExists(PATIENT)).thenReturn(true);
        when(scheduling.resource("f1", "clinician", "DR-A"))
                .thenReturn(Optional.of(new ResourceView("r-c", "MAIN", "clinician", "DR-A", "Dr A")));
        when(scheduling.setting(anyString())).thenReturn(Optional.empty());
        when(scheduling.withinAvailability(anyString(), anyString(), any(), any())).thenReturn(true);
        when(appointments.find(anyString())).thenReturn(Optional.of(booked()));

        ArgumentCaptor<Instant> starts = ArgumentCaptor.forClass(Instant.class);
        service.bookSeries(new SeriesRequest("MAIN", PATIENT, "NEW", "DR-A", null,
                "2027-03-07T14:00:00Z", null, 1, 3));

        verify(appointments, org.mockito.Mockito.times(3)).insert(anyString(), anyString(), anyString(),
                anyString(), anyString(), any(), anyString(), starts.capture(), any(), any(),
                any(), any(), any());
        List<Instant> values = starts.getAllValues();
        assertEquals(Instant.parse("2027-03-07T14:00:00Z"), values.get(0));
        assertEquals(Instant.parse("2027-03-14T13:00:00Z"), values.get(1));
        assertEquals(Instant.parse("2027-03-21T13:00:00Z"), values.get(2));
        for (Instant value : values) {
            assertEquals(9, value.atZone(ZoneId.of("America/New_York")).getHour());
            assertEquals(0, value.atZone(ZoneId.of("America/New_York")).getMinute());
        }
    }
}
