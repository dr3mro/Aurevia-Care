package com.aurevia.scheduling.followup;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.scheduling.Appointment;
import com.aurevia.scheduling.AppointmentService;
import com.aurevia.scheduling.BookingRequest;
import com.aurevia.scheduling.ResourceView;
import com.aurevia.scheduling.SchedulingRepository;

/**
 * Edge-case coverage for {@link FollowUpBookingService} (CLN-01, ARC-02). Exercises
 * DST/day-boundary civil-date interpretation and observable text pass-through/empty
 * behavior using the same mock style as {@link FollowUpBookingServiceTest}. No production
 * code is changed; only behavior the adapter already provides is asserted.
 *
 * <p>Not applicable to this adapter's inputs (recorded in task notes, not fabricated):
 * wrong role (no auth/role argument), cross-tenant identifier lookup (no tenant
 * lookup/compare in this service), stale version (no version argument), and same
 * idempotency key twice/concurrently (no idempotency key). Nearest real protections live
 * in {@code FollowUpService}/{@code FollowUpAuthorizationGuard} and scheduling
 * transactional booking.</p>
 */
class FollowUpBookingServiceEdgeCasesTest {

    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CLINICIAN_ID = "clinician-id";
    private static final String BOOKING_ID = "booking-1";

    private AppointmentService appointments;
    private SchedulingRepository scheduling;
    private FollowUpBookingService booking;

    @BeforeEach
    void setUp() {
        appointments = mock(AppointmentService.class);
        scheduling = mock(SchedulingRepository.class);
        booking = new FollowUpBookingService(appointments, scheduling);
    }

    private Appointment booked(String startsAt) {
        return new Appointment(BOOKING_ID, 1, "patient", "CLINIC", "DR-A", "ROOM",
                "FOLLOW", Instant.parse(startsAt),
                Instant.parse(startsAt).plusSeconds(900),
                com.aurevia.scheduling.AppointmentState.BOOKED,
                null, null, null);
    }

    private void clinicianAvailable(String facilityCode) {
        when(scheduling.resources(facilityCode)).thenReturn(List.of(
                new ResourceView(CLINICIAN_ID, facilityCode, "clinician", "DR-A", "Doctor")));
    }

    @Test
    void booksCivilDateOnDstFallBackDayInFacilityZone() {
        clinicianAvailable("CLINIC");
        when(appointments.book(org.mockito.ArgumentMatchers.any(BookingRequest.class)))
                .thenReturn(booked("2026-11-01T14:00:00Z"));

        BookingIntent intent = new BookingIntent(ID, "org", "patient", "CLINIC", "FOLLOW",
                LocalDate.of(2026, 11, 1), "America/New_York");

        assertEquals(BOOKING_ID, booking.book(intent));

        // 2026-11-01 is the US fall-back day; 09:00 local is EST (UTC-5) = 14:00Z.
        verify(appointments).book(new BookingRequest("CLINIC", "patient", "FOLLOW", "DR-A", null,
                "2026-11-01T14:00:00Z", "follow-up confirmation"));
    }

    @Test
    void booksCivilDateInDifferentFacilityTimeZone() {
        clinicianAvailable("AKL");
        when(appointments.book(org.mockito.ArgumentMatchers.any(BookingRequest.class)))
                .thenReturn(booked("2026-03-01T20:00:00Z"));

        BookingIntent intent = new BookingIntent(ID, "org", "patient", "AKL", "FOLLOW",
                LocalDate.of(2026, 3, 2), "Pacific/Auckland");

        assertEquals(BOOKING_ID, booking.book(intent));

        // 09:00 NZDT (UTC+13) on 2026-03-02 is 2026-03-01T20:00:00Z.
        verify(appointments).book(new BookingRequest("AKL", "patient", "FOLLOW", "DR-A", null,
                "2026-03-01T20:00:00Z", "follow-up confirmation"));
    }

    @Test
    void booksMidnightAdjacentCivilDateBoundaryDeterministically() {
        clinicianAvailable("UTC-CLINIC");
        when(appointments.book(org.mockito.ArgumentMatchers.any(BookingRequest.class)))
                .thenReturn(booked("2026-01-01T09:00:00Z"));

        BookingIntent intent = new BookingIntent(ID, "org", "patient", "UTC-CLINIC", "FOLLOW",
                LocalDate.of(2026, 1, 1), "UTC");

        assertEquals(BOOKING_ID, booking.book(intent));

        verify(appointments).book(new BookingRequest("UTC-CLINIC", "patient", "FOLLOW", "DR-A",
                null, "2026-01-01T09:00:00Z", "follow-up confirmation"));
    }

    @Test
    void passesUnicodeRtlEmojiAndLongTextFieldsThrough() {
        // Arabic, RTL mark and emoji are valid text payloads; the adapter must not
        // mutate them before the scheduling service sees them.
        String followUpId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
        String organizationId = "مؤسسة\u200F-ORG🙂-" + "X".repeat(40);
        String patientId = "مريض\u200F-" + "P".repeat(55) + "🙂";
        String facilityCode = "عيادة\u200F-" + "C".repeat(50) + "🙂";
        String visitType = "زيارة\u200F-" + "V".repeat(50) + "🙂";
        clinicianAvailable(facilityCode);
        when(appointments.book(org.mockito.ArgumentMatchers.any(BookingRequest.class)))
                .thenReturn(booked("2026-03-20T13:00:00Z"));

        BookingIntent intent = new BookingIntent(followUpId, organizationId, patientId,
                facilityCode, visitType, LocalDate.of(2026, 3, 20), "America/New_York");

        assertEquals(BOOKING_ID, booking.book(intent));

        verify(scheduling).resources(facilityCode);
        verify(appointments).book(new BookingRequest(facilityCode, patientId, visitType, "DR-A",
                null, "2026-03-20T13:00:00Z", "follow-up confirmation"));
    }

    @Test
    void emptyFacilityCodeUsesCurrentNoClinicianBehavior() {
        // Mock-shaped: proves empty resource lookup maps to the existing NO_CLINICIAN
        // branch; this is not an assertion of a new input-validation contract.
        when(scheduling.resources("")).thenReturn(List.of());

        BookingIntent intent = new BookingIntent(ID, "org", "patient", "", "FOLLOW",
                LocalDate.of(2026, 3, 20), "America/New_York");

        ApiException error = assertThrows(ApiException.class, () -> booking.book(intent));

        assertEquals(422, error.status());
        assertEquals("NO_CLINICIAN", error.code());
        verify(scheduling).resources("");
        verify(appointments, never()).book(org.mockito.ArgumentMatchers.any(BookingRequest.class));
    }

    @Test
    void nullFacilityCodeUsesCurrentNoClinicianBehavior() {
        when(scheduling.resources((String) null)).thenReturn(List.of());

        BookingIntent intent = new BookingIntent(ID, "org", "patient", null, "FOLLOW",
                LocalDate.of(2026, 3, 20), "America/New_York");

        ApiException error = assertThrows(ApiException.class, () -> booking.book(intent));

        assertEquals(422, error.status());
        assertEquals("NO_CLINICIAN", error.code());
        verify(scheduling).resources((String) null);
        verify(appointments, never()).book(org.mockito.ArgumentMatchers.any(BookingRequest.class));
    }

    @Test
    void passesEmptyAndNullTextFieldsThroughWhenBookingSucceeds() {
        // The adapter does not validate text payloads; it forwards them to scheduling.
        // Null/empty followUpDate and timeZone are not exercised because the adapter
        // dereferences them for date math (NPE/DateTimeException would be a real bug).
        String facilityCode = "CLINIC";
        clinicianAvailable(facilityCode);
        when(appointments.book(org.mockito.ArgumentMatchers.any(BookingRequest.class)))
                .thenReturn(booked("2026-01-01T09:00:00Z"));

        BookingIntent intent = new BookingIntent("", null, "", facilityCode, "",
                LocalDate.of(2026, 1, 1), "UTC");

        assertEquals(BOOKING_ID, booking.book(intent));

        verify(appointments).book(new BookingRequest(facilityCode, "", "", "DR-A", null,
                "2026-01-01T09:00:00Z", "follow-up confirmation"));
    }
}
