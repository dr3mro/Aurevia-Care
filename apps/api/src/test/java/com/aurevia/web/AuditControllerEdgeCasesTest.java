package com.aurevia.web;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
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
import com.aurevia.audit.AuditEvent;
import com.aurevia.audit.AuditPage;
import com.aurevia.audit.AuditService;
import com.aurevia.tenant.TenantContext;

/**
 * Controller-boundary edge cases for the audit query adapter (WEB-04, ARC-02).
 *
 * <p>The real {@link AuditController} runs in standalone MockMvc with a mocked
 * {@link AuditService} and the real {@link ApiErrorHandler}, so assertions pin
 * only today's observable HTTP binding and error mapping. Synthetic fixtures only;
 * no PHI, no secrets.</p>
 *
 * <p>Not applicable at this boundary (documented, not faked): no stale-version or
 * {@code If-Match} precondition exists (GET has no versioned mutation); no
 * idempotency key exists and no concurrent/double-submit mutation is performed
 * (read-only GET; the server-side audit append is service-owned and covered by
 * service/integration tests); no cross-tenant resource identifier parameter exists
 * (isolation is enforced by {@link TenantContext} and PostgreSQL FORCE RLS, proven
 * by {@code AuditQueryTest} and service tests, not by a fabricated id argument);
 * no facility-time-zone field exists (only UTC instants, which {@link AuditService}
 * normalizes via {@link java.time.Instant#parse}).</p>
 */
class AuditControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String SUBJECT = "synthetic-admin";

    private AuditService service;
    private MockMvc mvc;

    /** Builds standalone MockMvc with the real controller, error handler and synthetic-auth interceptor. */
    @BeforeEach
    void setUp() {
        service = mock(AuditService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new AuditController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    /** Clears thread-bound tenant context so no identity leaks between tests. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static AuditPage emptyPage() {
        return new AuditPage(List.of(), null);
    }

    private static AuditPage onePage() {
        AuditEvent event = new AuditEvent("evt-1", "2026-03-29T00:00:00Z", "synthetic-actor",
                "FACILITY_CREATE", "FACILITY", "fac-1", "FACILITY_ADMIN", "FACILITY",
                "corr-1", "SUCCESS", 7L);
        return new AuditPage(List.of(event), "7");
    }

    /**
     * Missing query params bind as null and are delegated unchanged; the controller
     * does not apply defaults (service owns that).
     */
    @Test
    void missingQueryParamsDelegateNulls() throws Exception {
        when(service.query(isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenReturn(emptyPage());

        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events").isArray())
                .andExpect(jsonPath("$.events.length()").value(0))
                .andExpect(jsonPath("$.nextCursor").doesNotExist());

        verify(service).query(isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), isNull());
    }

    /**
     * Empty-string query params are passed through as empty strings (Spring binds a
     * present-but-empty param as ""); controller does not normalize them.
     */
    @Test
    void emptyStringQueryParamsArePassedThrough() throws Exception {
        when(service.query(eq(""), eq(""), eq(""), eq(""), eq(""), eq(""), eq("")))
                .thenReturn(emptyPage());

        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("cursor", "")
                        .param("limit", "")
                        .param("action", "")
                        .param("outcome", "")
                        .param("resourceType", "")
                        .param("from", "")
                        .param("to", ""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events.length()").value(0));

        verify(service).query(eq(""), eq(""), eq(""), eq(""), eq(""), eq(""), eq(""));
    }

    /**
     * Maximum-length (64 char) filter values and boundary cursor/limit values are
     * delegated unchanged; controller does not reject them.
     */
    @Test
    void maxLengthFiltersAndBoundaryValuesPassThrough() throws Exception {
        String maxFilter = "A".repeat(64);
        when(service.query(eq("1"), eq("200"), eq(maxFilter), eq(maxFilter), eq(maxFilter),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z")))
                .thenReturn(onePage());

        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("cursor", "1")
                        .param("limit", "200")
                        .param("action", maxFilter)
                        .param("outcome", maxFilter)
                        .param("resourceType", maxFilter)
                        .param("from", "2026-03-29T00:00:00Z")
                        .param("to", "2026-03-29T01:00:00Z"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events[0].seq").value(7))
                .andExpect(jsonPath("$.nextCursor").value("7"));

        verify(service).query(eq("1"), eq("200"), eq(maxFilter), eq(maxFilter), eq(maxFilter),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z"));
    }

    /**
     * Arabic text, a right-to-left mark and emoji in filter fields are passed through
     * by the controller (no mangling) and, when the service rejects them, the 422
     * error body is mapped with the stable code and no sensitive detail.
     */
    @Test
    void unicodeFiltersPassThroughAndRejectionMapped() throws Exception {
        String arabic = "تدقيق";
        when(service.query(isNull(), isNull(), eq(arabic), isNull(), isNull(), isNull(), isNull()))
                .thenReturn(emptyPage());

        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("action", arabic))
                .andExpect(status().isOk());
        verify(service).query(isNull(), isNull(), eq(arabic), isNull(), isNull(), isNull(), isNull());

        when(service.query(isNull(), isNull(), isNull(), eq("OK\u200F"), isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_OUTCOME", "outcome has invalid characters"));
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("outcome", "OK\u200F"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_OUTCOME"))
                .andExpect(jsonPath("$.message").value("outcome has invalid characters"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());

        when(service.query(isNull(), isNull(), isNull(), isNull(), eq("TYPE😀"), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_RESOURCETYPE", "resourceType has invalid characters"));
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("resourceType", "TYPE😀"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_RESOURCETYPE"))
                .andExpect(jsonPath("$.message").value("resourceType has invalid characters"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());
    }

    /**
     * Invalid cursor/limit/instant values rejected by the service are mapped to the
     * stable 422 contract body (WEB-04 error shape).
     */
    @Test
    void invalidInputsMappedTo422() throws Exception {
        when(service.query(eq("0"), isNull(), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_CURSOR", "cursor must be a positive sequence number"));
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("cursor", "0"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CURSOR"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());

        when(service.query(isNull(), eq("201"), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_LIMIT", "limit must be 1-200"));
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("limit", "201"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_LIMIT"));

        when(service.query(isNull(), isNull(), isNull(), isNull(), isNull(), eq("nope"), isNull()))
                .thenThrow(new ApiException(422, "INVALID_FROM", "from must be a UTC instant"));
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("from", "nope"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_FROM"));
    }

    /**
     * A wrong-role / no-active-membership denial from the service is mapped to 403
     * with the stable code. Real role enforcement is service-owned and proven by
     * {@code AuditServiceTest}/{@code AuditQueryTest}; this pins the HTTP mapping.
     */
    @Test
    void wrongRoleOrNoMembershipDeniedAs403() throws Exception {
        when(service.query(isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing audit permission"));

        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("missing audit permission"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());
    }

    /**
     * An unauthenticated request is rejected at the interceptor boundary before the
     * service is called (WEB-04/ARC-02 fail closed).
     */
    @Test
    void unauthenticatedRequestRejected() throws Exception {
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));

        verifyNoInteractions(service);
    }

    /**
     * Midnight, DST-spring-forward moment and explicit facility-local offset instants
     * are passed through unchanged by the controller; normalization to UTC is the
     * service's responsibility (nearest real protection: {@code Instant.parse}).
     * No facility-time-zone field exists on this endpoint.
     */
    @Test
    void offsetMidnightAndDstInstantStringsPassThrough() throws Exception {
        when(service.query(isNull(), isNull(), isNull(), isNull(), isNull(),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z")))
                .thenReturn(emptyPage());
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("from", "2026-03-29T00:00:00Z")
                        .param("to", "2026-03-29T01:00:00Z"))
                .andExpect(status().isOk());
        verify(service).query(isNull(), isNull(), isNull(), isNull(), isNull(),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z"));

        // +02:00 offset (facility-local representation) is passed through as received.
        when(service.query(isNull(), isNull(), isNull(), isNull(), isNull(),
                eq("2026-03-29T02:00:00+02:00"), eq("2026-03-29T03:00:00+02:00")))
                .thenReturn(emptyPage());
        mvc.perform(get("/api/v1/audit-events")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .param("from", "2026-03-29T02:00:00+02:00")
                        .param("to", "2026-03-29T03:00:00+02:00"))
                .andExpect(status().isOk());
        verify(service).query(isNull(), isNull(), isNull(), isNull(), isNull(),
                eq("2026-03-29T02:00:00+02:00"), eq("2026-03-29T03:00:00+02:00"));
    }
}
