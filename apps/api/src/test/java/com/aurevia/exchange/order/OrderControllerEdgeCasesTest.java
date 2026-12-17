package com.aurevia.exchange.order;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * HTTP adapter edge cases for {@link OrderController} (XCH-01 order exchange, ARC-02 tenant isolation).
 *
 * <p>Covers unauthenticated access, wrong-role denial propagation, concealment-as-404 mapping,
 * invalid-input 422 mapping, 201/Location responses, and request passthrough (including null, empty,
 * maximum-length and Arabic/RTL-mark/emoji text, and midnight/DST UTC cursors). The controller is a
 * thin adapter, so service behavior is stubbed and assertions verify HTTP mapping and argument
 * passthrough only. No stale-version/If-Match, no idempotency-key, and no facility-time-zone input
 * exists on these endpoints; those cases are N/A and documented in task notes.</p>
 */
class OrderControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String DEST = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String GRANT = "55555555-5555-5555-5555-555555555555";
    private static final String ORDER_ID = "44444444-4444-4444-4444-444444444444";
    private static final String WORK_ITEM = "99999999-9999-9999-9999-999999999999";
    private static final String LOCAL_PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String SNAPSHOT = "66666666-6666-6666-6666-666666666666";
    private static final String FINGERPRINT = "77777777-7777-7777-7777-777777777777";
    private static final String DISCLOSURE = "88888888-8888-8888-8888-888888888888";
    private static final String AUTH_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final Instant CREATED = Instant.parse("2026-03-29T00:00:00Z");
    private static final Instant DST_FALL = Instant.parse("2026-10-25T01:00:00Z");

    private OrderService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(OrderService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new OrderController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static OrderView orderView() {
        return new OrderView(ORDER_ID, 1, PATIENT, "ENC-1", "CBC", "routine", "Synthetic question",
                DEST, "clinician-a", "dr-a", "lab-queue", GRANT, SNAPSHOT, FINGERPRINT,
                DISCLOSURE, WORK_ITEM, CREATED);
    }

    private static AuthorizationView authorizationView() {
        return new AuthorizationView(AUTH_ID, ORG, "CBC", DEST, "consult", 120,
                CREATED, CREATED.plusSeconds(7L * 24 * 3600), true);
    }

    private static WorkItemView workItemView() {
        return new WorkItemView(WORK_ITEM, ORG, DEST, ORDER_ID, PATIENT, "MRN-1", "ISS-1",
                LOCAL_PATIENT, true, "routine", "Synthetic question", "lab-queue",
                FINGERPRINT, "ready", CREATED);
    }

    private static String createBody(String patientId, String encounterRef, String orderCode,
                                     String priority, String clinicalQuestion, String destinationOrg,
                                     String purpose, String authorizationId, String responsibleClinician,
                                     String workQueue, String durationMinutesJson) {
        return "{"
                + "\"patientId\":" + jsonValue(patientId) + ","
                + "\"encounterRef\":" + jsonValue(encounterRef) + ","
                + "\"orderCode\":" + jsonValue(orderCode) + ","
                + "\"priority\":" + jsonValue(priority) + ","
                + "\"clinicalQuestion\":" + jsonValue(clinicalQuestion) + ","
                + "\"destinationOrg\":" + jsonValue(destinationOrg) + ","
                + "\"purpose\":" + jsonValue(purpose) + ","
                + "\"authorizationId\":" + jsonValue(authorizationId) + ","
                + "\"responsibleClinician\":" + jsonValue(responsibleClinician) + ","
                + "\"workQueue\":" + jsonValue(workQueue) + ","
                + "\"durationMinutes\":" + durationMinutesJson
                + "}";
    }

    private static String authorizeBody(String orderCode, String destinationOrg, String purpose,
                                        String maxDurationMinutesJson, String validForDaysJson) {
        return "{"
                + "\"orderCode\":" + jsonValue(orderCode) + ","
                + "\"destinationOrg\":" + jsonValue(destinationOrg) + ","
                + "\"purpose\":" + jsonValue(purpose) + ","
                + "\"maxDurationMinutes\":" + maxDurationMinutesJson + ","
                + "\"validForDays\":" + validForDaysJson
                + "}";
    }

    private static String verifyBody(String localPatientId, String localMrn, String mrnIssuer,
                                     String attestation) {
        return "{"
                + "\"localPatientId\":" + jsonValue(localPatientId) + ","
                + "\"localMrn\":" + jsonValue(localMrn) + ","
                + "\"mrnIssuer\":" + jsonValue(mrnIssuer) + ","
                + "\"attestation\":" + jsonValue(attestation)
                + "}";
    }

    private static String jsonValue(String value) {
        if (value == null) {
            return "null";
        }
        String escaped = value
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
        return "\"" + escaped + "\"";
    }

    // --- unauthenticated (ARC-02 fail closed) ---

    @Test
    void unauthenticatedCreateReturns401() throws Exception {
        mvc.perform(post("/api/v1/orders")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unauthenticatedGetReturns401() throws Exception {
        mvc.perform(get("/api/v1/orders/" + ORDER_ID)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unauthenticatedListReturns401() throws Exception {
        mvc.perform(get("/api/v1/orders")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unauthenticatedAuthorizeReturns401() throws Exception {
        mvc.perform(post("/api/v1/exchange/authorizations")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(authorizeBody("CBC", DEST, "consult", "120", "7")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unauthenticatedWorkItemsReturns401() throws Exception {
        mvc.perform(get("/api/v1/exchange/work-items")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void unauthenticatedVerifyPatientReturns401() throws Exception {
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    // --- wrong role / denial propagation (ARC-02) ---

    @Test
    void wrongRoleCreateReturns403() throws Exception {
        when(service.create(any())).thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void wrongRoleGetReturns403() throws Exception {
        when(service.get(eq(ORDER_ID))).thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(get("/api/v1/orders/" + ORDER_ID)
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void wrongRoleListReturns403() throws Exception {
        when(service.list(isNull(), isNull(), isNull()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(get("/api/v1/orders")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void wrongRoleAuthorizeReturns403() throws Exception {
        when(service.authorize(any())).thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(post("/api/v1/exchange/authorizations")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(authorizeBody("CBC", DEST, "consult", "120", "7")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void wrongRoleWorkItemsReturns403() throws Exception {
        when(service.workItems()).thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(get("/api/v1/exchange/work-items")
                        .header("X-Synthetic-Subject", "billing-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void wrongRoleVerifyPatientReturns403() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(403, "FORBIDDEN", "missing exchange permission"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "reception-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    // --- other-tenant/missing identifier concealed as 404 (ARC-02) ---

    @Test
    void missingOrOtherTenantOrderGetReturns404() throws Exception {
        when(service.get(eq(ORDER_ID))).thenThrow(new ApiException(404, "NOT_FOUND", "order not found"));
        mvc.perform(get("/api/v1/orders/" + ORDER_ID)
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("order not found"));
    }

    @Test
    void missingOrOtherTenantWorkItemVerifyReturns404() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(404, "NOT_FOUND", "work item not found"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("work item not found"));
    }

    @Test
    void missingLocalPatientOnVerifyReturns404() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(404, "NOT_FOUND", "local patient not found"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    // --- invalid input / invalid enum / invalid cursor-limit-status mapped to 422 ---

    @Test
    void invalidCreateInputReturns422() throws Exception {
        when(service.create(any())).thenThrow(new ApiException(422, "INVALID_INPUT", "patientId is required"));
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(null, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void invalidPriorityReturns422() throws Exception {
        when(service.create(any())).thenThrow(new ApiException(422, "INVALID_PRIORITY", "priority is not approved"));
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "ASAP", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PRIORITY"));
    }

    @Test
    void invalidAuthorizeInputReturns422() throws Exception {
        when(service.authorize(any())).thenThrow(new ApiException(422, "INVALID_INPUT", "orderCode has invalid text"));
        mvc.perform(post("/api/v1/exchange/authorizations")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(authorizeBody("", DEST, "consult", "120", "7")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void invalidGetIdReturns422() throws Exception {
        when(service.get(eq("not-a-uuid"))).thenThrow(new ApiException(422, "INVALID_INPUT", "id must be a UUID"));
        mvc.perform(get("/api/v1/orders/not-a-uuid")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void invalidVerifyInputReturns422() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(422, "INVALID_INPUT", "localPatientId is required"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(null, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void invalidCursorReturns422() throws Exception {
        when(service.list(eq("bad-cursor"), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_CURSOR", "cursor must be <createdAt>:<id>"));
        mvc.perform(get("/api/v1/orders")
                        .param("cursor", "bad-cursor")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CURSOR"));
    }

    @Test
    void invalidLimitAndStatusReturn422() throws Exception {
        when(service.list(isNull(), eq("0"), isNull()))
                .thenThrow(new ApiException(422, "INVALID_LIMIT", "limit must be 1-200"));
        mvc.perform(get("/api/v1/orders")
                        .param("limit", "0")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_LIMIT"));

        when(service.list(isNull(), isNull(), eq("unknown")))
                .thenThrow(new ApiException(422, "INVALID_STATUS", "status must be awaiting_local_patient or ready"));
        mvc.perform(get("/api/v1/orders")
                        .param("status", "unknown")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS"));
    }

    // --- passthrough: null/empty/max-length/Unicode+RTL+emoji, and response mapping ---

    @Test
    void createPassesThroughNullAndEmptyFieldsAndReturns201() throws Exception {
        when(service.create(any())).thenReturn(orderView());

        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(null, "", "", null, "", null, "", null, "", "", "null")))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/orders/" + ORDER_ID))
                .andExpect(jsonPath("$.id").value(ORDER_ID));

        verify(service).create(new OrderRequest(
                null, "", "", null, "", null, "", null, "", "", null));
    }

    @Test
    void createPassesThroughMaxLengthAndUnicodeFields() throws Exception {
        String maxQuestion = "Q".repeat(2000);
        String unicodeQuestion = "سبب \u200Fمريض 😀";
        String maxEncounter = "E".repeat(120);
        String maxOrderCode = "C".repeat(64);
        String maxPurpose = "P".repeat(120);
        String maxResponsible = "R".repeat(120);
        String maxQueue = "W".repeat(120);

        when(service.create(any())).thenReturn(orderView());

        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, maxEncounter, maxOrderCode, "routine",
                                maxQuestion, DEST, maxPurpose, GRANT, maxResponsible, maxQueue, "30")))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/orders/" + ORDER_ID));

        verify(service).create(new OrderRequest(
                PATIENT, maxEncounter, maxOrderCode, "routine", maxQuestion,
                DEST, maxPurpose, GRANT, maxResponsible, maxQueue, 30));

        when(service.create(any())).thenReturn(orderView());
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "routine",
                                unicodeQuestion, DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isCreated());

        verify(service).create(new OrderRequest(
                PATIENT, "ENC-1", "CBC", "routine", unicodeQuestion,
                DEST, "consult", GRANT, "dr-a", "lab-queue", 30));
    }

    @Test
    void authorizePassesThroughNullEmptyMaxLengthAndUnicodeAndReturns201() throws Exception {
        when(service.authorize(any())).thenReturn(authorizationView());

        mvc.perform(post("/api/v1/exchange/authorizations")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(authorizeBody(null, "", "", "null", "null")))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/exchange/authorizations/" + AUTH_ID))
                .andExpect(jsonPath("$.id").value(AUTH_ID));

        verify(service).authorize(new AuthorizationRequest(null, "", "", null, null));

        String maxOrderCode = "O".repeat(64);
        String unicodePurpose = "سبب \u200Fمريض 😀";
        when(service.authorize(any())).thenReturn(authorizationView());

        mvc.perform(post("/api/v1/exchange/authorizations")
                        .header("X-Synthetic-Subject", "admin-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(authorizeBody(maxOrderCode, DEST, unicodePurpose, "120", "7")))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/exchange/authorizations/" + AUTH_ID));

        verify(service).authorize(new AuthorizationRequest(maxOrderCode, DEST, unicodePurpose, 120, 7));
    }

    @Test
    void verifyPatientPassesThroughNullEmptyMaxLengthAndUnicode() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any())).thenReturn(workItemView());

        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(null, "", null, "")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(WORK_ITEM))
                .andExpect(jsonPath("$.state").value("ready"));

        verify(service).verifyPatient(WORK_ITEM, new VerifyPatientRequest(null, "", null, ""));

        String maxMrn = "M".repeat(64);
        String maxIssuer = "I".repeat(64);
        String unicodeAttestation = "سبب \u200Fمريض 😀";
        when(service.verifyPatient(eq(WORK_ITEM), any())).thenReturn(workItemView());

        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, maxMrn, maxIssuer, unicodeAttestation)))
                .andExpect(status().isOk());

        verify(service).verifyPatient(WORK_ITEM,
                new VerifyPatientRequest(LOCAL_PATIENT, maxMrn, maxIssuer, unicodeAttestation));
    }

    @Test
    void getReturnsOrderBody() throws Exception {
        when(service.get(eq(ORDER_ID))).thenReturn(orderView());

        mvc.perform(get("/api/v1/orders/" + ORDER_ID)
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(ORDER_ID))
                .andExpect(jsonPath("$.orderCode").value("CBC"))
                .andExpect(jsonPath("$.destinationOrg").value(DEST));
    }

    @Test
    void workItemsReturnsList() throws Exception {
        when(service.workItems()).thenReturn(List.of(workItemView()));

        mvc.perform(get("/api/v1/exchange/work-items")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(WORK_ITEM))
                .andExpect(jsonPath("$[0].state").value("ready"));
    }

    // --- list cursor/status/limit passthrough including midnight/DST UTC cursor (XCH-01/ARC-02) ---

    @Test
    void listPassesThroughMidnightAndDstUtcCursors() throws Exception {
        when(service.list(any(), any(), any())).thenReturn(new OrderPage(List.of(), null));

        String midnightDstSpring = "2026-03-29T00:00:00Z:" + ORDER_ID;
        mvc.perform(get("/api/v1/orders")
                        .param("cursor", midnightDstSpring)
                        .param("limit", "50")
                        .param("status", "awaiting_local_patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isEmpty());
        verify(service).list(midnightDstSpring, "50", "awaiting_local_patient");

        String dstFall = DST_FALL + ":" + ORDER_ID;
        mvc.perform(get("/api/v1/orders")
                        .param("cursor", dstFall)
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk());
        verify(service).list(eq(dstFall), isNull(), isNull());
    }

    @Test
    void badCursorFromServiceMapsTo422() throws Exception {
        String badCursor = "2026-11-20T09:07:06+00:00:" + ORDER_ID;
        when(service.list(eq(badCursor), isNull(), isNull()))
                .thenThrow(new ApiException(422, "INVALID_CURSOR", "cursor must be canonical <createdAt>:<id>"));
        mvc.perform(get("/api/v1/orders")
                        .param("cursor", badCursor)
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CURSOR"));
    }

    // --- nearest real protections / explicit behavior mappings (review follow-up) ---

    @Test
    void mismatchedLocalPatientOnVerifyReturnsIdentityMismatch() throws Exception {
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(403, "IDENTITY_MISMATCH",
                        "the local patient does not match the referred patient identity"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "WRONG-MRN", "ISS-1", "attested")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("IDENTITY_MISMATCH"));
    }

    @Test
    void repeatedVerifyReturnsAlreadyVerifiedConflict() throws Exception {
        // Nearest real protection for "same idempotency key twice/concurrent": no idempotency key
        // exists on this endpoint; repeated/concurrent verify is protected by service/DB and maps as 409.
        when(service.verifyPatient(eq(WORK_ITEM), any()))
                .thenThrow(new ApiException(409, "ALREADY_VERIFIED", "the work item is already verified"));
        mvc.perform(post("/api/v1/exchange/work-items/" + WORK_ITEM + "/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_VERIFIED"));
    }

    @Test
    void createWithMissingOrOtherTenantPatientReturnsNotFound() throws Exception {
        when(service.create(any())).thenThrow(new ApiException(404, "NOT_FOUND", "patient not found"));
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("patient not found"));
    }

    @Test
    void createWithMissingOrOtherTenantAuthorizationReturnsDisclosureNotAuthorized() throws Exception {
        // Real behavior (per OrderService): missing/other-tenant authorization maps to 403
        // DISCLOSURE_NOT_AUTHORIZED, not 404. Assert actual controller mapping.
        when(service.create(any()))
                .thenThrow(new ApiException(403, "DISCLOSURE_NOT_AUTHORIZED", "the disclosure is not authorized"));
        mvc.perform(post("/api/v1/orders")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody(PATIENT, "ENC-1", "CBC", "routine", "q", DEST, "consult", GRANT, "dr-a", "lab-queue", "30")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DISCLOSURE_NOT_AUTHORIZED"));
    }

    @Test
    void invalidVerifyPathIdReturns422() throws Exception {
        when(service.verifyPatient(eq("not-a-uuid"), any()))
                .thenThrow(new ApiException(422, "INVALID_INPUT", "id must be a UUID"));
        mvc.perform(post("/api/v1/exchange/work-items/not-a-uuid/verify-patient")
                        .header("X-Synthetic-Subject", "clinician-a")
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verifyBody(LOCAL_PATIENT, "MRN-1", "ISS-1", "attested")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }
}
