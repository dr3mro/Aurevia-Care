package com.aurevia.scheduling.checkin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.scheduling.Appointment;
import com.aurevia.scheduling.AppointmentState;
import com.aurevia.scheduling.checkin.CheckInCommands.Assign;
import com.aurevia.scheduling.checkin.CheckInCommands.Handoff;
import com.aurevia.scheduling.checkin.CheckInCommands.Intake;
import com.aurevia.scheduling.checkin.CheckInCommands.VerifyIdentity;

/**
 * Edge-case coverage for {@link ClinicController} that pins real HTTP-adapter behavior.
 *
 * <p>The controller is a thin adapter: it parses {@code If-Match} and delegates all
 * authorization, validation, tenant scoping and state transitions to
 * {@link CheckInService}. These tests assert only real boundary behavior
 * (parse outcomes and pass-through) and do not fabricate service-side rules such as
 * role checks, tenant isolation, idempotency keys or time-zone handling, which do
 * not exist as controller inputs.</p>
 */
class ClinicControllerEdgeCasesTest {

    private static final String APPOINTMENT = "22222222-2222-2222-2222-222222222222";
    private static final String ITEM = "44444444-4444-4444-4444-444444444444";
    private static final String UNICODE_REASON = "وصول طارئ\u200F🏥";

    private CheckInService service;
    private ClinicController controller;

    @BeforeEach
    void setUp() {
        service = mock(CheckInService.class);
        controller = new ClinicController(service);
    }

    private static WorklistItem item() {
        return new WorklistItem(ITEM, APPOINTMENT, null, "patient", "MAIN",
                Instant.parse("2026-12-07T07:00:00Z"), 0, null, null, 1);
    }

    @Test
    void checkInRejectsEmptyWhitespaceZeroAndNegativeIfMatch() {
        // Empty/whitespace are missing preconditions; zero/negative are malformed versions.
        ApiException empty = assertThrows(ApiException.class, () -> controller.checkIn(APPOINTMENT, ""));
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());

        ApiException whitespace = assertThrows(ApiException.class,
                () -> controller.checkIn(APPOINTMENT, "   "));
        assertEquals(428, whitespace.status());
        assertEquals("PRECONDITION_REQUIRED", whitespace.code());

        ApiException zero = assertThrows(ApiException.class, () -> controller.checkIn(APPOINTMENT, "0"));
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());

        ApiException negative = assertThrows(ApiException.class,
                () -> controller.checkIn(APPOINTMENT, "-1"));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());
        verifyNoInteractions(service);
    }

    @Test
    void assignRejectsEmptyWhitespaceZeroAndNegativeIfMatch() {
        Assign assign = new Assign("nurse-a");

        ApiException empty = assertThrows(ApiException.class,
                () -> controller.assign(ITEM, assign, ""));
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());

        ApiException whitespace = assertThrows(ApiException.class,
                () -> controller.assign(ITEM, assign, "   "));
        assertEquals(428, whitespace.status());
        assertEquals("PRECONDITION_REQUIRED", whitespace.code());

        ApiException zero = assertThrows(ApiException.class, () -> controller.assign(ITEM, assign, "0"));
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());

        ApiException negative = assertThrows(ApiException.class,
                () -> controller.assign(ITEM, assign, "-1"));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());
        verifyNoInteractions(service);
    }

    @Test
    void handoffRejectsEmptyWhitespaceZeroAndNegativeIfMatch() {
        Handoff handoff = new Handoff("nurse-b", "coverage");

        ApiException empty = assertThrows(ApiException.class,
                () -> controller.handoff(ITEM, handoff, ""));
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());

        ApiException whitespace = assertThrows(ApiException.class,
                () -> controller.handoff(ITEM, handoff, "   "));
        assertEquals(428, whitespace.status());
        assertEquals("PRECONDITION_REQUIRED", whitespace.code());

        ApiException zero = assertThrows(ApiException.class,
                () -> controller.handoff(ITEM, handoff, "0"));
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());

        ApiException negative = assertThrows(ApiException.class,
                () -> controller.handoff(ITEM, handoff, "-1"));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());
        verifyNoInteractions(service);
    }

    @Test
    void openEncounterRejectsEmptyWhitespaceZeroAndNegativeIfMatch() {
        ApiException empty = assertThrows(ApiException.class,
                () -> controller.openEncounter(APPOINTMENT, ""));
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());

        ApiException whitespace = assertThrows(ApiException.class,
                () -> controller.openEncounter(APPOINTMENT, "   "));
        assertEquals(428, whitespace.status());
        assertEquals("PRECONDITION_REQUIRED", whitespace.code());

        ApiException zero = assertThrows(ApiException.class,
                () -> controller.openEncounter(APPOINTMENT, "0"));
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());

        ApiException negative = assertThrows(ApiException.class,
                () -> controller.openEncounter(APPOINTMENT, "-1"));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());
        verifyNoInteractions(service);
    }

    @Test
    void staleVersionFromServicePropagatesUnchanged() {
        // Stale-version comparison is owned by the service/state machine; the controller must not mask it.
        ApiException staleAppointment = new ApiException(412, "STALE_VERSION", "stale appointment version");
        ApiException staleItem = new ApiException(412, "STALE_VERSION", "stale worklist item version");

        when(service.checkIn(APPOINTMENT, 1)).thenThrow(staleAppointment);
        ApiException checkIn = assertThrows(ApiException.class,
                () -> controller.checkIn(APPOINTMENT, "1"));
        assertSame(staleAppointment, checkIn);
        verify(service).checkIn(APPOINTMENT, 1);

        when(service.openEncounter(APPOINTMENT, 2)).thenThrow(staleAppointment);
        ApiException open = assertThrows(ApiException.class,
                () -> controller.openEncounter(APPOINTMENT, "2"));
        assertSame(staleAppointment, open);
        verify(service).openEncounter(APPOINTMENT, 2);

        Assign assign = new Assign("nurse-a");
        when(service.assign(ITEM, assign, 3)).thenThrow(staleItem);
        ApiException assigned = assertThrows(ApiException.class,
                () -> controller.assign(ITEM, assign, "3"));
        assertSame(staleItem, assigned);
        verify(service).assign(ITEM, assign, 3);

        Handoff handoff = new Handoff("nurse-b", UNICODE_REASON);
        when(service.handoff(ITEM, handoff, 4)).thenThrow(staleItem);
        ApiException handedOff = assertThrows(ApiException.class,
                () -> controller.handoff(ITEM, handoff, "4"));
        assertSame(staleItem, handedOff);
        verify(service).handoff(ITEM, handoff, 4);
    }

    @Test
    void delegatesUnicodeLongAndEmptyValuesWithoutMangling() {
        // Controller is pass-through: no length/character normalization or validation exists at this layer.
        // "Long" values are representative (not a controller-enforced maximum).
        String longText = "ن".repeat(200);
        String longCode = "A".repeat(32);
        String longId = "9".repeat(200);

        VerifyIdentity verifyRequest = new VerifyIdentity(APPOINTMENT,
                List.of("MRN", "GOV_ID"), "two_identifiers", null, UNICODE_REASON);
        Verification verification = new Verification("id", APPOINTMENT, "patient", "MAIN",
                "two_identifiers", List.of("MRN", "GOV_ID"), null, UNICODE_REASON, "reception-a",
                Instant.parse("2026-11-19T10:00:00Z"));
        when(service.verify(verifyRequest)).thenReturn(verification);
        assertSame(verification, controller.verify(verifyRequest).getBody());
        verify(service).verify(verifyRequest);

        Intake intakeRequest = new Intake(longCode, APPOINTMENT, longText);
        WorklistItem intakeItem = new WorklistItem(ITEM, null, longText, APPOINTMENT, longCode,
                null, 0, null, null, 1);
        when(service.linkIntake(intakeRequest)).thenReturn(intakeItem);
        assertEquals(201, controller.intake(intakeRequest).getStatusCode().value());
        assertSame(intakeItem, controller.intake(intakeRequest).getBody());
        verify(service, org.mockito.Mockito.times(2)).linkIntake(intakeRequest);

        // Empty facility code is passed through (no controller validation); service owns validation.
        when(service.worklist("", null)).thenReturn(List.of());
        assertEquals(List.of(), controller.worklist("", null));
        verify(service).worklist("", null);

        when(service.worklist(longCode, 200)).thenReturn(List.of(intakeItem));
        assertEquals(1, controller.worklist(longCode, 200).size());
        verify(service).worklist(longCode, 200);

        Assign assign = new Assign(longId);
        when(service.assign(ITEM, assign, 1)).thenReturn(item());
        assertEquals(ITEM, controller.assign(ITEM, assign, "1").id());
        verify(service).assign(ITEM, assign, 1);

        Handoff handoff = new Handoff(longId, UNICODE_REASON);
        when(service.handoff(ITEM, handoff, 1)).thenReturn(item());
        assertEquals(ITEM, controller.handoff(ITEM, handoff, "1").id());
        verify(service).handoff(ITEM, handoff, 1);

        Appointment opened = new Appointment(APPOINTMENT, 2, "patient", "MAIN", "DR-A", null,
                "NEW", Instant.parse("2026-12-07T07:00:00Z"), null, AppointmentState.IN_PROGRESS,
                null, null, null);
        when(service.openEncounter(APPOINTMENT, 2)).thenReturn(opened);
        assertSame(opened, controller.openEncounter(APPOINTMENT, "2"));
        verify(service).openEncounter(APPOINTMENT, 2);
    }

    @Test
    void delegatesNullFieldValuesWithoutControllerValidation() {
        // Null/empty field values are passed through as-is; controller performs no null validation.
        // (Null If-Match is already covered by ClinicControllerTest and maps to 428 PRECONDITION_REQUIRED.)
        VerifyIdentity nullFields = new VerifyIdentity(null, List.of(), null, null, null);
        Verification verification = new Verification("id", null, null, null, null, List.of(),
                null, null, "reception-a", Instant.parse("2026-11-19T10:00:00Z"));
        when(service.verify(nullFields)).thenReturn(verification);
        assertSame(verification, controller.verify(nullFields).getBody());
        verify(service).verify(nullFields);

        when(service.worklist(null, null)).thenReturn(List.of());
        assertEquals(List.of(), controller.worklist(null, null));
        verify(service).worklist(null, null);
    }
}
