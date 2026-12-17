package com.aurevia.exchange.result;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.exchange.result.ResultCommands.ImportResultRequest;
import com.aurevia.exchange.result.ResultCommands.RegisterOrderRequest;
import com.aurevia.exchange.result.ResultModel.ExpectedOrder;
import com.aurevia.exchange.result.ResultModel.ImportOutcome;
import com.aurevia.exchange.result.ResultModel.ReconciliationEntry;
import com.aurevia.exchange.result.ResultModel.ReconciliationReason;
import com.aurevia.exchange.result.ResultModel.ReconciliationStatus;
import com.aurevia.exchange.result.ResultModel.ResultDetail;
import com.aurevia.exchange.result.ResultModel.ResultIdentifiers;
import com.aurevia.exchange.result.ResultModel.ResultKind;
import com.aurevia.exchange.result.ResultModel.ResultReport;
import com.aurevia.exchange.result.ResultModel.Review;
import com.aurevia.exchange.result.ResultModel.ReviewState;

/**
 * Edge-case delegation and precondition coverage for {@link ResultController} (XCH-01, ARC-02).
 *
 * <p>The controller is a thin HTTP adapter: it parses {@code If-Match} through
 * {@link com.aurevia.api.IfMatch} only for acknowledge and delegates all other input to
 * {@link ResultRoutingService}. These MockMvc tests pin the controller's real pass-through, status
 * mapping and precondition branches. Existing coverage not duplicated: {@code ResultControllerHttpTest}
 * exercises real Spring wiring (401/403-no-membership/422 malformed org/invalid body/unknown status and
 * happy paths), and {@code ResultRoutingServiceEdgeCasesTest} exercises service validation/denial/replay
 * rules.</p>
 *
 * <p>Template cases mapped to real controller inputs (named as N/A, no fabricated test): no idempotency-key
 * header/field exists on any XCH-04 route, so "same idempotency key sent twice" is mapped to the nearest real
 * protection — natural-key replay returns the stored revision (201). "Concurrent same time" is N/A for this
 * controller (no idempotency key, no version precondition, no concurrency token on import/register/get/list; only
 * acknowledge has If-Match). The real concurrent same-time protection is service/repository natural-key behavior
 * covered by {@code ResultRoutingServiceEdgeCasesTest#concurrentSameTimeInsertConflictReturnsWinnerRevision} and
 * {@code ...RejectsDifferentPayload}; this class only asserts generic 409 ApiException propagation. No
 * facility-time-zone field exists, so midnight/DST/different facility time zones are mapped to pass-through of
 * boundary ISO-8601 effectiveAt strings (including offset forms) unchanged to the service. Wrong-role and
 * cross-tenant-not-found are service/RLS decisions; this mock-based controller test proves only 403/404
 * propagation/rendering, never PostgreSQL FORCE RLS. Real-wiring HTTP evidence is in
 * {@code com.aurevia.it.exchangeresult.ResultControllerHttpTest} (401/403-no-membership/422 malformed org; it
 * does not cover a cross-tenant 404 concealment case).</p>
 */
class ResultControllerEdgeCasesTest {

    private static final String REPORT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ORDER_ID = "order-edge";
    private static final String PATIENT_ID = "22222222-2222-2222-2222-222222222222";
    private static final String SOURCE = "src-edge";
    private static final String ACCESSION = "ACC-EDGE";
    private static final String DEST = "dest-edge";
    private static final String MAX_128 = "A".repeat(128);
    private static final String ARABIC_RTL_EMOJI = "نتيجة \u200Fمختبر 😀";

    private ResultRoutingService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(ResultRoutingService.class);
        mvc = MockMvcBuilders.standaloneSetup(new ResultController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .build();
    }

    @Test
    void registerOrderPassesThroughMaxLengthAndUnicode() throws Exception {
        ResultIdentifiers ids = new ResultIdentifiers(PATIENT_ID, SOURCE, ACCESSION, DEST, ORDER_ID);
        ExpectedOrder expected = new ExpectedOrder(ORDER_ID, ids, MAX_128, ARABIC_RTL_EMOJI);
        when(service.registerOrder(any(RegisterOrderRequest.class))).thenReturn(expected);

        mvc.perform(post("/api/v1/xch04/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderId\":\"" + ORDER_ID + "\",\"patientId\":\"" + PATIENT_ID + "\","
                                + "\"sourceId\":\"" + SOURCE + "\",\"accessionId\":\"" + ACCESSION + "\","
                                + "\"destinationId\":\"" + DEST + "\",\"owner\":\"" + MAX_128 + "\","
                                + "\"coverageQueue\":\"" + ARABIC_RTL_EMOJI + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Location", "/api/v1/xch04/orders/" + ORDER_ID))
                .andExpect(jsonPath("$.orderId").value(ORDER_ID))
                .andExpect(jsonPath("$.owner").value(MAX_128))
                .andExpect(jsonPath("$.coverageQueue").value(ARABIC_RTL_EMOJI));

        ArgumentCaptor<RegisterOrderRequest> captor = ArgumentCaptor.forClass(RegisterOrderRequest.class);
        verify(service).registerOrder(captor.capture());
        RegisterOrderRequest delegated = captor.getValue();
        assertEquals(MAX_128, delegated.owner(), "max-length owner must be delegated unchanged");
        assertEquals(ARABIC_RTL_EMOJI, delegated.coverageQueue(), "Arabic/RTL/emoji must be delegated unchanged");
        assertEquals(PATIENT_ID, delegated.patientId());
    }

    @Test
    void registerOrderPassesThroughNullAndEmptyFields() throws Exception {
        // Controller has no body validation; null/empty fields are delegated to the service.
        ResultIdentifiers ids = new ResultIdentifiers(null, "", "", "", "");
        ExpectedOrder expected = new ExpectedOrder("", ids, "", "");
        when(service.registerOrder(any(RegisterOrderRequest.class))).thenReturn(expected);

        mvc.perform(post("/api/v1/xch04/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderId\":\"\",\"patientId\":null,\"sourceId\":\"\","
                                + "\"accessionId\":\"\",\"destinationId\":\"\",\"owner\":\"\","
                                + "\"coverageQueue\":\"\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.orderId").value(""));

        ArgumentCaptor<RegisterOrderRequest> captor = ArgumentCaptor.forClass(RegisterOrderRequest.class);
        verify(service).registerOrder(captor.capture());
        assertEquals("", captor.getValue().orderId());
        assertEquals(null, captor.getValue().patientId());
    }

    @Test
    void importResultPassesThroughBoundaryDateStringsAndReturnsCreated() throws Exception {
        // No facility-time-zone field exists (N/A). Controller passes effectiveAt through unchanged.
        String midnightUtc = "2026-03-29T00:00:00Z";
        ResultReport report = report(1, ResultKind.FINAL, midnightUtc, "checksum-midnight");
        when(service.importResult(any(ImportResultRequest.class))).thenReturn(new ImportOutcome(report, null));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content(importBody(midnightUtc, "checksum-midnight", "final", null)))
                .andExpect(status().isCreated())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Location", "/api/v1/xch04/results/" + REPORT_ID))
                .andExpect(jsonPath("$.id").value(REPORT_ID))
                .andExpect(jsonPath("$.effectiveAt").value(midnightUtc));

        ArgumentCaptor<ImportResultRequest> captor = ArgumentCaptor.forClass(ImportResultRequest.class);
        verify(service).importResult(captor.capture());
        assertEquals(midnightUtc, captor.getValue().effectiveAt(), "midnight UTC must be delegated unchanged");
    }

    @Test
    void importResultPassesThroughDstAndOffsetDateStrings() throws Exception {
        // DST spring-forward instant and a non-UTC facility-style offset (+03:00) are delegated unchanged.
        String dstOffset = "2026-03-29T03:30:00+03:00";
        ResultReport report = report(1, ResultKind.FINAL, "2026-03-29T00:30:00Z", "checksum-dst");
        when(service.importResult(any(ImportResultRequest.class))).thenReturn(new ImportOutcome(report, null));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content(importBody(dstOffset, "checksum-dst", "final", null)))
                .andExpect(status().isCreated());

        ArgumentCaptor<ImportResultRequest> captor = ArgumentCaptor.forClass(ImportResultRequest.class);
        verify(service).importResult(captor.capture());
        assertEquals(dstOffset, captor.getValue().effectiveAt(), "DST/offset instant must be delegated unchanged");
    }

    @Test
    void importResultReturnsAcceptedWhenReconciled() throws Exception {
        ResultIdentifiers ids = new ResultIdentifiers(PATIENT_ID, SOURCE, ACCESSION, DEST, ORDER_ID);
        ReconciliationEntry entry = new ReconciliationEntry("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
                ids, ReconciliationReason.UNMATCHED, List.of("orderId"),
                "no expected order registered for " + ORDER_ID, ReconciliationStatus.OPEN,
                Instant.parse("2026-11-19T12:00:00Z"));
        when(service.importResult(any(ImportResultRequest.class))).thenReturn(new ImportOutcome(null, entry));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content(importBody("2026-11-19T12:00:00Z", "checksum-recon", "final", null)))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.id").value("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee"))
                .andExpect(jsonPath("$.reason").value("unmatched"));

        verify(service).importResult(any(ImportResultRequest.class));
    }

    @Test
    void importReplayReturnsStoredRevisionAndPropagatesConflict() throws Exception {
        // No idempotency-key field exists (N/A). "Sent twice" nearest real protection: natural-key replay
        // returns the same stored revision. "Concurrent same time" is N/A for this controller (no idempotency
        // key/version/concurrency token on import); real concurrent protection is covered by
        // ResultRoutingServiceEdgeCasesTest#concurrentSameTimeInsertConflictReturnsWinnerRevision and
        // ...RejectsDifferentPayload. The 409 assertion below is generic ApiException propagation only.
        ResultReport stored = report(1, ResultKind.FINAL, "2026-11-19T12:00:00Z", "checksum-1");
        when(service.importResult(any(ImportResultRequest.class))).thenReturn(new ImportOutcome(stored, null));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content(importBody("2026-11-19T12:00:00Z", "checksum-1", "final", null)))
                .andExpect(status().isCreated())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Location", "/api/v1/xch04/results/" + REPORT_ID))
                .andExpect(jsonPath("$.id").value(REPORT_ID))
                .andExpect(jsonPath("$.version").value(1));

        when(service.importResult(any(ImportResultRequest.class)))
                .thenThrow(new ApiException(409, "PAYLOAD_CONFLICT",
                        "the result version already exists with different clinical content"));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content(importBody("2026-11-19T12:00:00Z", "checksum-different", "final", null)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYLOAD_CONFLICT"));
    }

    @Test
    void getReportReturnsDetail() throws Exception {
        ResultReport current = report(1, ResultKind.FINAL, "2026-11-19T12:00:00Z", "checksum-1");
        Review review = new Review(REPORT_ID, 1, ReviewState.UNREVIEWED, null);
        ResultDetail detail = new ResultDetail(current, review, List.of(current), List.of());
        when(service.getReport(REPORT_ID)).thenReturn(detail);

        mvc.perform(get("/api/v1/xch04/results/" + REPORT_ID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current.id").value(REPORT_ID))
                .andExpect(jsonPath("$.current.version").value(1))
                .andExpect(jsonPath("$.review.reportId").value(REPORT_ID))
                .andExpect(jsonPath("$.review.state").value("unreviewed"))
                .andExpect(jsonPath("$.lineage[0].id").value(REPORT_ID));

        verify(service).getReport(REPORT_ID);
    }

    @Test
    void getReportPropagatesNotFound() throws Exception {
        // Controller propagates service 404 (e.g. missing/cross-tenant-concealed id) without masking.
        // This mock-based test proves propagation/rendering only, not PostgreSQL FORCE RLS isolation.
        when(service.getReport(REPORT_ID)).thenThrow(new ApiException(404, "NOT_FOUND", "result not found"));

        mvc.perform(get("/api/v1/xch04/results/" + REPORT_ID))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        verify(service).getReport(REPORT_ID);
    }

    @Test
    void listReconciliationPropagatesWrongRoleAndUnknownStatus() throws Exception {
        when(service.listReconciliation("open"))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing result permission"));

        mvc.perform(get("/api/v1/xch04/reconciliations").param("status", "open"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        when(service.listReconciliation("closed"))
                .thenThrow(new ApiException(422, "INVALID_STATUS", "status must be open or resolved"));

        mvc.perform(get("/api/v1/xch04/reconciliations").param("status", "closed"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS"));

        ArgumentCaptor<String> captor = ArgumentCaptor.forClass(String.class);
        verify(service, org.mockito.Mockito.times(2)).listReconciliation(captor.capture());
        assertTrue(captor.getAllValues().contains("open"));
        assertTrue(captor.getAllValues().contains("closed"));
    }

    @Test
    void listReconciliationDefaultsToOpen() throws Exception {
        when(service.listReconciliation("open")).thenReturn(List.of());

        mvc.perform(get("/api/v1/xch04/reconciliations"))
                .andExpect(status().isOk());

        verify(service).listReconciliation("open");
    }

    @Test
    void acknowledgeRejectsMissingBlankMalformedZeroIfMatchBeforeService() throws Exception {
        // Missing/blank -> 428, malformed/zero/negative -> 422. Service must not be called.
        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge"))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", " "))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", "abc"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", "0"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", "-1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        verify(service, never()).acknowledge(any(), any(int.class));
    }

    @Test
    void acknowledgePassesParsedVersionAndPropagatesStale() throws Exception {
        when(service.acknowledge(REPORT_ID, 2))
                .thenThrow(new ApiException(412, "STALE_VERSION", "the review task changed since it was read"));

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", "\"2\""))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        // Quoted version is parsed by controller before delegation.
        verify(service).acknowledge(REPORT_ID, 2);
    }

    @Test
    void acknowledgePassesParsedVersionAndReturnsAcknowledged() throws Exception {
        Review acknowledged = new Review(REPORT_ID, 1, ReviewState.ACKNOWLEDGED,
                Instant.parse("2026-11-19T12:05:00Z"));
        when(service.acknowledge(REPORT_ID, 1)).thenReturn(acknowledged);

        mvc.perform(post("/api/v1/xch04/results/" + REPORT_ID + "/acknowledge")
                        .header("If-Match", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportId").value(REPORT_ID))
                .andExpect(jsonPath("$.state").value("acknowledged"));

        verify(service).acknowledge(REPORT_ID, 1);
    }

    @Test
    void importResultPassesThroughNullEmptyMaxLengthAndUnicode() throws Exception {
        // Controller delegates body unchanged; null/empty/max-length/Arabic RTL+emoji pass through.
        String maxChecksum = "c".repeat(128);
        ResultIdentifiers ids = new ResultIdentifiers(null, "", MAX_128, DEST, "");
        ResultReport report = new ResultReport(REPORT_ID, 1, "", ids, ResultKind.FINAL, null, null,
                "owner-edge", "queue-edge", Instant.parse("2026-11-19T12:00:00Z"),
                Instant.parse("2026-11-19T12:00:01Z"), maxChecksum);
        when(service.importResult(any(ImportResultRequest.class))).thenReturn(new ImportOutcome(report, null));

        mvc.perform(post("/api/v1/xch04/results").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderId\":\"\",\"patientId\":null,\"sourceId\":\"" + ARABIC_RTL_EMOJI + "\"," 
                                + "\"accessionId\":\"" + MAX_128 + "\",\"destinationId\":\"" + DEST + "\"," 
                                + "\"kind\":\"final\",\"effectiveAt\":\"\"," 
                                + "\"checksum\":\"" + maxChecksum + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(REPORT_ID));

        ArgumentCaptor<ImportResultRequest> captor = ArgumentCaptor.forClass(ImportResultRequest.class);
        verify(service).importResult(captor.capture());
        ImportResultRequest delegated = captor.getValue();
        assertEquals("", delegated.orderId());
        assertEquals(null, delegated.patientId());
        assertEquals(ARABIC_RTL_EMOJI, delegated.sourceId());
        assertEquals(MAX_128, delegated.accessionId());
        assertEquals("", delegated.effectiveAt());
        assertEquals(maxChecksum, delegated.checksum());
    }

    @Test
    void propagatesForbiddenFromRegister() throws Exception {
        // Controller propagates service 403 (wrong role / no active membership decision) without masking.
        when(service.registerOrder(any(RegisterOrderRequest.class)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing result permission"));

        mvc.perform(post("/api/v1/xch04/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderId\":\"" + ORDER_ID + "\",\"patientId\":\"" + PATIENT_ID + "\","
                                + "\"sourceId\":\"" + SOURCE + "\",\"accessionId\":\"" + ACCESSION + "\","
                                + "\"destinationId\":\"" + DEST + "\",\"owner\":\"owner\",\"coverageQueue\":\"q\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    private static String importBody(String effectiveAt, String checksum, String kind, Integer supersedes) {
        String supersedesJson = supersedes == null ? "" : ",\"supersedesVersion\":" + supersedes;
        return "{\"orderId\":\"" + ORDER_ID + "\",\"patientId\":\"" + PATIENT_ID + "\","
                + "\"sourceId\":\"" + SOURCE + "\",\"accessionId\":\"" + ACCESSION + "\","
                + "\"destinationId\":\"" + DEST + "\",\"kind\":\"" + kind + "\""
                + supersedesJson
                + ",\"effectiveAt\":\"" + effectiveAt + "\",\"checksum\":\"" + checksum + "\"}";
    }

    private static ResultReport report(int version, ResultKind kind, String effectiveAt, String checksum) {
        ResultIdentifiers ids = new ResultIdentifiers(PATIENT_ID, SOURCE, ACCESSION, DEST, ORDER_ID);
        return new ResultReport(REPORT_ID, version, ORDER_ID, ids, kind, null, null,
                "owner-edge", "queue-edge", Instant.parse(effectiveAt),
                Instant.parse("2026-11-19T12:00:01Z"), checksum);
    }
}
