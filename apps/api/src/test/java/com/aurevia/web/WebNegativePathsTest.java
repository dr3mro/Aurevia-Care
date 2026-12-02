package com.aurevia.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.patient.PatientService;
import com.aurevia.scheduling.AppointmentService;
import com.aurevia.tenancy.FacilityService;

/**
 * WEB-04 / ARC-02 negative-path coverage for the {@code web} package.
 *
 * <p>These tests pin current, observable HTTP behavior at controller boundaries
 * with mocked domain services and the shared {@link ApiErrorHandler}. They do
 * not assert behavior that the code does not have today. All fixtures are
 * synthetic and contain no patient data.</p>
 */
class WebNegativePathsTest {

    private AppointmentService appointmentService;
    private PatientService patientService;
    private FacilityService facilityService;
    private MockMvc appointmentMvc;
    private MockMvc patientMvc;
    private MockMvc facilityMvc;

    /** Build isolated controller adapters with mocked services for each test. */
    @BeforeEach
    void setUp() {
        appointmentService = mock(AppointmentService.class);
        patientService = mock(PatientService.class);
        facilityService = mock(FacilityService.class);
        appointmentMvc = MockMvcBuilders.standaloneSetup(new AppointmentController(appointmentService))
                .setControllerAdvice(new ApiErrorHandler()).build();
        patientMvc = MockMvcBuilders.standaloneSetup(new PatientController(patientService))
                .setControllerAdvice(new ApiErrorHandler()).build();
        facilityMvc = MockMvcBuilders.standaloneSetup(new FacilityController(facilityService))
                .setControllerAdvice(new ApiErrorHandler()).build();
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

        patientMvc.perform(get("/api/v1/patients/patient-other-tenant"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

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

        facilityMvc.perform(get("/api/v1/facilities/FAC-OTHER"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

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
                .andExpect(status().isBadRequest());
        verifyNoInteractions(patientService);
    }
}
