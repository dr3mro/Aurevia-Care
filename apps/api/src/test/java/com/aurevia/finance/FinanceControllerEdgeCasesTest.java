package com.aurevia.finance;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import com.aurevia.finance.FinanceContract.CreateInvoiceRequest;
import com.aurevia.finance.FinanceContract.EntryRequest;
import com.aurevia.finance.FinanceContract.EntryType;
import com.aurevia.finance.FinanceContract.Invoice;
import com.aurevia.finance.FinanceContract.InvoiceState;
import com.aurevia.finance.FinanceContract.LineRequest;
import com.aurevia.finance.FinanceContract.View;
import com.aurevia.finance.FinanceContract.VoidRequest;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;
import tools.jackson.databind.ObjectMapper;

/**
 * Controller-boundary edge cases for FIN-01 finance HTTP adapter (ARC-02 non-disclosure and
 * preconditions). The real {@link FinanceController} runs in standalone MockMvc with a mocked
 * {@link FinanceService}; assertions pin only today's observable HTTP mapping and delegation.
 *
 * <p>Not applicable at this boundary (documented, not faked): there is no {@code Idempotency-Key}
 * header and no concurrent controller test; durable replay/deduplication is owned by
 * {@link FinanceService#postEntry} (covered by {@code FinanceNegativePathsTest} and
 * {@code FinanceServiceEdgeCasesTest}). No facility-time-zone or date-time field exists on finance
 * commands; only the list cursor carries an {@link Instant} string, so midnight/DST UTC cursor
 * pass-through is covered and facility time zones are N/A. No production code, existing test,
 * contract or migration is changed. All identifiers and values are synthetic.</p>
 */
class FinanceControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String SUBJECT = "finance-a";
    private static final String ID_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String CREATED_A = "2026-11-20T09:07:06Z";

    private FinanceService service;
    private MockMvc mvc;
    private ObjectMapper mapper;

    @BeforeEach
    void setUp() {
        service = mock(FinanceService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mapper = new ObjectMapper();
        mvc = MockMvcBuilders.standaloneSetup(new FinanceController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static View view(String id) {
        Invoice invoice = new Invoice(id, 2, PATIENT, "USD", InvoiceState.ISSUED, 1300L,
                0L, 0L, 0L, 1300L, null, Instant.parse(CREATED_A), Instant.parse(CREATED_A), null, null);
        return new View(invoice, List.of(), List.of());
    }

    private static View draftView() {
        Invoice invoice = new Invoice(ID_A, 1, PATIENT, "USD", InvoiceState.DRAFT, 500L,
                0L, 0L, 0L, 500L, "SRV-1", Instant.parse(CREATED_A), null, null, null);
        return new View(invoice, List.of(), List.of());
    }

    /** Missing authentication is rejected at the boundary for read and mutating endpoints. */
    @Test
    void unauthenticatedRequestsReturn401() throws Exception {
        mvc.perform(get("/api/v1/finance/invoices/" + ID_A).header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(get("/api/v1/finance/reconciliation").header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices").header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/issue")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/credits")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/refunds")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        verifyNoInteractions(service);
    }

    /** A wrong-role denial from the service maps to 403 with the stable code on covered endpoints. */
    @Test
    void wrongRoleDeniedReturns403() throws Exception {
        ApiException denied = new ApiException(403, "FORBIDDEN", "missing finance permission");
        when(service.create(any())).thenThrow(denied);
        when(service.get(any())).thenThrow(denied);
        when(service.issue(any(), any(Integer.class))).thenThrow(denied);
        when(service.postEntry(any(), any(), any(), any(Integer.class))).thenThrow(denied);
        when(service.voidInvoice(any(), any(), any(Integer.class))).thenThrow(denied);
        when(service.reconcile()).thenThrow(denied);

        mvc.perform(post("/api/v1/finance/invoices")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":\"" + PATIENT + "\",\"currency\":\"USD\","
                                + "\"items\":[{\"description\":\"fee\",\"quantity\":1,\"unitAmountMinor\":100}]}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(get("/api/v1/finance/invoices/" + ID_A)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/issue")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        String entryBody = "{\"amountMinor\":100,\"reference\":\"R-1\",\"reason\":\"synthetic\",\"approverSubject\":\"admin-1111\"}";
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(entryBody))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/credits")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(entryBody))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/refunds")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(entryBody))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"synthetic cancellation\",\"approverSubject\":\"admin-1111\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(get("/api/v1/finance/reconciliation")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * A non-member tenant gets the same fixed 404 as a missing id (ARC-02 non-disclosure). The
     * controller maps the service's fixed message without leaking existence or tenant data.
     */
    @Test
    void otherTenantIdConcealedAs404() throws Exception {
        ApiException notFound = new ApiException(404, "NOT_FOUND", "invoice not found");
        when(service.get(ID_A)).thenThrow(notFound);
        when(service.issue(eq(ID_A), any(Integer.class))).thenThrow(notFound);
        when(service.postEntry(eq(ID_A), any(), any(), any(Integer.class))).thenThrow(notFound);
        when(service.voidInvoice(eq(ID_A), any(), any(Integer.class))).thenThrow(notFound);

        mvc.perform(get("/api/v1/finance/invoices/" + ID_A)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("invoice not found"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/issue")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("invoice not found"));

        String entryBody = "{\"amountMinor\":100,\"reference\":\"R-404\",\"reason\":null,\"approverSubject\":null}";
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(entryBody))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("invoice not found"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"synthetic cancellation\",\"approverSubject\":\"admin-1111\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("invoice not found"));
    }

    /**
     * Stale-version and missing/malformed If-Match preconditions are mapped at the controller
     * boundary for mutating endpoints that require a version (issue already covered in
     * FinanceNegativePathsTest; this covers payment 412 + missing/blank/malformed/0/weak valid
     * and void missing/malformed If-Match).
     */
    @Test
    void staleVersionAndIfMatchPreconditionsMapped() throws Exception {
        when(service.postEntry(eq(ID_A), eq(EntryType.PAYMENT), any(), eq(1)))
                .thenThrow(new ApiException(412, "STALE_VERSION", "the invoice changed since it was read"));
        String paymentBody = "{\"amountMinor\":100,\"reference\":\"R-STALE\",\"reason\":null,\"approverSubject\":null}";

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().is(412))
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().is(428))
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", " ")
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().is(428))
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "abc")
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "0")
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        // Weak quoted valid version is parsed and delegated (controller boundary).
        when(service.postEntry(eq(ID_A), eq(EntryType.PAYMENT), any(), eq(2))).thenReturn(view(ID_A));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "W/\"2\"")
                        .contentType(MediaType.APPLICATION_JSON).content(paymentBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invoice.id").value(ID_A));
        verify(service).postEntry(eq(ID_A), eq(EntryType.PAYMENT), any(), eq(2));

        // Void also requires If-Match at controller boundary.
        String voidBody = "{\"reason\":\"synthetic cancellation\",\"approverSubject\":\"admin-1111\"}";
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON).content(voidBody))
                .andExpect(status().is(428))
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "abc")
                        .contentType(MediaType.APPLICATION_JSON).content(voidBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));
    }

    /**
     * Max-length and Unicode (Arabic, RTL mark, emoji) text fields are delegated unchanged on
     * create. Controller does not validate; validation is service-owned (FinanceInputs).
     */
    @Test
    void maxLengthAndUnicodeFieldsPassedThroughOnCreate() throws Exception {
        when(service.create(any())).thenReturn(draftView());

        String maxDescription = "d".repeat(120);
        String maxServiceReference = "s".repeat(200);
        CreateInvoiceRequest maxRequest = new CreateInvoiceRequest(PATIENT, "USD", maxServiceReference,
                List.of(new LineRequest(maxDescription, 1, 0L))); // unitAmountMinor 0: boundary value delegated
        mvc.perform(post("/api/v1/finance/invoices")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(maxRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.invoice.id").value(ID_A));
        verify(service).create(maxRequest);

        // Arabic + RTL mark + emoji, and null optional serviceReference passed through.
        CreateInvoiceRequest unicodeRequest = new CreateInvoiceRequest(PATIENT, "USD", null,
                List.of(new LineRequest("رسوم خدمة \u200F🙂", 2, 500L)));
        mvc.perform(post("/api/v1/finance/invoices")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(unicodeRequest)))
                .andExpect(status().isCreated());
        verify(service).create(unicodeRequest);

        // Empty optional serviceReference and empty description are passed through (validation is service-owned).
        CreateInvoiceRequest emptyFields = new CreateInvoiceRequest(PATIENT, "USD", "",
                List.of(new LineRequest("", 1, 100L)));
        mvc.perform(post("/api/v1/finance/invoices")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(emptyFields)))
                .andExpect(status().isCreated());
        verify(service).create(emptyFields);
    }

    /**
     * Max-length and Unicode reference/reason/approver fields are delegated unchanged on
     * payment/credit/refund/void. Controller does not validate field content.
     */
    @Test
    void maxLengthAndUnicodeFieldsPassedThroughOnEntryAndVoid() throws Exception {
        when(service.postEntry(any(), any(), any(), any(Integer.class))).thenReturn(view(ID_A));
        when(service.voidInvoice(any(), any(), any(Integer.class))).thenReturn(view(ID_A));

        String maxReference = "r".repeat(128);
        String maxReason = "سبب \u200F😀" + "x".repeat(493); // 500 code units total
        EntryRequest entry = new EntryRequest(1L, maxReference, maxReason, "admin-1111");

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(entry)))
                .andExpect(status().isOk());
        verify(service).postEntry(ID_A, EntryType.PAYMENT, entry, 2);

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/credits")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(entry)))
                .andExpect(status().isOk());
        verify(service).postEntry(ID_A, EntryType.CREDIT, entry, 2);

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/refunds")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(entry)))
                .andExpect(status().isOk());
        verify(service).postEntry(ID_A, EntryType.REFUND, entry, 2);

        VoidRequest voidRequest = new VoidRequest(maxReason, "admin-1111");
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/void")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(voidRequest)))
                .andExpect(status().isOk());
        verify(service).voidInvoice(ID_A, voidRequest, 2);
    }

    /**
     * Midnight and DST-boundary UTC cursor strings are passed through to the service unchanged.
     * Facility time zone is not a finance input (N/A); only the opaque cursor Instant string exists.
     */
    @Test
    void midnightAndDstUtcCursorsPassedThroughOnList() throws Exception {
        when(service.list(any(), any(), any(), any())).thenReturn(new InvoicePage(List.of(), null));

        String midnight = "2026-11-20T00:00:00Z:" + ID_A;
        mvc.perform(get("/api/v1/finance/invoices")
                        .param("cursor", midnight)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk());
        verify(service).list(midnight, null, null, null);

        String dstSpring = "2026-03-29T01:00:00Z:" + ID_A; // EU DST spring forward instant (UTC)
        mvc.perform(get("/api/v1/finance/invoices")
                        .param("cursor", dstSpring)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk());
        verify(service).list(dstSpring, null, null, null);

        String dstFall = "2026-10-25T01:00:00Z:" + ID_A; // EU DST fall back instant (UTC)
        mvc.perform(get("/api/v1/finance/invoices")
                        .param("cursor", dstFall)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk());
        verify(service).list(dstFall, null, null, null);
    }

    /**
     * Same reference request is delegated twice (deterministic). No Idempotency-Key header and no
     * concurrent controller test exist; durable replay/dedup is owned by FinanceService.postEntry
     * (covered by FinanceNegativePathsTest/FinanceServiceEdgeCasesTest), not by the controller.
     */
    @Test
    void sameReferenceRequestDelegatedTwiceNoFakeConcurrency() throws Exception {
        when(service.postEntry(any(), any(), any(), any(Integer.class))).thenReturn(view(ID_A));
        EntryRequest entry = new EntryRequest(100L, "REPLAY-SAME", "synthetic reason", "admin-1111");
        String body = mapper.writeValueAsString(entry);

        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/finance/invoices/" + ID_A + "/payments")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG)
                        .header("If-Match", "2")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());

        verify(service, times(2)).postEntry(ID_A, EntryType.PAYMENT, entry, 2);
    }
}
