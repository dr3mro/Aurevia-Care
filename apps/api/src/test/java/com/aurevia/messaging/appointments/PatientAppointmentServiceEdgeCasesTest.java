package com.aurevia.messaging.appointments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;

/**
 * Edge-case coverage for {@link PatientAppointmentService} (MSG-01, ARC-02).
 *
 * <p>These tests pin existing input-boundary, concealment and pass-through
 * behavior without changing production code. Every identifier and text value is
 * synthetic.</p>
 *
 * <p>Templated cases mapped to real service behavior (N/A where no input exists):
 * wrong role is N/A because the service has no role parameter; authorization is
 * the verified patient link ({@code VerifiedPatientLink.allows}), so the real
 * analogue is an authenticated-but-not-linked/wrong principal denied with 403
 * FORBIDDEN before any read or side effect (already covered per command in
 * {@link PatientAppointmentServiceTest}; this class keeps the 403-vs-404
 * boundary explicit). Other-tenant identifier is represented as a scoped lookup
 * miss: {@code store.find}/{@code devices.find} returns empty for the verified
 * patient's scope and the service conceals it as 404 NOT_FOUND; an unlinked
 * patient is denied 403 before read (never 404). Stale version is already
 * covered (pre-check 412 and CAS-return-0 412). Same idempotency key twice/concurrently
 * is N/A because no idempotency-key input exists; real protections are confirm
 * replay =&gt; 422 NOT_CONFIRMABLE, revoke idempotent, duplicate invalid-token
 * disposition no-op, same-patient device re-register accepted, and the CAS-0
 * stale-version result as the deterministic concurrent analogue (no threads).
 * Midnight/DST/facility time zones are pass-through only: the service performs
 * no timezone conversion and only carries {@link Instant} and facility time-zone
 * values opaquely. Maximum-length is N/A as a validated boundary (no max-length
 * validation exists); large synthetic values prove pass-through without crash.</p>
 */
class PatientAppointmentServiceEdgeCasesTest {

    private static final String SUBJECT = "patient-user-a";
    private static final String PATIENT = "patient-1";
    private static final String APPOINTMENT = "appt-1";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");
    private static final Instant MIDNIGHT_UTC = Instant.parse("2026-12-07T00:00:00Z");
    private static final Instant DST_TRANSITION_UTC = Instant.parse("2026-03-29T01:00:00Z");

    private VerifiedPatientLink links;
    private PatientAppointmentStore store;
    private DeviceTokenStore devices;
    private PushGateway gateway;
    private AuditSink audit;
    private PatientAppointmentService service;

    @BeforeEach
    void setUp() {
        links = mock(VerifiedPatientLink.class);
        store = mock(PatientAppointmentStore.class);
        devices = mock(DeviceTokenStore.class);
        gateway = mock(PushGateway.class);
        audit = mock(AuditSink.class);
        service = new PatientAppointmentService(links, store, devices, gateway, audit);
    }

    private void linked() {
        when(links.allows(SUBJECT, PATIENT)).thenReturn(true);
    }

    private static PatientAppointment appointment() {
        return new PatientAppointment(APPOINTMENT, 1, PATIENT, "MAIN", "Asia/Riyadh",
                Instant.parse("2026-12-01T07:00:00Z"), AppointmentStatus.BOOKED, true, null);
    }

    private static DeviceToken activeToken() {
        return new DeviceToken("dev-1", "synthetic-token", SUBJECT, PATIENT, DeviceState.ACTIVE);
    }

    private static String longValue(char fill) {
        return String.valueOf(fill).repeat(512);
    }

    // --- empty/null input boundaries (missing commands) ---

    @Test
    void confirmRejectsEmptySubjectBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.confirm("", PATIENT, APPOINTMENT, 1, NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(store, never()).find(any(), any());
        verify(store, never()).confirm(any(), any(), org.mockito.ArgumentMatchers.anyInt(), any());
        verify(gateway, never()).send(any(), any());
    }

    @Test
    void confirmRejectsNullPatientIdBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.confirm(SUBJECT, null, APPOINTMENT, 1, NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(store, never()).find(any(), any());
    }

    @Test
    void notifyStatusChangeRejectsNullSubjectBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.notifyStatusChange(null, PATIENT, APPOINTMENT, AppointmentStatus.CANCELLED, NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(store, never()).find(any(), any());
        verify(gateway, never()).send(any(), any());
    }

    @Test
    void notifyStatusChangeRejectsEmptyPatientIdBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.notifyStatusChange(SUBJECT, "", APPOINTMENT, AppointmentStatus.CHECKED_IN, NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(store, never()).find(any(), any());
    }

    @Test
    void registerDeviceRejectsEmptySubjectBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.registerDevice("", PATIENT, "dev-1", "synthetic-token", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(devices, never()).findByTokenId(any());
        verify(devices, never()).save(any());
    }

    @Test
    void registerDeviceRejectsNullPatientIdBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.registerDevice(SUBJECT, null, "dev-1", "synthetic-token", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(devices, never()).save(any());
    }

    @Test
    void revokeDeviceRejectsNullSubjectBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.revokeDevice(null, PATIENT, "dev-1", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(devices, never()).find(any(), any());
        verify(devices, never()).save(any());
    }

    @Test
    void revokeDeviceRejectsEmptyPatientIdBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.revokeDevice(SUBJECT, "", "dev-1", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(devices, never()).find(any(), any());
    }

    @Test
    void recordInvalidTokenRejectsEmptySubjectBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.recordInvalidToken("", PATIENT, "dev-1", "EXPIRED", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(devices, never()).find(any(), any());
        verify(devices, never()).save(any());
        verify(devices, never()).appendInvalidTokenLog(any(), any(), any(), any());
    }

    @Test
    void recordInvalidTokenRejectsNullPatientIdBeforeAnyRead() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.recordInvalidToken(SUBJECT, null, "dev-1", "EXPIRED", NOW));
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(links, never()).allows(any(), any());
        verify(devices, never()).find(any(), any());
    }

    // --- null/empty device identifiers (blank-space cases already covered) ---

    @Test
    void registerDeviceRejectsNullTokenId() {
        linked();
        assertThrowsApi(422, "INVALID_DEVICE",
                () -> service.registerDevice(SUBJECT, PATIENT, null, "synthetic-token", NOW));
        verify(devices, never()).findByTokenId(any());
        verify(devices, never()).save(any());
    }

    @Test
    void registerDeviceRejectsEmptyTokenId() {
        linked();
        assertThrowsApi(422, "INVALID_DEVICE",
                () -> service.registerDevice(SUBJECT, PATIENT, "", "synthetic-token", NOW));
        verify(devices, never()).findByTokenId(any());
        verify(devices, never()).save(any());
    }

    @Test
    void registerDeviceRejectsNullToken() {
        linked();
        assertThrowsApi(422, "INVALID_DEVICE",
                () -> service.registerDevice(SUBJECT, PATIENT, "dev-1", null, NOW));
        verify(devices, never()).findByTokenId(any());
        verify(devices, never()).save(any());
    }

    @Test
    void registerDeviceRejectsEmptyToken() {
        linked();
        assertThrowsApi(422, "INVALID_DEVICE",
                () -> service.registerDevice(SUBJECT, PATIENT, "dev-1", "", NOW));
        verify(devices, never()).findByTokenId(any());
        verify(devices, never()).save(any());
    }

    // --- maximum-length accepted (no max-length validation in service; pass-through) ---

    @Test
    void maxLengthIdentifiersPassThroughOnRegisterAndList() {
        String longSubject = longValue('s');
        String longPatient = longValue('p');
        String longTokenId = longValue('d');
        String longToken = longValue('t');
        when(links.allows(longSubject, longPatient)).thenReturn(true);
        when(store.forPatient(longPatient)).thenReturn(List.of());
        when(devices.findByTokenId(longTokenId)).thenReturn(Optional.empty());

        assertTrue(service.listAppointments(longSubject, longPatient, NOW).isEmpty());
        service.registerDevice(longSubject, longPatient, longTokenId, longToken, NOW);

        verify(store).forPatient(longPatient);
        verify(devices).save(new DeviceToken(longTokenId, longToken, longSubject, longPatient,
                DeviceState.ACTIVE));
        verify(audit).append(longSubject, longPatient, "DEVICE_REGISTER", "SUCCESS", NOW);
    }

    @Test
    void maxLengthUnknownDispositionIsNormalizedNotStoredRaw() {
        linked();
        when(devices.find("dev-1", PATIENT)).thenReturn(Optional.of(activeToken()));
        String longReason = longValue('x');

        service.recordInvalidToken(SUBJECT, PATIENT, "dev-1", longReason, NOW);

        // Unknown disposition is reduced to UNSPECIFIED; the raw long value is never stored.
        verify(devices).save(activeToken().invalidate());
        verify(devices).appendInvalidTokenLog("dev-1", PATIENT, "UNSPECIFIED", NOW);
        verify(devices, never()).appendInvalidTokenLog(eq("dev-1"), eq(PATIENT), eq(longReason), any());
    }

    // --- Unicode / RTL / emoji (opaque pass-through; no text normalization in service) ---

    @Test
    void unicodeAndRtlIdentifiersPassThroughWhenLinkAllows() {
        String unicodeSubject = "مستخدم-\u200F🙂-patient";
        String unicodePatient = "مريض-١\u200F";
        String unicodeTokenId = "جهاز-\u200F🔑";
        String unicodeToken = "رمز-دفع-\u200F🙂";
        when(links.allows(unicodeSubject, unicodePatient)).thenReturn(true);
        when(store.forPatient(unicodePatient)).thenReturn(List.of(appointment()));
        when(devices.findByTokenId(unicodeTokenId)).thenReturn(Optional.empty());

        List<PatientAppointment> listed = service.listAppointments(unicodeSubject, unicodePatient, NOW);
        service.registerDevice(unicodeSubject, unicodePatient, unicodeTokenId, unicodeToken, NOW);

        assertEquals(1, listed.size());
        verify(store).forPatient(unicodePatient);
        verify(devices).save(new DeviceToken(unicodeTokenId, unicodeToken, unicodeSubject,
                unicodePatient, DeviceState.ACTIVE));
        verify(audit).append(unicodeSubject, unicodePatient, "PATIENT_APPOINTMENT_LIST", "SUCCESS", NOW);
    }

    @Test
    void unicodeUnknownReasonIsNormalizedToUnspecified() {
        linked();
        when(devices.find("dev-1", PATIENT)).thenReturn(Optional.of(activeToken()));
        String unicodeReason = "سبب-\u200F🙂-رفض";

        service.recordInvalidToken(SUBJECT, PATIENT, "dev-1", unicodeReason, NOW);

        verify(devices).save(activeToken().invalidate());
        verify(devices).appendInvalidTokenLog("dev-1", PATIENT, "UNSPECIFIED", NOW);
    }

    // --- other-tenant / cross-scope identifiers (ARC-02 concealment) ---

    @Test
    void crossScopeAppointmentIsConcealedAsNotFound() {
        linked();
        String otherTenantAppointment = "appt-other-tenant";
        when(store.find(otherTenantAppointment, PATIENT)).thenReturn(Optional.empty());

        ApiException error = assertThrows(ApiException.class,
                () -> service.notifyStatusChange(SUBJECT, PATIENT, otherTenantAppointment,
                        AppointmentStatus.CANCELLED, NOW));
        assertEquals(404, error.status());
        assertEquals("NOT_FOUND", error.code());
        verify(gateway, never()).send(any(), any());
        verify(audit, never()).append(SUBJECT, PATIENT, "PATIENT_NOTIFY_STATUS_CHANGE", "SUCCESS", NOW);
    }

    @Test
    void crossScopeDeviceIsConcealedAsNotFound() {
        linked();
        String otherScopeDevice = "dev-other-tenant";
        when(devices.find(otherScopeDevice, PATIENT)).thenReturn(Optional.empty());

        assertThrowsApi(404, "NOT_FOUND",
                () -> service.revokeDevice(SUBJECT, PATIENT, otherScopeDevice, NOW));
        assertThrowsApi(404, "NOT_FOUND",
                () -> service.recordInvalidToken(SUBJECT, PATIENT, otherScopeDevice, "EXPIRED", NOW));
        verify(devices, never()).save(any());
        verify(devices, never()).appendInvalidTokenLog(any(), any(), any(), any());
    }

    @Test
    void unlinkedPatientIsDeniedBeforeReadNotConcealedAsNotFound() {
        when(links.allows(SUBJECT, PATIENT)).thenReturn(false);

        ApiException error = assertThrows(ApiException.class,
                () -> service.confirm(SUBJECT, PATIENT, "appt-other-tenant", 1, NOW));
        // Real behavior is 403 before read (not 404 concealment) because link check fails first.
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        verify(store, never()).find(any(), any());
        verify(store, never()).confirm(any(), any(), org.mockito.ArgumentMatchers.anyInt(), any());
    }

    // --- midnight / DST / facility time zones (pass-through only, no conversion) ---

    @Test
    void confirmPassesMidnightAndDstInstantsThroughWithoutConversion() {
        linked();
        PatientAppointment midnightBooked = new PatientAppointment(APPOINTMENT, 1, PATIENT, "MAIN",
                "America/New_York", MIDNIGHT_UTC, AppointmentStatus.BOOKED, true, null);
        when(store.find(APPOINTMENT, PATIENT)).thenReturn(Optional.of(midnightBooked),
                Optional.of(midnightBooked.confirmed(MIDNIGHT_UTC, 2)));
        when(store.confirm(APPOINTMENT, PATIENT, 1, MIDNIGHT_UTC)).thenReturn(1);
        when(devices.active(PATIENT)).thenReturn(List.of());

        PatientAppointment confirmed = service.confirm(SUBJECT, PATIENT, APPOINTMENT, 1, MIDNIGHT_UTC);

        assertEquals(MIDNIGHT_UTC, confirmed.confirmedAt());
        verify(store).confirm(APPOINTMENT, PATIENT, 1, MIDNIGHT_UTC);
        verify(audit).append(SUBJECT, PATIENT, "PATIENT_APPOINTMENT_CONFIRM", "SUCCESS", MIDNIGHT_UTC);

        // DST transition instant is also passed through opaquely.
        PatientAppointment dstBooked = new PatientAppointment("appt-dst", 1, PATIENT, "MAIN",
                "Europe/London", DST_TRANSITION_UTC, AppointmentStatus.BOOKED, true, null);
        when(store.find("appt-dst", PATIENT)).thenReturn(Optional.of(dstBooked),
                Optional.of(dstBooked.confirmed(DST_TRANSITION_UTC, 2)));
        when(store.confirm("appt-dst", PATIENT, 1, DST_TRANSITION_UTC)).thenReturn(1);

        PatientAppointment dstConfirmed = service.confirm(SUBJECT, PATIENT, "appt-dst", 1, DST_TRANSITION_UTC);
        assertEquals(DST_TRANSITION_UTC, dstConfirmed.confirmedAt());
        verify(store).confirm("appt-dst", PATIENT, 1, DST_TRANSITION_UTC);
    }

    @Test
    void listPreservesFacilityTimeZonesAndMidnightStartsAsStored() {
        linked();
        PatientAppointment riyadhMidnight = new PatientAppointment("appt-ry", 1, PATIENT, "MAIN",
                "Asia/Riyadh", MIDNIGHT_UTC, AppointmentStatus.BOOKED, true, null);
        PatientAppointment newYorkMidnight = new PatientAppointment("appt-ny", 1, PATIENT, "EAST",
                "America/New_York", MIDNIGHT_UTC, AppointmentStatus.CHECKED_IN, true, null);
        when(store.forPatient(PATIENT)).thenReturn(List.of(riyadhMidnight, newYorkMidnight));

        List<PatientAppointment> result = service.listAppointments(SUBJECT, PATIENT, NOW);

        assertEquals(2, result.size());
        assertEquals("Asia/Riyadh", result.get(0).facilityTimeZone());
        assertEquals(MIDNIGHT_UTC, result.get(0).startsAt());
        assertEquals("America/New_York", result.get(1).facilityTimeZone());
        assertEquals(MIDNIGHT_UTC, result.get(1).startsAt());
    }

    // --- null/empty appointment id (opaque id input; lookup miss after auth) ---

    @Test
    void confirmWithNullAppointmentIdIsConcealedAsNotFoundAfterAuthorization() {
        linked();
        when(store.find(null, PATIENT)).thenReturn(Optional.empty());

        assertThrowsApi(404, "NOT_FOUND",
                () -> service.confirm(SUBJECT, PATIENT, null, 1, NOW));
        verify(store, never()).confirm(any(), any(), org.mockito.ArgumentMatchers.anyInt(), any());
    }

    @Test
    void notifyStatusChangeWithEmptyAppointmentIdIsConcealedAsNotFoundAfterAuthorization() {
        linked();
        when(store.find("", PATIENT)).thenReturn(Optional.empty());

        assertThrowsApi(404, "NOT_FOUND",
                () -> service.notifyStatusChange(SUBJECT, PATIENT, "", AppointmentStatus.CANCELLED, NOW));
        verify(gateway, never()).send(any(), any());
    }

    private static void assertThrowsApi(int status, String code,
                                        org.junit.jupiter.api.function.Executable action) {
        ApiException error = assertThrows(ApiException.class, action);
        assertEquals(status, error.status());
        assertEquals(code, error.code());
    }
}
