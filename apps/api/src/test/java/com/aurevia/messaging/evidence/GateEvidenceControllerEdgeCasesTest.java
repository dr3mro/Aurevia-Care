package com.aurevia.messaging.evidence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.messaging.evidence.GateEvidenceContract.AccessibilityCheck;
import com.aurevia.messaging.evidence.GateEvidenceContract.AuditEvent;
import com.aurevia.messaging.evidence.GateEvidenceContract.Availability;
import com.aurevia.messaging.evidence.GateEvidenceContract.DowntimeRunbook;
import com.aurevia.messaging.evidence.GateEvidenceContract.EvidenceInput;
import com.aurevia.messaging.evidence.GateEvidenceContract.IdempotentCommand;
import com.aurevia.messaging.evidence.GateEvidenceContract.JournalEvent;
import com.aurevia.messaging.evidence.GateEvidenceContract.LatencySample;
import com.aurevia.messaging.evidence.GateEvidenceContract.LoadProfile;
import com.aurevia.messaging.evidence.GateEvidenceContract.RestoreResult;
import com.aurevia.messaging.evidence.GateEvidenceContract.Snapshot;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * Controller edge-case coverage for {@link GateEvidenceController} (MSG-01, ARC-02).
 *
 * <p>Pins HTTP boundary behavior that the existing controller test does not
 * exercise: context-org binding (not body), max-length/Unicode text pass-through,
 * blank audit text yielding a domain FAIL verdict (not a 4xx), missing body
 * binding rejection, midnight/DST UTC instants, and deterministic duplicate POSTs.
 * Cases with no controller input (wrong role, cross-tenant resource id lookup,
 * stale version, idempotency key, facility timezone field) are not asserted as
 * behavior the code has; the nearest real protections are documented in the
 * worker notes. Fixtures are synthetic; no patient data is used.</p>
 */
class GateEvidenceControllerEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final Instant NOW = Instant.parse("2026-11-19T16:00:00Z");

    private MockMvc mvc;
    private ObjectMapper mapper;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), clock);
        GateEvidenceController controller = new GateEvidenceController(service);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
        mapper = new ObjectMapper();
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void producesReportScopedToContextOrganization_notBody() throws Exception {
        // ARC-02: the organization is taken from the authenticated tenant context,
        // never from the request body (EvidenceInput has no organization field). The
        // same fixture evaluated under different contexts returns each context's org.
        String body = mapper.writeValueAsString(validInput());

        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationId").value(ORG_A))
                .andExpect(jsonPath("$.verdict").value("PASS"));

        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationId").value(ORG_B))
                .andExpect(jsonPath("$.verdict").value("PASS"));
    }

    @Test
    void maxLengthAndUnicodeTextFieldsAcceptedInBody() throws Exception {
        // No max-length or character-set validation exists on audit/snapshot text
        // fields today; the evaluator checks only for blank/null. Max-length strings
        // and Arabic/RTL mark/emoji content are accepted verbatim and evaluate to PASS.
        String longText = "synthetic-audit-value-".repeat(200) + "نهاية";
        String rtl = "\u200F";
        String emoji = "🙂";
        String arabic = "منظمة-عيادة-مختبر";
        String unicode = arabic + rtl + "-" + emoji + "-" + longText;

        EvidenceInput input = new EvidenceInput(
                new Snapshot("snap-" + unicode, "v-" + unicode, NOW.minusSeconds(60)),
                List.of(new JournalEvent("evt-" + arabic + emoji, "hash-" + unicode, NOW.minusSeconds(30))),
                new RestoreResult("snap-" + unicode + "|hash-" + unicode,
                        List.of("evt-" + arabic + emoji), NOW.minusSeconds(20), NOW.minusSeconds(10)),
                new DowntimeRunbook(true, true, true, true),
                List.of(new IdempotentCommand("key-" + unicode, "digest-" + unicode)),
                List.of(new IdempotentCommand("key-" + unicode, "digest-" + unicode)),
                LoadProfile.PILOT,
                List.of(new LatencySample(false, 40), new LatencySample(true, 800)),
                new Availability(999, 1000),
                accessibility(),
                List.of(new AuditEvent("actor-" + unicode, "purpose-" + unicode,
                        "scope-" + unicode, "corr-" + unicode, "READ-" + arabic,
                        "resource-" + emoji, NOW.minusSeconds(5), "SUCCESS-" + rtl + arabic)));

        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(input))
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationId").value(ORG_A))
                .andExpect(jsonPath("$.verdict").value("PASS"))
                .andExpect(jsonPath("$.records.length()").value(5));
    }

    @Test
    void emptyOrBlankAuditTextFieldsYieldFailVerdictNotException() throws Exception {
        // Blank audit text is a domain-level evaluation failure (OPS-02 completeness),
        // not a request-binding/validation exception. The controller returns 200 with
        // a FAIL audit record carrying the specific missing-field codes.
        EvidenceInput input = new EvidenceInput(
                new Snapshot("snap", "v1", NOW.minusSeconds(60)),
                List.of(new JournalEvent("evt", "hash", NOW.minusSeconds(30))),
                new RestoreResult("snap|hash", List.of("evt"), NOW.minusSeconds(20), NOW.minusSeconds(10)),
                new DowntimeRunbook(true, true, true, true),
                List.of(new IdempotentCommand("key", "digest")),
                List.of(new IdempotentCommand("key", "digest")),
                LoadProfile.PILOT,
                List.of(new LatencySample(false, 40), new LatencySample(true, 800)),
                new Availability(999, 1000),
                accessibility(),
                List.of(new AuditEvent(" ", "", "   ", "\t", "\n", " \t ",
                        NOW.minusSeconds(5), "")));

        MvcResult result = mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(input))
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verdict").value("FAIL"))
                .andExpect(jsonPath("$.records[4].category").value("AUDIT"))
                .andExpect(jsonPath("$.records[4].verdict").value("FAIL"))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertTrue(body.contains("ACTOR_MISSING"));
        assertTrue(body.contains("PURPOSE_MISSING"));
        assertTrue(body.contains("SCOPE_MISSING"));
        assertTrue(body.contains("CORRELATION_MISSING"));
        assertTrue(body.contains("ACTION_MISSING"));
        assertTrue(body.contains("RESOURCE_MISSING"));
        assertTrue(body.contains("OUTCOME_MISSING"));
        // Timestamp was supplied (non-null) and the freshly built chain is valid.
        assertFalse(body.contains("TIMESTAMP_MISSING"));
        assertFalse(body.contains("CHAIN_INVALID"));
    }

    @Test
    void missingActiveOrganizationHeaderFailsClosed() throws Exception {
        // ARC-02 fail-closed: an authenticated subject without an explicit tenant
        // selection must not reach the controller/service.
        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(validInput()))
                        .header("X-Synthetic-Subject", "auditor-a"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_TENANT_SELECTION"));
    }

    @Test
    void missingBodyIsRejectedByBinding() throws Exception {
        // @RequestBody is required by default; a missing body is an unreadable
        // message handled by ApiErrorHandler as a stable 400 MALFORMED_REQUEST_BODY.
        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
    }

    @Test
    void malformedJsonBodyIsRejectedByBinding() throws Exception {
        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not-json")
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
    }

    @Test
    void nullJsonBodyIsRejectedByBinding() throws Exception {
        // A JSON null literal is not a readable EvidenceInput body; the same stable
        // 400 binding error is returned (no stack trace / no payload reflection).
        mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("null")
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
    }

    @Test
    void midnightUtcAndDstBoundaryInstantsAreEvaluatedDeterministically() throws Exception {
        // Instants are evaluated by Duration only; there is no facility-timezone
        // field. Midnight UTC and a UTC interval that straddles the Europe/Paris
        // spring-forward (01:50 CET -> 03:10 CEST) produce deterministic PASS results.
        // The clock is fixed at 01:00:00Z (inside the DST window) so RPO/RTO are
        // evaluated deterministically; the audit event timestamp is midnight UTC.
        Instant midnight = Instant.parse("2026-03-29T00:00:00Z");
        Instant beforeSpringForward = Instant.parse("2026-03-29T00:50:00Z");
        Instant afterSpringForward = Instant.parse("2026-03-29T01:10:00Z");
        Clock dstClock = Clock.fixed(Instant.parse("2026-03-29T01:00:00Z"), ZoneOffset.UTC);
        GateEvidenceService dstService = new GateEvidenceService(new EvidenceHash(), dstClock);
        GateEvidenceController dstController = new GateEvidenceController(dstService);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        MockMvc dstMvc = MockMvcBuilders.standaloneSetup(dstController)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();

        EvidenceInput input = new EvidenceInput(
                new Snapshot("snap-dst", "v3", beforeSpringForward),
                List.of(new JournalEvent("evt-dst", "hash-dst", beforeSpringForward.plusSeconds(120))),
                new RestoreResult("snap-dst|hash-dst", List.of("evt-dst"),
                        beforeSpringForward.plusSeconds(300), afterSpringForward),
                new DowntimeRunbook(true, true, true, true),
                List.of(new IdempotentCommand("key-dst", "digest-dst")),
                List.of(new IdempotentCommand("key-dst", "digest-dst")),
                LoadProfile.PILOT,
                List.of(new LatencySample(false, 40), new LatencySample(true, 800)),
                new Availability(999, 1000),
                accessibility(),
                List.of(new AuditEvent("actor", "TREATMENT", "facility", "corr", "READ", "chart",
                        midnight, "SUCCESS")));

        dstMvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(input))
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationId").value(ORG_A))
                .andExpect(jsonPath("$.verdict").value("PASS"))
                .andExpect(jsonPath("$.records[0].verdict").value("PASS"))
                .andExpect(jsonPath("$.records[0].detail").value("PASS rpo=10m rto=15m events=1"));
    }

    @Test
    void duplicateIdenticalPostReturnsSameDeterministicReport() throws Exception {
        // No idempotency-key input exists on this endpoint. The nearest real
        // protection is deterministic evaluation: the same fixture posted twice with
        // the same fixed clock and context yields the same verdict and record set.
        String body = mapper.writeValueAsString(validInput());

        MvcResult first = mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verdict").value("PASS"))
                .andReturn();

        MvcResult second = mvc.perform(post("/api/v1/gate-evidence/produce")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", "auditor-a")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verdict").value("PASS"))
                .andReturn();

        assertEquals(first.getResponse().getContentAsString(), second.getResponse().getContentAsString());
    }

    private static EvidenceInput validInput() {
        return new EvidenceInput(
                new Snapshot("snap", "v1", NOW.minusSeconds(60)),
                List.of(new JournalEvent("evt", "hash", NOW.minusSeconds(30))),
                new RestoreResult("snap|hash", List.of("evt"), NOW.minusSeconds(20), NOW.minusSeconds(10)),
                new DowntimeRunbook(true, true, true, true),
                List.of(new IdempotentCommand("key", "digest")),
                List.of(new IdempotentCommand("key", "digest")),
                LoadProfile.PILOT,
                List.of(new LatencySample(false, 40), new LatencySample(true, 800)),
                new Availability(999, 1000),
                accessibility(),
                List.of(new AuditEvent("subject", "TREATMENT", "facility", "corr", "READ", "chart",
                        NOW.minusSeconds(5), "SUCCESS")));
    }

    private static List<AccessibilityCheck> accessibility() {
        return List.of(
                new AccessibilityCheck("LABEL", "en", false, true, "ux-owner"),
                new AccessibilityCheck("ROLE", "en", false, true, "ux-owner"),
                new AccessibilityCheck("SCREEN_READER", "en", false, true, "ux-owner"),
                new AccessibilityCheck("RTL", "en", false, true, "ux-owner"),
                new AccessibilityCheck("LABEL", "ar", true, true, "ux-owner"),
                new AccessibilityCheck("ROLE", "ar", true, true, "ux-owner"),
                new AccessibilityCheck("SCREEN_READER", "ar", true, true, "ux-owner"),
                new AccessibilityCheck("RTL", "ar", true, true, "ux-owner"));
    }
}
