package com.aurevia.finance;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.finance.FinanceContract.Invoice;
import com.aurevia.finance.FinanceContract.InvoiceState;
import com.aurevia.finance.FinanceContract.View;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/** ARC-03 HTTP adapter for the finance invoice list: authentication, authorization and error mapping. */
class InvoiceListControllerTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ID_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String CREATED_A = "2026-11-20T09:07:06Z";

    private FinanceService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(FinanceService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new FinanceController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static View view() {
        Invoice invoice = new Invoice(ID_A, 1, PATIENT, "USD", InvoiceState.DRAFT, 1300L,
                0L, 0L, 0L, 1300L, null, Instant.parse(CREATED_A), null, null, null);
        return new View(invoice, List.of(), List.of());
    }

    @Test
    void withoutLoginReturns401() throws Exception {
        mvc.perform(post("/api/v1/finance/invoices/search")
                        .contentType(MediaType.APPLICATION_JSON).content("{}")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void forbiddenRoleReturns403() throws Exception {
        when(service.list(isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing finance permission"));
        mvc.perform(post("/api/v1/finance/invoices/search")
                        .contentType(MediaType.APPLICATION_JSON).content("{}")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void badLimitReturns422() throws Exception {
        when(service.list(isNull(), eq("999"), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_LIMIT", "limit must be 1-200"));
        mvc.perform(post("/api/v1/finance/invoices/search")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"limit\":\"999\"}")
                        .header("X-Synthetic-Subject", "finance-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_LIMIT"));
    }

    @Test
    void validRequestReturnsPage() throws Exception {
        when(service.list(isNull(), isNull(), isNull(), isNull())).thenReturn(
                new InvoicePage(List.of(view()), CREATED_A + ":" + ID_A));
        mvc.perform(post("/api/v1/finance/invoices/search")
                        .contentType(MediaType.APPLICATION_JSON).content("{}")
                        .header("X-Synthetic-Subject", "finance-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].invoice.id").value(ID_A))
                .andExpect(jsonPath("$.items[0].invoice.state").value("draft"))
                .andExpect(jsonPath("$.nextCursor").value(CREATED_A + ":" + ID_A));
    }

    @Test
    void cursorLimitStatusAndPatientIdArePassedThrough() throws Exception {
        when(service.list(any(), any(), any(), any())).thenReturn(new InvoicePage(List.of(), null));
        mvc.perform(post("/api/v1/finance/invoices/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"cursor\":\"" + CREATED_A + ":" + ID_A + "\","
                                + "\"limit\":\"25\",\"status\":\"issued\","
                                + "\"patientId\":\"" + PATIENT + "\"}")
                        .header("X-Synthetic-Subject", "finance-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk());
        verify(service).list(CREATED_A + ":" + ID_A, "25", "issued", PATIENT);
    }
}
