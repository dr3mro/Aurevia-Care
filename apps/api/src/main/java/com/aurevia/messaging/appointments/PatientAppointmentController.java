package com.aurevia.messaging.appointments;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aurevia.api.ApiException;
import com.aurevia.tenant.TenantContext;

/**
 * Thin HTTP adapter for patient appointment self-service.
 *
 * <p>The authenticated subject comes from the request context; the patient
 * identifier is checked against a freshly verified link on every command inside
 * {@link com.aurevia.messaging.appointments.PatientAppointmentService}. Facts are
 * held in tenant-forced-RLS tables and the service arrives by constructor
 * injection; no port is assembled here. Push payloads are generic and contain no
 * clinical detail.</p>
 */
@RestController
@RequestMapping("/api/v1/patient/appointments")
public class PatientAppointmentController {

    private final PatientAppointmentService service;
    private final Clock clock;

    /**
     * Create the production route from the injected, tenant-scoped service.
     *
     * @param service composed patient appointment service
     * @param clock   shared application clock
     */
    @Autowired
    public PatientAppointmentController(PatientAppointmentService service, Clock clock) {
        this.service = service;
        this.clock = clock;
    }

    /**
     * Compatibility constructor for standalone HTTP guard tests that cannot use
     * Spring. It resolves to a stateless deny-all service and fails closed before
     * any store or provider is reached; Spring always selects the injected
     * constructor above.
     *
     * @param clock shared application clock
     */
    public PatientAppointmentController(Clock clock) {
        this(FailClosedPatientAppointmentPorts.deniedService(), clock);
    }

    /**
     * List the verified patient's appointments.
     *
     * @param patientId linked patient identifier
     * @return appointment projections with facility time zone and status
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/search")
    public List<PatientAppointment> search(@RequestBody AppointmentSearchRequest request) {
        return service.listAppointments(subject(), request.patientId(), now());
    }

    /**
     * Confirm one appointment against the caller's version.
     *
     * @param appointmentId appointment identifier
     * @param request       patient and version fields
     * @return the confirmed projection
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/{appointmentId}/confirm")
    public PatientAppointment confirm(@PathVariable String appointmentId,
                                      @RequestBody ConfirmRequest request) {
        return service.confirm(subject(), request.patientId(), appointmentId,
                request.expectedVersion(), now());
    }

    /**
     * Dispatch a generic status notice to the patient's active devices.
     *
     * @param appointmentId appointment that changed
     * @param request       patient and authoritative status
     * @return HTTP 204 when the command completes
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/{appointmentId}/notify")
    public ResponseEntity<Void> notify(@PathVariable String appointmentId,
                                       @RequestBody NotifyRequest request) {
        service.notifyStatusChange(subject(), request.patientId(), appointmentId,
                request.status(), now());
        return ResponseEntity.noContent().build();
    }

    /**
     * Register a device for generic status notifications.
     *
     * @param request patient, device identifier and provider token
     * @return HTTP 204 when the command completes
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/devices")
    public ResponseEntity<Void> register(@RequestBody DeviceRequest request) {
        service.registerDevice(subject(), request.patientId(), request.tokenId(),
                request.token(), now());
        return ResponseEntity.noContent().build();
    }

    /**
     * Revoke a device so it receives no further pushes.
     *
     * @param tokenId   device identifier
     * @param patientId linked patient identifier
     * @return HTTP 204 when the command completes
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/devices/{tokenId}/revoke")
    public ResponseEntity<Void> revoke(@PathVariable String tokenId,
                                       @RequestBody RevokeDeviceRequest request) {
        service.revokeDevice(subject(), request.patientId(), tokenId, now());
        return ResponseEntity.noContent().build();
    }

    /**
     * Record a provider's invalid-token disposition.
     *
     * @param tokenId   device identifier
     * @param patientId linked patient identifier
     * @param reason    non-sensitive disposition code
     * @return HTTP 204 when the command completes
     * @throws com.aurevia.api.ApiException when the delegated command is refused
     */
    @PostMapping("/devices/{tokenId}/invalid")
    public ResponseEntity<Void> invalidToken(@PathVariable String tokenId,
                                             @RequestBody InvalidTokenRequest request) {
        service.recordInvalidToken(subject(), request.patientId(), tokenId, request.reason(), now());
        return ResponseEntity.noContent().build();
    }

    /**
     * Read the authenticated subject, failing closed when no context is bound.
     *
     * @return the authenticated subject
     */
    private static String subject() {
        TenantContext context = TenantContext.current();
        if (context == null) {
            throw new ApiException(401, "UNAUTHENTICATED", "authentication required");
        }
        return context.subject();
    }

    /**
     * Read the server instant for this command.
     *
     * @return the current instant
     */
    private Instant now() {
        return clock.instant();
    }

    /**
     * Command to confirm one appointment.
     *
     * @param patientId       linked patient identifier
     * @param expectedVersion version the caller read
     * @return the confirmation request
     */
    public record ConfirmRequest(String patientId, int expectedVersion) {
    }

    /**
     * Command to dispatch a generic status notice.
     *
     * @param patientId linked patient identifier
     * @param status    authoritative patient-visible status
     * @return the notification request
     */
    public record NotifyRequest(String patientId, AppointmentStatus status) {
    }

    /**
     * Command to register a device.
     *
     * @param patientId linked patient identifier
     * @param tokenId   opaque device identifier
     * @param token     provider push token, never logged
     * @return the device registration request
     */
    public record DeviceRequest(String patientId, String tokenId, String token) {
    }

    /** Search command whose patient identifier stays out of the request URL. */
    public record AppointmentSearchRequest(String patientId) {
    }

    /** Revoke command whose patient identifier stays out of the request URL. */
    public record RevokeDeviceRequest(String patientId) {
    }

    /** Invalid-token disposition whose fields stay out of the request URL. */
    public record InvalidTokenRequest(String patientId, String reason) {
    }
}
