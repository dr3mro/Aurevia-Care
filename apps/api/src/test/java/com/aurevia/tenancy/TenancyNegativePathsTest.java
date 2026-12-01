package com.aurevia.tenancy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.FacilityController;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Negative and tenant-isolation paths for the {@code tenancy} package that the
 * neighbouring {@link FacilityServiceTest}, {@link FacilityListServiceTest} and
 * {@link FacilityListControllerTest} do not already assert.
 *
 * <p>Only behaviour present in {@link FacilityService} and
 * {@link FacilityController} today is exercised: missing, too-short, blank and
 * empty codes; inactive membership and missing permission on the single-record
 * read; cross-tenant concealment as a not-found outcome that never reveals the
 * foreign identifier; and the HTTP status/code mapping for the facility routes.
 * Name, time-zone, duplicate-code, inactive-membership-on-create and
 * missing-permission-on-create paths are already covered by
 * {@link FacilityServiceTest} and are not duplicated here. Stale-version and
 * idempotency-key behaviour is not implemented in this package and is reported
 * under the notes file instead of being invented here.</p>
 */
class TenancyNegativePathsTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String FOREIGN_CODE = "FOREIGN";

    private FacilityRepository repository;
    private TransactionTemplate transactions;
    private FacilityService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        repository = mock(FacilityRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new FacilityService(repository, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, "admin-a", TenantContext.PURPOSE, "corr-1"));

        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new FacilityController(mock(FacilityService.class)))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorize() {
        when(repository.hasActiveMembership("admin-a")).thenReturn(true);
        when(repository.activeRoles("admin-a")).thenReturn(List.of("tenant_admin"));
    }

    // --- service-level negative paths that are not yet covered ---

    @Test
    void getDeniesInactiveMembership() {
        when(repository.hasActiveMembership("admin-a")).thenReturn(false);
        ApiException failure = assertThrows(ApiException.class, () -> service.get("MAIN"));
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
    }

    @Test
    void getDeniesMissingPermission() {
        when(repository.hasActiveMembership("admin-a")).thenReturn(true);
        when(repository.activeRoles("admin-a")).thenReturn(List.of("reception"));
        ApiException failure = assertThrows(ApiException.class, () -> service.get("MAIN"));
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
    }

    @Test
    void getConcealsMissingFacilityAsNotFound() {
        authorize();
        // A code that exists only in another tenant is indistinguishable from an
        // unknown code once forced row-level security has filtered it out.
        when(repository.findByCode(FOREIGN_CODE)).thenReturn(Optional.empty());
        ApiException failure = assertThrows(ApiException.class, () -> service.get(FOREIGN_CODE));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        assertEquals("facility not found", failure.getMessage());
    }

    @Test
    void createRejectsBlankCode() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("   ", "Name"));
        assertEquals(422, failure.status());
        assertEquals("INVALID_CODE", failure.code());
    }

    @Test
    void createRejectsShortCode() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("A", "Name"));
        assertEquals(422, failure.status());
        assertEquals("INVALID_CODE", failure.code());
    }

    @Test
    void createRejectsEmptyCode() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("", "Name"));
        assertEquals(422, failure.status());
        assertEquals("INVALID_CODE", failure.code());
    }

    // --- HTTP mapping through the facility controller ---

    @Test
    void getWithoutLoginReturns401() throws Exception {
        MockMvc localMvc = mvc;
        localMvc.perform(get("/api/v1/facilities/MAIN")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void getForbiddenRoleReturns403() throws Exception {
        FacilityService mocked = mock(FacilityService.class);
        MockMvc localMvc = buildMvc(mocked);
        when(mocked.get(anyString()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing action permission"));
        localMvc.perform(get("/api/v1/facilities/MAIN")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void getMissingFacilityReturns404() throws Exception {
        FacilityService mocked = mock(FacilityService.class);
        MockMvc localMvc = buildMvc(mocked);
        when(mocked.get(anyString()))
                .thenThrow(new ApiException(404, "NOT_FOUND", "facility not found"));
        localMvc.perform(get("/api/v1/facilities/MAIN")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("facility not found"));
    }

    @Test
    void createWithoutLoginReturns401() throws Exception {
        mvc.perform(post("/api/v1/facilities")
                        .contentType("application/json")
                        .content("{\"code\":\"MAIN\",\"name\":\"Name\"}")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void createForbiddenRoleReturns403() throws Exception {
        FacilityService mocked = mock(FacilityService.class);
        MockMvc localMvc = buildMvc(mocked);
        when(mocked.create(any(), any(), any()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing action permission"));
        localMvc.perform(post("/api/v1/facilities")
                        .contentType("application/json")
                        .content("{\"code\":\"MAIN\",\"name\":\"Name\"}")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void createDuplicateReturns409() throws Exception {
        FacilityService mocked = mock(FacilityService.class);
        MockMvc localMvc = buildMvc(mocked);
        when(mocked.create(any(), any(), any()))
                .thenThrow(new ApiException(409, "CONFLICT", "facility code already exists"));
        localMvc.perform(post("/api/v1/facilities")
                        .contentType("application/json")
                        .content("{\"code\":\"MAIN\",\"name\":\"Name\"}")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));
    }

    @Test
    void createInvalidCodeReturns422() throws Exception {
        FacilityService mocked = mock(FacilityService.class);
        MockMvc localMvc = buildMvc(mocked);
        when(mocked.create(any(), any(), any()))
                .thenThrow(new ApiException(422, "INVALID_CODE", "code must be 2-32 uppercase letters, digits, - or _"));
        localMvc.perform(post("/api/v1/facilities")
                        .contentType("application/json")
                        .content("{\"code\":\"main\",\"name\":\"Name\"}")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
    }

    @Test
    void getInvalidTenantSelectionReturns422() throws Exception {
        mvc.perform(get("/api/v1/facilities/MAIN")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", "not-a-uuid"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_TENANT_SELECTION"));
    }

    private MockMvc buildMvc(FacilityService service) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        return MockMvcBuilders.standaloneSetup(new FacilityController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }
}
