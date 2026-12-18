package com.aurevia.exchange.release;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * HTTP adapter edge cases for {@link PatientReleasedRevisionsController} (XCH-01 bounded disclosure,
 * ARC-02 tenant isolation/fail-closed).
 *
 * <p>The controller is a thin adapter: it passes the path {@code patientId} to
 * {@link ReleaseService#visibleRevisions(String)} and returns the result. These tests pin the real
 * HTTP mapping and argument passthrough with a mocked service; service/repository/RLS behavior is
 * covered by {@code com.aurevia.it.exchangerelease.ReleaseServiceTest} and
 * {@code com.aurevia.it.exchangerelease.PatientReleasedRevisionsControllerHttpTest}.</p>
 *
 * <p>Requested templated cases that are not applicable to this endpoint (no fabricated test):
 * stale version / If-Match is N/A because this is a GET read with no version precondition and no
 * {@code If-Match} input on the controller or {@code visibleRevisions(String)} (nearest real
 * protection: none needed for a read; mutable release commands use version preconditions in
 * {@link ReleaseService}); idempotency key same/twice/concurrent is N/A because there is no
 * {@code Idempotency-Key} or idempotency input and GET is read-only (nearest real protection: no
 * mutation to dedupe); midnight/DST/facility-time-zone is N/A because there is no date/time or
 * facility-time-zone request field (nearest real protection: {@code ReleaseService} uses the
 * injected {@link java.time.Clock} for visibility filtering, not a request time). Null/empty
 * path-segment patientId is not representable as this MockMvc route variable; null and invalid-id
 * rejection are covered by {@code ReleaseServiceTest.correctRejectsNullAndInvalidInputs}. The
 * templated "identifier from another tenant must look like not found" case does not apply as a 404:
 * {@code ReleaseService.visibleRevisions} denies an unauthorized/other-chart caller with 403
 * FORBIDDEN (real behavior), and an authorized caller with no currently visible revisions receives
 * 200 with an empty list. Mock-based tests here prove only controller HTTP mapping/passthrough, not
 * PostgreSQL FORCE RLS or tenant-row concealment; nearest real isolation proof is the real-PostgreSQL
 * integration coverage ({@code PatientReleasedRevisionsControllerHttpTest}) and tenant-scoped
 * repository/RLS on release tables.</p>
 */
class PatientReleasedRevisionsControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ARABIC_RTL_EMOJI = "مريض-\u200Fid-12\u202C-😀";

    private ReleaseService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(ReleaseService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new PatientReleasedRevisionsController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void unauthenticatedReturns401() throws Exception {
        // ARC-02 fail closed: missing subject means no tenant context reaches the service.
        mvc.perform(get("/api/v1/patients/" + PATIENT + "/released-revisions")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void invalidPatientIdMapsTo422() throws Exception {
        // Controller passes the path value through; service rejects malformed/non-UUID input.
        when(service.visibleRevisions(eq("not-a-uuid")))
                .thenThrow(new ApiException(422, "INVALID_PATIENT_ID", "patient id must be a UUID"));

        mvc.perform(get("/api/v1/patients/not-a-uuid/released-revisions")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PATIENT_ID"));

        verify(service).visibleRevisions("not-a-uuid");
    }

    @Test
    void boundaryAndUnicodePatientIdsPassThroughAndMap422() throws Exception {
        // Space-only, maximum-length opaque value, and Arabic/RTL/emoji values are invalid patient ids;
        // the controller must pass the exact value through and map the service 422 unchanged.
        String spaceOnly = " ";
        String maxLengthOpaque = "p".repeat(500);

        for (String value : List.of(spaceOnly, maxLengthOpaque, ARABIC_RTL_EMOJI)) {
            when(service.visibleRevisions(eq(value)))
                    .thenThrow(new ApiException(422, "INVALID_PATIENT_ID", "patient id must be a UUID"));

            mvc.perform(get("/api/v1/patients/{patientId}/released-revisions", value)
                            .header("X-Synthetic-Subject", "clinician-a")
                            .header("X-Active-Organization", ORG))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.code").value("INVALID_PATIENT_ID"));

            verify(service).visibleRevisions(value);
        }
    }

    @Test
    void wrongRoleOrMissingMembershipDeniedAs403() throws Exception {
        // ARC-02 / XCH-01: wrong-role and no-chart-link callers are denied by the service.
        when(service.visibleRevisions(eq(PATIENT)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing action permission"));

        mvc.perform(get("/api/v1/patients/" + PATIENT + "/released-revisions")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(service).visibleRevisions(PATIENT);
    }

    @Test
    void otherChartOrUnauthorizedCallerDeniedAndNoVisibleRevisionsReturnEmptyList() throws Exception {
        // ARC-02 / XCH-01: the service denies a caller with no verified link/role (403). This is the
        // real behavior for an other-chart/other-tenant subject (not a 404). Separately, an
        // authorized caller with no currently visible revisions receives an empty list; this mock
        // proves only HTTP mapping/passthrough, not PostgreSQL FORCE RLS row concealment.
        when(service.visibleRevisions(eq(PATIENT)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "no active membership"));

        mvc.perform(get("/api/v1/patients/" + PATIENT + "/released-revisions")
                        .header("X-Synthetic-Subject", "other-tenant-user")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        when(service.visibleRevisions(eq(PATIENT))).thenReturn(List.of());

        mvc.perform(get("/api/v1/patients/" + PATIENT + "/released-revisions")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void authorizedReaderReturnsVisibleRevisions() throws Exception {
        when(service.visibleRevisions(eq(PATIENT))).thenReturn(List.of("REV-1", "REV-2"));

        mvc.perform(get("/api/v1/patients/" + PATIENT + "/released-revisions")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0]").value("REV-1"))
                .andExpect(jsonPath("$[1]").value("REV-2"));

        verify(service).visibleRevisions(PATIENT);
    }
}
