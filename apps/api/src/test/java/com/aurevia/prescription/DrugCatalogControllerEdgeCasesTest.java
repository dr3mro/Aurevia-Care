package com.aurevia.prescription;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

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
import com.aurevia.audit.AuditAppender;
import com.aurevia.catalog.MedicationCatalogVersion;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * HTTP-level edge-case coverage for {@link DrugCatalogController} (RX-01, ARC-02).
 *
 * <p>Requests travel through the real controller, {@link PrescriptionService}, request
 * validation, tenant interceptor and error handler with a mocked repository, audit appender
 * and transaction template. Assertions pin current observable behavior only and use synthetic
 * identifiers/data.</p>
 *
 * <p>Not applicable by contract (no real input exists, so no test is fabricated): these GET
 * endpoints carry no idempotency-key field and no If-Match/stale-version precondition (no
 * draft mutation, no versioned command). No resource identifier is accepted in the path; tenant
 * isolation is enforced by {@link TenantContext} and PostgreSQL FORCE RLS. A mock-empty result
 * would prove only a service concealment decision, not RLS; real tenant/FORCE RLS isolation is
 * proven by real-PostgreSQL integration tests (catalog reads carry no resource id, so no
 * cross-tenant identifier lookup exists on this endpoint). No date/time or facility-time-zone
 * request field exists (midnight/DST/facility-timezone cases are N/A); the nearest real
 * protection is the fixed {@link Clock} instant used by catalog effective-window evaluation,
 * already covered at service level in {@link PrescriptionServiceEdgeCasesTest}. The DST-clock
 * smoke test below confirms deterministic fixed-clock wiring only, not timezone handling.</p>
 */
class DrugCatalogControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String CLINICIAN = "clinician-1";
    private static final String RECEPTION = "reception-1";
    private static final Instant AT = Instant.parse("2026-11-19T00:00:00Z");
    private static final Instant DST_SPRING_FORWARD = Instant.parse("2026-03-08T07:00:00Z");

    private PrescriptionRepository repository;
    private AuditAppender audit;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = buildMvc(Clock.fixed(AT, ZoneOffset.UTC));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private MockMvc buildMvc(Clock clock) {
        repository = mock(PrescriptionRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());

        PrescriptionService service = new PrescriptionService(repository, new PrescriptionActions(), transactions, audit,
                clock);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        return MockMvcBuilders.standaloneSetup(new DrugCatalogController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    private void authorizeClinician() {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(true);
        when(repository.activeRoles(CLINICIAN)).thenReturn(List.of("clinician"));
    }

    private void stubEmptyCatalog() {
        when(repository.loadCatalog()).thenReturn(List.of());
    }

    private void stubEmptyVersionedCatalog() {
        when(repository.currentCatalogVersion())
                .thenReturn(new MedicationCatalogVersion(1, "synthetic-market", AT, "v1"));
        when(repository.loadMedicationCatalog()).thenReturn(List.of());
    }

    @Test
    void searchRejectsMissingSubjectOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).loadCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }

    @Test
    void searchWithVersionRejectsMissingSubjectOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).currentCatalogVersion();
        verify(repository, never()).loadMedicationCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }

    @Test
    void searchRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(RECEPTION)).thenReturn(true);
        when(repository.activeRoles(RECEPTION)).thenReturn(List.of("reception"));

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", RECEPTION)
                        .header("X-Active-Organization", ORG)
                        .param("query", "amox"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("DENIED"));
    }

    @Test
    void searchWithVersionRejectsWrongRoleOverHttp() throws Exception {
        when(repository.hasActiveMembership(RECEPTION)).thenReturn(true);
        when(repository.activeRoles(RECEPTION)).thenReturn(List.of("reception"));

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", RECEPTION)
                        .header("X-Active-Organization", ORG)
                        .param("query", "amox"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).currentCatalogVersion();
        verify(repository, never()).loadMedicationCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("DENIED"));
    }

    @Test
    void searchWithVersionRejectsInactiveMembershipOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(false);

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).activeRoles(anyString());
        verify(repository, never()).currentCatalogVersion();
        verify(repository, never()).loadMedicationCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("DENIED"));
    }

    @Test
    void searchRejectsInactiveMembershipOverHttp() throws Exception {
        when(repository.hasActiveMembership(CLINICIAN)).thenReturn(false);

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verify(repository, never()).activeRoles(anyString());
        verify(repository, never()).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("DENIED"));
    }

    @Test
    void searchAcceptsAbsentQueryAndFormulationOverHttp() throws Exception {
        authorizeClinician();
        stubEmptyCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        verify(repository).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }

    @Test
    void searchAcceptsBlankQueryAndFormulationOverHttp() throws Exception {
        authorizeClinician();
        stubEmptyCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", "   ")
                        .param("formulation", " "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        verify(repository).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }

    @Test
    void searchWithVersionAcceptsAbsentQueryAndFormulationOverHttp() throws Exception {
        authorizeClinician();
        stubEmptyVersionedCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version.version").value(1))
                .andExpect(jsonPath("$.items.length()").value(0));

        verify(repository).currentCatalogVersion();
        verify(repository).loadMedicationCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }

    @Test
    void searchAcceptsMaxLengthQueryAndFormulationOverHttp() throws Exception {
        String maxQuery = "q".repeat(128);
        String maxFormulation = "f".repeat(64);
        assertEquals(128, maxQuery.length());
        assertEquals(64, maxFormulation.length());
        authorizeClinician();
        stubEmptyCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", maxQuery)
                        .param("formulation", maxFormulation))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        verify(repository).loadCatalog();
    }

    @Test
    void searchWithVersionAcceptsMaxLengthQueryAndFormulationOverHttp() throws Exception {
        String maxQuery = "q".repeat(128);
        String maxFormulation = "f".repeat(64);
        authorizeClinician();
        stubEmptyVersionedCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", maxQuery)
                        .param("formulation", maxFormulation))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));

        verify(repository).currentCatalogVersion();
        verify(repository).loadMedicationCatalog();
    }

    @Test
    void searchRejectsOversizedQueryOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", "q".repeat(129)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_QUERY"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).loadCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }

    @Test
    void searchRejectsOversizedFormulationOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("formulation", "f".repeat(65)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_FORMULATION"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).loadCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }

    @Test
    void searchWithVersionRejectsOversizedQueryOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", "q".repeat(129)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_QUERY"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).currentCatalogVersion();
        verify(repository, never()).loadMedicationCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }

    @Test
    void searchAcceptsArabicRtlAndEmojiQueryOverHttp() throws Exception {
        String unicode = "باراسيتامول\u200F🙂";
        authorizeClinician();
        stubEmptyCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", unicode)
                        .param("formulation", "tablet\u200F"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        verify(repository).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }

    @Test
    void searchWithVersionAcceptsArabicRtlAndEmojiQueryOverHttp() throws Exception {
        String unicode = "باراسيتامول\u200F🙂";
        authorizeClinician();
        stubEmptyVersionedCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", unicode))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));

        verify(repository).currentCatalogVersion();
        verify(repository).loadMedicationCatalog();
    }


    @Test
    void searchWithVersionAcceptsBlankQueryAndFormulationOverHttp() throws Exception {
        authorizeClinician();
        stubEmptyVersionedCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", "   ")
                        .param("formulation", " "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));

        verify(repository).currentCatalogVersion();
        verify(repository).loadMedicationCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }

    @Test
    void searchWithVersionRejectsOversizedFormulationOverHttp() throws Exception {
        mvc.perform(get("/api/v1/drug-catalog/search-with-version")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("formulation", "f".repeat(65)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_FORMULATION"));

        verify(repository, never()).hasActiveMembership(anyString());
        verify(repository, never()).currentCatalogVersion();
        verify(repository, never()).loadMedicationCatalog();
        verify(audit, never()).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                anyString());
    }
    /**
     * No date/time or facility-time-zone request field exists on catalog search (N/A). This
     * deterministic fixed-clock wiring smoke test confirms controller behavior at a DST
     * spring-forward instant; it does not claim timezone request-field coverage.
     */
    @Test
    void searchRemainsStableAtDstSpringForwardInstantOverHttp() throws Exception {
        mvc = buildMvc(Clock.fixed(DST_SPRING_FORWARD, ZoneOffset.UTC));
        authorizeClinician();
        stubEmptyCatalog();

        mvc.perform(get("/api/v1/drug-catalog/search")
                        .header("X-Synthetic-Subject", CLINICIAN)
                        .header("X-Active-Organization", ORG)
                        .param("query", "amox"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        verify(repository).loadCatalog();
        verify(audit).append(any(), eq(PrescriptionActions.SEARCH_CATALOG), eq(PrescriptionActions.SEARCH_CATALOG),
                eq("PRESCRIPTION_DRAFT"), eq("PRESCRIPTION_DRAFT"), eq("CATALOG"), eq("SUCCESS"));
    }
}
