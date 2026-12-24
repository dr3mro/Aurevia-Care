package com.aurevia.messaging.governance;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.RequestParam;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.messaging.governance.MessagingAuditContract.CreateExportRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.ExportProvenance;
import com.aurevia.messaging.governance.MessagingAuditContract.PlaceHoldRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.ReleaseHoldRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.RequestCopyRequest;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * Edge-case HTTP coverage for {@link MessagingGovernanceController} (MSG-01, ARC-02).
 *
 * <p>These tests drive the real MVC pipeline (tenant interceptor and API error
 * handler) with the same synthetic fixtures as the neighbouring controller test.
 * They pin only behavior the service has today: input validation, max-length
 * boundaries, Unicode pass-through, role denial, cross-tenant concealment as
 * 404, and the duplicate-hold conflict. No production code is changed.</p>
 *
 * <p>Not applicable to this controller/service (recorded in task notes): stale
 * version (no version/If-Match precondition), idempotency key (no Idempotency-Key
 * input), and facility time-zone/date input (no date-time request field; the
 * service uses an injected {@link Clock}).</p>
 */
class MessagingGovernanceControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String AUDITOR = "auditor";
    private static final String ADMIN = "admin";
    private static final String CLINICIAN = "clinician";
    private static final String PATIENT = "patient";
    private static final String RESOURCE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String OTHER_RESOURCE = "99999999-9999-9999-9999-999999999999";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryMessagingGovernanceStore store;
    private MockMvc mvc;
    private final ObjectMapper mapper = new ObjectMapper();

    /** Wire the real service and store behind the controller through the MVC pipeline. */
    @BeforeEach
    void setUp() {
        store = new InMemoryMessagingGovernanceStore();
        store.addMember(ORG, AUDITOR, "privacy_auditor", true);
        store.addMember(ORG, ADMIN, "tenant_admin", true);
        store.addMember(ORG, CLINICIAN, "clinician", true);
        store.addMember(ORG, PATIENT, "patient", true);
        store.addMember(OTHER_ORG, ADMIN, "tenant_admin", true);
        store.addResource(ORG, RESOURCE, "conversation", NOW);
        MessagingGovernanceService service = new MessagingGovernanceService(store,
                new MessagingGovernanceActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new MessagingGovernanceController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    /** Clear the thread-bound tenant context after each request. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder builder,
            String subject, String organization) {
        return builder.header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization);
    }

    private MockHttpServletRequestBuilder asAuditor(MockHttpServletRequestBuilder builder) {
        return as(builder, AUDITOR, ORG);
    }

    @Test
    void placeHoldRejectsNullOrBlankReasonAndInvalidResourceId() throws Exception {
        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, null))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "   "))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, ""))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(null, "reason"))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_RESOURCEID"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest("not-a-uuid", "reason"))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_RESOURCEID"));
    }

    @Test
    void releaseHoldRejectsBlankReason() throws Exception {
        // Place a valid hold first so the release target exists.
        String holdBody = mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "valid reason"));
        String created = mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON).content(holdBody))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String holdId = mapper.readTree(created).get("id").asText();

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest(" "))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest(""))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));
    }

    @Test
    void createExportRejectsNullOrBlankScope() throws Exception {
        ExportProvenance provenance = new ExportProvenance(RESOURCE, "rev-1", "record_access");

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/exports"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new CreateExportRequest(null, 600L, provenance))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SCOPE"));

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/exports"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new CreateExportRequest(" ", 600L, provenance))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_SCOPE"));
    }

    @Test
    void requestCopyRejectsNullOrBlankPurpose() throws Exception {
        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, null))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PURPOSE"));

        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, ""))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PURPOSE"));
    }

    @Test
    void recordActionRejectsUnknownAndGovernanceCommandActions() throws Exception {
        String unknown = """
                {"action":"nope","resourceId":"%s","unitId":"unit-1"}
                """.formatted(RESOURCE);
        mvc.perform(as(post("/api/v1/messaging-governance/actions"), CLINICIAN, ORG)
                        .contentType(MediaType.APPLICATION_JSON).content(unknown))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ACTION"));

        // Governance commands cannot be self-reported through the generic recorder.
        String holdPlace = """
                {"action":"hold_place","resourceId":"%s","unitId":"unit-1"}
                """.formatted(RESOURCE);
        mvc.perform(as(post("/api/v1/messaging-governance/actions"), ADMIN, ORG)
                        .contentType(MediaType.APPLICATION_JSON).content(holdPlace))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ACTION"));
    }

    @Test
    void maxLengthReasonAcceptedAndOverLimitRejectedOverHttp() throws Exception {
        String reason256 = "a".repeat(256);
        String reason257 = "a".repeat(257);

        String created = mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, reason256))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reason").value(reason256))
                .andReturn().getResponse().getContentAsString();
        String holdId = mapper.readTree(created).get("id").asText();

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, reason257))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        // Release also enforces the same max length on reason.
        String release257 = "b".repeat(257);
        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest(release257))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        String release256 = "b".repeat(256);
        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest(release256))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.releasedReason").value(release256));
    }

    @Test
    void maxLengthPurposeAcceptedAndOverLimitRejectedOverHttp() throws Exception {
        String purpose128 = "p".repeat(128);
        String purpose129 = "p".repeat(129);

        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, purpose128))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.purpose").value(purpose128))
                .andExpect(jsonPath("$.status").value("ROUTED"));

        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, purpose129))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PURPOSE"));
    }

    @Test
    void unicodeArabicRtlAndEmojiAreAcceptedInTextFieldsOverHttp() throws Exception {
        String unicodeReason = "\u0633\u0628\u0628 \u200F\u0625\u064A\u0642\u0627\u0641 \uD83D\uDCC4";
        String created = mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, unicodeReason))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reason").value(unicodeReason))
                .andReturn().getResponse().getContentAsString();
        String holdId = mapper.readTree(created).get("id").asText();

        String unicodeRelease = unicodeReason + " \u2705";
        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest(unicodeRelease))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.releasedReason").value(unicodeRelease));

        String unicodePurpose = "\u0637\u0644\u0628 \u0646\u0633\u062E\u0629 \u200F\uD83D\uDE42";
        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, unicodePurpose))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.purpose").value(unicodePurpose));
    }

    @Test
    void wrongRoleIsDeniedOverHttp() throws Exception {
        ExportProvenance provenance = new ExportProvenance(RESOURCE, "rev-1", "record_access");

        mvc.perform(as(post("/api/v1/messaging-governance/legal-holds"), CLINICIAN, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "reason"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(as(get("/api/v1/messaging-governance/audit"), CLINICIAN, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(as(post("/api/v1/messaging-governance/exports"), PATIENT, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new CreateExportRequest("conversation", 600L, provenance))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(as(post("/api/v1/messaging-governance/copy-requests"), CLINICIAN, ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RequestCopyRequest(RESOURCE, "record_access"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(as(get("/api/v1/messaging-governance/retention/{resourceId}", RESOURCE), PATIENT, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * Cross-tenant identifiers must look like not found (ARC-02 concealment).
     *
     * <p>This mock-backed in-memory lookup proves only the controller/service
     * concealment decision (404 NOT_FOUND, not 403). PostgreSQL FORCE RLS
     * isolation for messaging governance tables is proven by the real-PostgreSQL
     * integration test
     * {@code com.aurevia.messaging.governance.it.JdbcMessagingGovernanceStoreIntegrationTest}
     * (cross-tenant WITH CHECK/RLS rejection assertions).</p>
     */
    @Test
    void crossTenantIdentifiersAreConcealedAsNotFoundOverHttp() throws Exception {
        // Hold exists in ORG; OTHER_ORG admin must not see it.
        String created = mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "hold reason"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String holdId = mapper.readTree(created).get("id").asText();

        mvc.perform(as(post("/api/v1/messaging-governance/legal-holds"), ADMIN, OTHER_ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "reason"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(as(post("/api/v1/messaging-governance/legal-holds/{id}/release", holdId), ADMIN, OTHER_ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReleaseHoldRequest("release"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        ExportProvenance provenance = new ExportProvenance(RESOURCE, "rev-1", "record_access");
        mvc.perform(as(post("/api/v1/messaging-governance/exports"), ADMIN, OTHER_ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new CreateExportRequest("conversation", 600L, provenance))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(as(get("/api/v1/messaging-governance/retention/{resourceId}", RESOURCE), ADMIN, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void duplicateActiveHoldIsRejectedAsConflictOverHttp() throws Exception {
        // Nearest real protection for "same request sent twice": no idempotency key exists
        // on this endpoint, but a second active hold on the same resource is rejected.
        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "first hold"))))
                .andExpect(status().isCreated());

        mvc.perform(asAuditor(post("/api/v1/messaging-governance/legal-holds"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new PlaceHoldRequest(RESOURCE, "second hold"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("HOLD_EXISTS"));
    }
    @Test
    void releaseHoldHasNoRequestParamReason() throws Exception {
        Class<?> c = MessagingGovernanceController.class;
        for (java.lang.reflect.Method m : c.getDeclaredMethods()) {
            if (!m.getName().equals("releaseHold")) continue;
            for (java.lang.reflect.Parameter p : m.getParameters()) {
                org.springframework.web.bind.annotation.RequestParam rp = p.getAnnotation(org.springframework.web.bind.annotation.RequestParam.class);
                if (rp != null) {
                    org.junit.jupiter.api.Assertions.fail("releaseHold must not have @RequestParam");
                }
            }
        }
    }

}
