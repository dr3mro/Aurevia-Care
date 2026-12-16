package com.aurevia.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.events.DurableEventContract.DeliveryAuditEvent;
import com.aurevia.events.DurableEventContract.DeliveryState;
import com.aurevia.events.DurableEventContract.Outcome;
import com.aurevia.events.DurableEventContract.OutboxEvent;
import com.aurevia.events.DurableEventContract.PublishRequest;
import com.aurevia.events.DurableEventContract.ReplayRequest;
import com.aurevia.events.DurableEventContract.ReviewRequest;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * Edge-case HTTP coverage for {@link DeliveryController} (ARC-05 / OPS-05 / ARC-02).
 *
 * <p>Requests travel through the real controller, {@link DurableEventService},
 * {@link InMemoryDeliveryStore}, {@link TenantContextInterceptor} and
 * {@link ApiErrorHandler} with a fixed clock and synthetic identifiers. The
 * assertions pin behavior that exists today: validation at the trust boundary,
 * role denial, tenant-scoped concealment, stale-version preconditions, and
 * idempotent publish replay. No production code, contract or migration is
 * changed by this test.</p>
 */
class DeliveryControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String WORKER = "worker";
    private static final String ADMIN = "admin";
    private static final String OPERATOR = "operator";
    private static final String CLINICIAN = "clinician";
    private static final String AUDITOR = "auditor";
    private static final String AGGREGATE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ORDER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String PATIENT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String MISSING = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String DIGEST = "a".repeat(64);
    private static final String OTHER_DIGEST = "b".repeat(64);
    private static final String KEY = "edge-http-order-1";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryDeliveryStore store;
    private MockMvc mvc;
    private final ObjectMapper mapper = new ObjectMapper();

    /** Wires the real delivery controller/service with synthetic auth and a fixed clock. */
    @BeforeEach
    void setUp() {
        store = new InMemoryDeliveryStore();
        seed(store);
        mvc = mvcFor(store);
    }

    /** Clears the thread-bound tenant context after each request. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Null and blank publish fields are rejected with stable 422 codes before durable mutation. */
    @Test
    void nullAndBlankPublishFieldsAreRejected() throws Exception {
        assertInvalidPublish(null, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-null-agg",
                "INVALID_AGGREGATEID");
        assertInvalidPublish("", 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-empty-agg",
                "INVALID_AGGREGATEID");
        assertInvalidPublish("not-a-uuid", 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-bad-agg",
                "INVALID_AGGREGATEID");
        assertInvalidPublish(AGGREGATE, 1, null, "observation.result", "partner-lab", DIGEST, "k-null-sender",
                "INVALID_SENDER");
        assertInvalidPublish(AGGREGATE, 1, " ", "observation.result", "partner-lab", DIGEST, "k-blank-sender",
                "INVALID_SENDER");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", null, "partner-lab", DIGEST, "k-null-type",
                "INVALID_EVENTTYPE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", " ", "partner-lab", DIGEST, "k-blank-type",
                "INVALID_EVENTTYPE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", null, DIGEST, "k-null-ns",
                "INVALID_NAMESPACE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", " ", DIGEST, "k-blank-ns",
                "INVALID_NAMESPACE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", null, "k-null-digest",
                "INVALID_DIGEST");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", "", "k-empty-digest",
                "INVALID_DIGEST");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", "not-hex", "k-bad-digest",
                "INVALID_DIGEST");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, null,
                "INVALID_IDEMPOTENCYKEY");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, " ",
                "INVALID_IDEMPOTENCYKEY");
        assertInvalidPublish(AGGREGATE, 0, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-ver0",
                "INVALID_AGGREGATEVERSION");
        assertInvalidPublish(AGGREGATE, -1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-ver-neg",
                "INVALID_AGGREGATEVERSION");

        // No valid publish happened, so no durable delivery fact was written.
        assertTrue(store.auditEvents(ORG).isEmpty());
    }

    /** Mark-failed and dead-letter reason fields reject null/blank and oversize values. */
    @Test
    void nullBlankAndOversizeReasonsAreRejectedOnFailureRoutes() throws Exception {
        OutboxEvent event = publishOriginal();

        // @RequestParam reason binding: empty string reaches validation as blank.
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "1")
                        .param("reason", "   "), WORKER, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/dead-letter", event.eventId())
                        .param("reason", ""), WORKER, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        String tooLong = "r".repeat(257);
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "1")
                        .param("reason", tooLong), WORKER, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        // 256 is the max accepted reason and is stored as-is.
        String maxReason = "r".repeat(256);
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "1")
                        .param("reason", maxReason), WORKER, ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("failed"))
                .andExpect(jsonPath("$.detail").value(maxReason));

        // Null reason in JSON review/replay commands is rejected at the boundary.
        mvc.perform(headers(post("/api/v1/delivery/dead-letters/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReviewRequest(event.eventId(), "resolved", null))),
                ADMIN, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));

        mvc.perform(headers(post("/api/v1/delivery/replays")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReplayRequest(event.eventId(), " "))),
                ADMIN, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REASON"));
    }

    /** Token fields accept 128 chars and reject 129; digest must be 64 hex chars. */
    @Test
    void maxLengthAndDigestBoundariesAreEnforced() throws Exception {
        String token128 = "t".repeat(128);
        String token129 = "t".repeat(129);

        publish(new PublishRequest(AGGREGATE, 1, token128, "observation.result", "partner-lab", DIGEST, "k-token-128"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sender").value(token128));

        assertInvalidPublish(AGGREGATE, 1, token129, "observation.result", "partner-lab", DIGEST, "k-token-129",
                "INVALID_SENDER");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, token129,
                "INVALID_IDEMPOTENCYKEY");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", "a".repeat(63), "k-short-digest",
                "INVALID_DIGEST");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", "g".repeat(64), "k-nonhex-digest",
                "INVALID_DIGEST");
    }

    /** Unicode reason text is accepted and round-trips; token fields reject non-ASCII content. */
    @Test
    void unicodeReasonAcceptedAndTokenFieldsRejectNonAscii() throws Exception {
        OutboxEvent event = publishOriginal();
        String unicodeReason = "سبب \u200F🙂 timeout";

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "1")
                        .param("reason", unicodeReason), WORKER, ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("failed"))
                .andExpect(jsonPath("$.detail").value(unicodeReason));

        // Token fields are bounded non-sensitive identifiers: Arabic/RTL/emoji are rejected.
        assertInvalidPublish(AGGREGATE, 1, "lab🙂", "observation.result", "partner-lab", DIGEST, "k-emoji-sender",
                "INVALID_SENDER");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "ملاحظة", "partner-lab", DIGEST, "k-arabic-type",
                "INVALID_EVENTTYPE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner\u200Flab", DIGEST, "k-rtl-ns",
                "INVALID_NAMESPACE");
        assertInvalidPublish(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "مفتاح🙂",
                "INVALID_IDEMPOTENCYKEY");
    }

    /** A clinician cannot publish; worker cannot review/replay/read dead-letter queue or audit trail. */
    @Test
    void wrongRoleIsForbiddenAndAuditedWithoutStateChange() throws Exception {
        OutboxEvent event = publishOriginal();

        // Clinician may not publish.
        publishAs(new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-clinician"),
                CLINICIAN, ORG)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("FORBIDDEN"));
        DeliveryAuditEvent deniedPublish = lastAudit(ORG);
        assertEquals(Outcome.DENIED, deniedPublish.outcome());
        assertEquals("PUBLISH", deniedPublish.action().name());

        // Worker may not review dead letters.
        mvc.perform(headers(post("/api/v1/delivery/dead-letters/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReviewRequest(event.eventId(), "resolved", "reviewed"))),
                WORKER, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        // Worker may not replay.
        mvc.perform(headers(post("/api/v1/delivery/replays")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReplayRequest(event.eventId(), "replay reason"))),
                WORKER, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        // Worker may not read restricted dead-letter queue or audit trail.
        mvc.perform(headers(get("/api/v1/delivery/dead-letters"), WORKER, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        mvc.perform(headers(get("/api/v1/delivery/audit"), WORKER, ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        // Original event remains unchanged.
        OutboxEvent unchanged = store.outboxEvent(ORG, event.eventId()).orElseThrow();
        assertEquals(DeliveryState.PENDING, unchanged.state());
        assertEquals(1, unchanged.aggregateVersion());
    }

    /** Cross-tenant IDs are concealed as 404 and do not leak resource existence or mutate state. */
    @Test
    void crossTenantIdentifiersAreConcealedAsNotFound() throws Exception {
        OutboxEvent event = publishOriginal();

        // Other-org caller is active (seeded) but must not see or mutate ORG's event.
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/sent", event.eventId())
                        .header("If-Match", "1"), WORKER, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("NOT_FOUND"))
                .andExpect(jsonPath("$.eventId").doesNotExist())
                .andExpect(jsonPath("$.organizationId").doesNotExist());

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "1")
                        .param("reason", "timeout"), WORKER, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/delivered", event.eventId())
                        .header("If-Match", "1"), WORKER, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/retry", event.eventId())
                        .header("If-Match", "1"), WORKER, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(headers(post("/api/v1/delivery/dead-letters/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReviewRequest(event.eventId(), "resolved", "reviewed"))),
                ADMIN, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(headers(post("/api/v1/delivery/replays")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReplayRequest(event.eventId(), "replay reason"))),
                ADMIN, OTHER_ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        // Source tenant state unchanged; no other-org audit fact references the ORG event.
        OutboxEvent unchanged = store.outboxEvent(ORG, event.eventId()).orElseThrow();
        assertEquals(DeliveryState.PENDING, unchanged.state());
        assertEquals(1, unchanged.aggregateVersion());
        assertTrue(store.auditEvents(OTHER_ORG).stream()
                .noneMatch(audit -> event.eventId().equals(audit.resourceId()) && audit.outcome() == Outcome.SUCCESS));
    }

    /** Stale, missing and malformed If-Match preconditions are rejected with stable errors. */
    @Test
    void staleMissingAndMalformedIfMatchAreRejected() throws Exception {
        OutboxEvent event = publishOriginal();

        // Wrong version -> stale.
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/sent", event.eventId())
                        .header("If-Match", "2"), WORKER, ORG))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/failed", event.eventId())
                        .header("If-Match", "99")
                        .param("reason", "timeout"), WORKER, ORG))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        mvc.perform(headers(post("/api/v1/delivery/events/{id}/retry", event.eventId())
                        .header("If-Match", "0"), WORKER, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        // Malformed If-Match value.
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/sent", event.eventId())
                        .header("If-Match", "abc"), WORKER, ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_IF_MATCH"));

        // Blank If-Match reaches parse() and is treated as missing precondition.
        mvc.perform(headers(post("/api/v1/delivery/events/{id}/sent", event.eventId())
                        .header("If-Match", " "), WORKER, ORG))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));

        // Event remains pending at version 1 after all rejected preconditions.
        OutboxEvent unchanged = store.outboxEvent(ORG, event.eventId()).orElseThrow();
        assertEquals(DeliveryState.PENDING, unchanged.state());
        assertEquals(1, unchanged.aggregateVersion());
    }

    /** Same idempotency key + digest replayed twice returns the original event without a duplicate. */
    @Test
    void sameIdempotencyKeyTwiceReturnsOriginalEvent() throws Exception {
        PublishRequest request = new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "idempo-twice");

        MvcResult first = publish(request).andExpect(status().isCreated()).andReturn();
        MvcResult second = publish(request).andExpect(status().isCreated()).andReturn();

        String firstId = mapper.readTree(first.getResponse().getContentAsString()).get("eventId").asText();
        String secondId = mapper.readTree(second.getResponse().getContentAsString()).get("eventId").asText();
        assertEquals(firstId, secondId);
        assertEquals(1, store.outboxEvent(ORG, firstId).map(e -> 1).orElse(0));

        long publishCount = store.auditEvents(ORG).stream()
                .filter(audit -> "PUBLISH".equals(audit.action().name()) && audit.outcome() == Outcome.SUCCESS)
                .count();
        long duplicateCount = store.auditEvents(ORG).stream()
                .filter(audit -> "PUBLISH".equals(audit.action().name()) && audit.outcome() == Outcome.DUPLICATE)
                .count();
        assertEquals(1, publishCount);
        assertEquals(1, duplicateCount);
    }

    /** Concurrent publishes with the same key and digest converge on one original event. */
    @Test
    void concurrentPublishSameKeyAndDigestReturnsSameOriginalEvent() throws Exception {
        PublishRequest request = new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "idempo-concurrent");
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<String> call = () -> {
                ready.countDown();
                assertTrue(start.await(5, TimeUnit.SECONDS));
                MvcResult result = publish(request).andExpect(status().isCreated()).andReturn();
                return mapper.readTree(result.getResponse().getContentAsString()).get("eventId").asText();
            };
            Future<String> first = pool.submit(call);
            Future<String> second = pool.submit(call);
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            String firstId = first.get(10, TimeUnit.SECONDS);
            String secondId = second.get(10, TimeUnit.SECONDS);
            assertEquals(firstId, secondId);
            assertEquals(1, store.outboxEvent(ORG, firstId).map(e -> 1).orElse(0));
        } finally {
            pool.shutdownNow();
        }
    }

    /** An unreadable JSON body is rejected with a fixed 400 error without echoing content. */
    @Test
    void malformedJsonBodyIsRejectedWithoutEchoingPayload() throws Exception {
        mvc.perform(headers(post("/api/v1/delivery/events")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"aggregateId\":\"" + AGGREGATE + "\",\"sender\":\"secret"),
                WORKER, ORG))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"))
                .andExpect(jsonPath("$.message").value("request body could not be read"))
                .andExpect(jsonPath("$.sender").doesNotExist());
    }

    /**
     * Delivery has no client date/time/facility-timezone input; timestamps are server-generated.
     *
     * <p>This pins the real behavior for the templated midnight/DST/timezone case: the controller
     * accepts no temporal field, so the injected clock is the only time source. The fixed clock is
     * set to a UTC midnight instant to prove no wall-clock parsing or timezone conversion occurs.</p>
     */
    @Test
    void timestampsAreServerGeneratedWithNoClientDateTimeInput() throws Exception {
        // Rebuild MVC with a clock at UTC midnight (a boundary that would be sensitive if parsed).
        InMemoryDeliveryStore midnightStore = new InMemoryDeliveryStore();
        seed(midnightStore);
        MockMvc midnightMvc = mvcFor(midnightStore, Instant.parse("2026-03-29T00:00:00Z"));

        PublishRequest request = new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "midnight-key");
        MvcResult result = midnightMvc.perform(post("/api/v1/delivery/events")
                        .header("X-Synthetic-Subject", WORKER)
                        .header("X-Active-Organization", ORG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.createdAt").value("2026-03-29T00:00:00Z"))
                .andReturn();
        String eventId = mapper.readTree(result.getResponse().getContentAsString()).get("eventId").asText();
        assertEquals(Instant.parse("2026-03-29T00:00:00Z"),
                midnightStore.outboxEvent(ORG, eventId).orElseThrow().createdAt());
        TenantContext.clear();
    }

    /** Build the MVC pipeline for one store with the default fixed clock. */
    private MockMvc mvcFor(InMemoryDeliveryStore deliveryStore) {
        return mvcFor(deliveryStore, NOW);
    }

    /** Build the MVC pipeline for one store with an explicit fixed instant. */
    private MockMvc mvcFor(InMemoryDeliveryStore deliveryStore, Instant now) {
        DurableEventService deliveryService = new DurableEventService(deliveryStore, new DeliveryActions(),
                Clock.fixed(now, ZoneOffset.UTC));
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        return MockMvcBuilders.standaloneSetup(new DeliveryController(deliveryService))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
    }

    /** Seeds synthetic memberships, order and patient references for both tenants. */
    private void seed(InMemoryDeliveryStore deliveryStore) {
        deliveryStore.addMember(ORG, WORKER, "worker", true);
        deliveryStore.addMember(ORG, OPERATOR, "operator", true);
        deliveryStore.addMember(ORG, ADMIN, "integration_admin", true);
        deliveryStore.addMember(ORG, CLINICIAN, "clinician", true);
        deliveryStore.addMember(ORG, AUDITOR, "privacy_auditor", true);
        deliveryStore.addMember(OTHER_ORG, WORKER, "worker", true);
        deliveryStore.addMember(OTHER_ORG, ADMIN, "integration_admin", true);
        deliveryStore.addMember(OTHER_ORG, CLINICIAN, "clinician", true);
        deliveryStore.addOrder(ORG, ORDER, PATIENT);
        deliveryStore.addPatient(ORG, PATIENT);
    }

    /** Binds synthetic subject and active organization headers on one request. */
    private MockHttpServletRequestBuilder headers(MockHttpServletRequestBuilder builder,
                                                  String subject, String organization) {
        return builder.header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization);
    }

    /** Publishes the standard synthetic event through the real HTTP pipeline. */
    private OutboxEvent publishOriginal() throws Exception {
        MvcResult result = publish(new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, KEY))
                .andExpect(status().isCreated())
                .andReturn();
        return mapper.readValue(result.getResponse().getContentAsString(), OutboxEvent.class);
    }

    /** Performs a publish request as the default worker in the default org. */
    private ResultActions publish(PublishRequest request) throws Exception {
        return publishAs(request, WORKER, ORG);
    }

    /** Performs a publish request as a chosen subject in a chosen organization. */
    private ResultActions publishAs(PublishRequest request, String subject, String organization) throws Exception {
        return mvc.perform(headers(post("/api/v1/delivery/events")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)),
                subject, organization));
    }

    /** Asserts a publish request is rejected with the given stable 422 code. */
    private void assertInvalidPublish(String aggregateId, int version, String sender, String eventType,
                                      String namespace, String digest, String key, String code) throws Exception {
        publish(new PublishRequest(aggregateId, version, sender, eventType, namespace, digest, key))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value(code));
    }

    /** Returns the most recent audit fact for the given organization. */
    private DeliveryAuditEvent lastAudit(String organizationId) {
        List<DeliveryAuditEvent> events = store.auditEvents(organizationId);
        return events.get(events.size() - 1);
    }
}
