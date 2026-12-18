package com.aurevia.exchange.trend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;

/**
 * Edge-case delegation and error-propagation coverage for {@link TrendController} (XCH-01, ARC-02).
 *
 * <p>The controller is a thin HTTP adapter: it maps HTTP to {@link TrendService} commands and back
 * with no validation, no If-Match, no Idempotency-Key and no cursor/limit. These MockMvc tests pin
 * the controller's real pass-through and {@link ApiException} propagation behavior only. Existing
 * coverage not duplicated: {@code com.aurevia.it.exchangetrend.TrendControllerTest} proves happy-path
 * delegation, and {@code TrendServiceEdgeCasesTest} exercises service validation/denial/replay rules.</p>
 *
 * <p>Template cases mapped to real TrendController/TrendService inputs (named as N/A, no fabricated
 * test): no Idempotency-Key header/field exists on any trend route, so "same idempotency key sent twice
 * and at the same time" is N/A as an input; the nearest real replay protection is duplicate source
 * revision conflict {@code DUPLICATE_OBSERVATION} (409) on record, asserted here as service-error
 * propagation. No If-Match/client version precondition exists (stale version is N/A as an input); the
 * nearest real concurrency protection is {@code VERSION_CONFLICT} (409) on comparability definition when
 * the allocated policy version is taken, asserted as propagation. No facility-time-zone field exists;
 * midnight/DST/different facility time zones are mapped to pass-through of boundary ISO-8601
 * {@code effectiveAt}/{@code effectiveFrom} strings (UTC midnight and explicit offsets) unchanged to the
 * service. Wrong-role and cross-tenant-not-found are service/RLS decisions; this mock-based controller
 * test proves only 403/404 propagation/rendering, never PostgreSQL FORCE RLS. Real tenant isolation
 * evidence is in {@code com.aurevia.it.exchangetrend.TrendingTest} and related exchange integration
 * tests.</p>
 */
class TrendControllerEdgeCasesTest {

    private static final String PATIENT_ID = "11111111-1111-1111-1111-111111111111";
    private static final String MAX_512 = "A".repeat(512);
    private static final String ARABIC_RTL_EMOJI = "اختبار HbA1c \u200F\u202Bنص\u202C 😀🔬";
    private static final String MIDNIGHT_UTC = "2026-03-29T00:00:00Z";
    private static final String DST_PLUS_03 = "2026-03-29T03:30:00+03:00";
    private static final String OFFSET_MINUS_05 = "2026-11-01T01:30:00-05:00";
    private static final String DST_FALL_PLUS_02 = "2026-10-25T02:30:00+02:00";

    private TrendService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(TrendService.class);
        mvc = MockMvcBuilders.standaloneSetup(new TrendController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .build();
    }

    @Test
    void recordPassesThroughNullEmptyMaxLengthAndUnicodeFields() throws Exception {
        TrendObservation observation = observation(PATIENT_ID, "HBA1C", ARABIC_RTL_EMOJI, "LAB-HPLC",
                MIDNIGHT_UTC, ARABIC_RTL_EMOJI, "QUAL-😀");
        when(service.recordObservation(any(ObservationRequest.class))).thenReturn(observation);

        mvc.perform(post("/api/v1/trends/observations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":null,\"testCode\":\"\",\"testDisplay\":\"" + ARABIC_RTL_EMOJI + "\","
                                + "\"comparabilityGroup\":\"" + MAX_512 + "\",\"revisionStatus\":\"\","
                                + "\"value\":null,\"unit\":\"\",\"qualifier\":null,"
                                + "\"referenceLow\":null,\"referenceHigh\":null,\"referenceUnit\":null,"
                                + "\"effectiveAt\":\"\",\"interpretation\":\"" + ARABIC_RTL_EMOJI + "\","
                                + "\"qualitativeValue\":\"QUAL-😀\",\"sourceSystem\":\"\","
                                + "\"sourceVersion\":\"" + MAX_512 + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patientId").value(PATIENT_ID))
                .andExpect(jsonPath("$.testDisplay").value(ARABIC_RTL_EMOJI));

        ArgumentCaptor<ObservationRequest> captor = ArgumentCaptor.forClass(ObservationRequest.class);
        verify(service).recordObservation(captor.capture());
        ObservationRequest delegated = captor.getValue();
        assertEquals(null, delegated.patientId(), "null patientId must be delegated unchanged");
        assertEquals("", delegated.testCode(), "empty testCode must be delegated unchanged");
        assertEquals(ARABIC_RTL_EMOJI, delegated.testDisplay(), "Arabic/RTL/emoji display must be delegated unchanged");
        assertEquals(MAX_512, delegated.comparabilityGroup(), "max-length comparabilityGroup must be delegated unchanged");
        assertEquals("", delegated.revisionStatus(), "empty revisionStatus must be delegated unchanged");
        assertEquals(null, delegated.value(), "null value must be delegated unchanged");
        assertEquals("", delegated.unit(), "empty unit must be delegated unchanged");
        assertEquals(null, delegated.qualifier(), "null qualifier must be delegated unchanged");
        assertEquals("", delegated.effectiveAt(), "empty effectiveAt must be delegated unchanged");
        assertEquals(ARABIC_RTL_EMOJI, delegated.interpretation(), "Arabic/RTL/emoji interpretation must be delegated unchanged");
        assertEquals("QUAL-😀", delegated.qualitativeValue(), "emoji qualitativeValue must be delegated unchanged");
        assertEquals("", delegated.sourceSystem(), "empty sourceSystem must be delegated unchanged");
        assertEquals(MAX_512, delegated.sourceVersion(), "max-length sourceVersion must be delegated unchanged");
    }

    @Test
    void definePassesThroughNullEmptyMaxLengthAndUnicodeFields() throws Exception {
        ComparabilityRule rule = new ComparabilityRule("HBA1C", "mmol/mol", "LAB-HPLC", true, 1);
        when(service.defineComparability(any(ComparabilityRequest.class))).thenReturn(rule);

        mvc.perform(post("/api/v1/trends/comparability").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"testCode\":\"" + ARABIC_RTL_EMOJI + "\",\"canonicalUnit\":\"" + MAX_512 + "\","
                                + "\"comparabilityGroup\":\"\",\"trendable\":null,\"effectiveFrom\":null}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.testCode").value("HBA1C"))
                .andExpect(jsonPath("$.version").value(1));

        ArgumentCaptor<ComparabilityRequest> captor = ArgumentCaptor.forClass(ComparabilityRequest.class);
        verify(service).defineComparability(captor.capture());
        ComparabilityRequest delegated = captor.getValue();
        assertEquals(ARABIC_RTL_EMOJI, delegated.testCode(), "Arabic/RTL/emoji testCode must be delegated unchanged");
        assertEquals(MAX_512, delegated.canonicalUnit(), "max-length canonicalUnit must be delegated unchanged");
        assertEquals("", delegated.comparabilityGroup(), "empty comparabilityGroup must be delegated unchanged");
        assertEquals(null, delegated.trendable(), "null trendable must be delegated unchanged");
        assertEquals(null, delegated.effectiveFrom(), "null effectiveFrom must be delegated unchanged");
    }

    @Test
    void trendPassesThroughBoundaryDateLikeInputsAndUnicodeTestCode() throws Exception {
        // No facility-time-zone/date field exists on GET trend (N/A). This pins pass-through of
        // max-length/Unicode/RTL/emoji path and query values as delegated to the service.
        String unicodePatientId = "مريض-" + "X".repeat(120) + "-😀";
        TrendView view = new TrendView("اختبار-😀", "mmol/mol", 1, List.of(), List.of());
        when(service.readTrend(anyString(), anyString())).thenReturn(view);

        mvc.perform(get("/api/v1/trends/{patientId}", unicodePatientId)
                        .param("testCode", ARABIC_RTL_EMOJI))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.testCode").value("اختبار-😀"))
                .andExpect(jsonPath("$.ruleVersion").value(1));

        ArgumentCaptor<String> patientCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> testCodeCaptor = ArgumentCaptor.forClass(String.class);
        verify(service).readTrend(patientCaptor.capture(), testCodeCaptor.capture());
        assertEquals(unicodePatientId, patientCaptor.getValue(),
                "max-length/Unicode patientId path must be delegated unchanged");
        assertEquals(ARABIC_RTL_EMOJI, testCodeCaptor.getValue(),
                "Arabic/RTL/emoji testCode must be delegated unchanged");
    }

    @Test
    void trendPassesThroughEmptyTestCodeQuery() throws Exception {
        TrendView view = new TrendView("", null, 0, List.of(), List.of());
        when(service.readTrend(eq(PATIENT_ID), eq(""))).thenReturn(view);

        mvc.perform(get("/api/v1/trends/{patientId}", PATIENT_ID)
                        .param("testCode", ""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.testCode").value(""));

        verify(service).readTrend(PATIENT_ID, "");
    }

    @Test
    void recordPassesThroughMidnightDstAndFacilityOffsetEffectiveAt() throws Exception {
        // No facility-time-zone field exists (N/A). Boundary instants are ISO-8601 strings delegated unchanged.
        TrendObservation observation = observation(PATIENT_ID, "HBA1C", "Synthetic HBA1C", "LAB-HPLC",
                MIDNIGHT_UTC, "high", null);
        when(service.recordObservation(any(ObservationRequest.class))).thenReturn(observation);

        assertEffectiveAtDelegated(MIDNIGHT_UTC);
        assertEffectiveAtDelegated(DST_PLUS_03);
        assertEffectiveAtDelegated(OFFSET_MINUS_05);
        assertEffectiveAtDelegated(DST_FALL_PLUS_02);
    }

    @Test
    void propagatesWrongRoleForbidden() throws Exception {
        // Service enforces role (ARC-02). This mock proves 403 propagation/rendering only, not role logic.
        when(service.recordObservation(any(ObservationRequest.class)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing permission for this action"));
        when(service.defineComparability(any(ComparabilityRequest.class)))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing permission for this action"));
        when(service.readTrend(anyString(), anyString()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing permission for this action"));

        mvc.perform(post("/api/v1/trends/observations").contentType(MediaType.APPLICATION_JSON)
                        .content(minimalObservationJson(PATIENT_ID, "HBA1C", MIDNIGHT_UTC)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(post("/api/v1/trends/comparability").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"testCode\":\"HBA1C\",\"canonicalUnit\":\"mmol/mol\",\"comparabilityGroup\":\"LAB-HPLC\",\"trendable\":true,\"effectiveFrom\":\"" + MIDNIGHT_UTC + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(get("/api/v1/trends/{patientId}", PATIENT_ID).param("testCode", "HBA1C"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void propagatesCrossTenantAsNotFound() throws Exception {
        // Cross-tenant identifier must look like not found (ARC-02). Mock proves 404 propagation/rendering only,
        // never PostgreSQL FORCE RLS. Real isolation evidence: com.aurevia.it.exchangetrend.TrendingTest.
        when(service.readTrend(anyString(), anyString()))
                .thenThrow(new ApiException(404, "NOT_FOUND", "patient not found"));
        when(service.recordObservation(any(ObservationRequest.class)))
                .thenThrow(new ApiException(404, "NOT_FOUND", "patient not found"));

        mvc.perform(get("/api/v1/trends/{patientId}", PATIENT_ID).param("testCode", "HBA1C"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("patient not found"));

        mvc.perform(post("/api/v1/trends/observations").contentType(MediaType.APPLICATION_JSON)
                        .content(minimalObservationJson(PATIENT_ID, "HBA1C", MIDNIGHT_UTC)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void propagatesDuplicateObservationConflict() throws Exception {
        // No idempotency-key input exists (N/A). Nearest real replay/duplicate protection is source-revision
        // uniqueness -> DUPLICATE_OBSERVATION 409.
        when(service.recordObservation(any(ObservationRequest.class)))
                .thenThrow(new ApiException(409, "DUPLICATE_OBSERVATION", "the source revision is already recorded"));

        mvc.perform(post("/api/v1/trends/observations").contentType(MediaType.APPLICATION_JSON)
                        .content(minimalObservationJson(PATIENT_ID, "HBA1C", MIDNIGHT_UTC)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_OBSERVATION"));

        verify(service).recordObservation(any(ObservationRequest.class));
    }

    @Test
    void propagatesComparabilityVersionConflict() throws Exception {
        // No client-supplied stale-version/If-Match input exists (N/A). Nearest real concurrent/version
        // protection is policy-version allocation conflict -> VERSION_CONFLICT 409.
        when(service.defineComparability(any(ComparabilityRequest.class)))
                .thenThrow(new ApiException(409, "VERSION_CONFLICT", "the policy version was taken"));

        mvc.perform(post("/api/v1/trends/comparability").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"testCode\":\"HBA1C\",\"canonicalUnit\":\"mmol/mol\",\"comparabilityGroup\":\"LAB-HPLC\",\"trendable\":true,\"effectiveFrom\":\"" + MIDNIGHT_UTC + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));

        verify(service).defineComparability(any(ComparabilityRequest.class));
    }

    private void assertEffectiveAtDelegated(String effectiveAt) throws Exception {
        clearInvocations(service);
        ArgumentCaptor<ObservationRequest> captor = ArgumentCaptor.forClass(ObservationRequest.class);
        when(service.recordObservation(any(ObservationRequest.class)))
                .thenReturn(observation(PATIENT_ID, "HBA1C", "Synthetic HBA1C", "LAB-HPLC", effectiveAt, "high", null));

        mvc.perform(post("/api/v1/trends/observations").contentType(MediaType.APPLICATION_JSON)
                        .content(minimalObservationJson(PATIENT_ID, "HBA1C", effectiveAt)))
                .andExpect(status().isCreated());

        verify(service).recordObservation(captor.capture());
        assertEquals(effectiveAt, captor.getValue().effectiveAt(),
                "boundary effectiveAt must be delegated unchanged: " + effectiveAt);
    }

    private static TrendObservation observation(String patientId, String testCode, String testDisplay,
                                                String comparabilityGroup, String effectiveAt,
                                                String interpretation, String qualitativeValue) {
        return new TrendObservation("o-edge", patientId, testCode, testDisplay, comparabilityGroup,
                TrendObservation.FINAL, new BigDecimal("7.1"), "mmol/mol", Qualifier.NONE,
                new BigDecimal("4.0"), new BigDecimal("7.0"), "mmol/mol", OffsetDateTime.parse(effectiveAt).toInstant(),
                interpretation, qualitativeValue, "SYNTHETIC_LAB", "v1");
    }

    private static String minimalObservationJson(String patientId, String testCode, String effectiveAt) {
        return "{\"patientId\":\"" + patientId + "\",\"testCode\":\"" + testCode + "\","
                + "\"testDisplay\":\"Synthetic HBA1C\",\"comparabilityGroup\":\"LAB-HPLC\","
                + "\"revisionStatus\":\"final\",\"value\":7.1,\"unit\":\"mmol/mol\",\"qualifier\":\"none\","
                + "\"referenceLow\":4.0,\"referenceHigh\":7.0,\"referenceUnit\":\"mmol/mol\","
                + "\"effectiveAt\":\"" + effectiveAt + "\",\"interpretation\":\"high\","
                + "\"qualitativeValue\":null,\"sourceSystem\":\"SYNTHETIC_LAB\",\"sourceVersion\":\"v1\"}";
    }
}
