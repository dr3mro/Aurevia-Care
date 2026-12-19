package com.aurevia.therapy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.ApiException;
import com.aurevia.staff.StaffRepository;
import com.aurevia.tenant.TenantContext;
import com.aurevia.therapy.TherapyContract.ReferralRequest;
import com.aurevia.therapy.TherapyContract;
import com.aurevia.web.TenantContextInterceptor;

import tools.jackson.databind.ObjectMapper;

/**
 * Edge-case HTTP coverage for {@link TherapyController} on PT-01 and ARC-02.
 *
 * <p>These tests exercise only behavior the controller and service have today through
 * the real controller entry points. They cover input boundary validation, Unicode/RTL/emoji
 * text, non-empty wrong-role denial, cross-tenant invisibility, natural-key referral
 * duplicate handling (sequential and deterministic concurrent), and opaque date strings.
 * No stale-version/If-Match case exists because the controller exposes no version
 * precondition; no Idempotency-Key header exists, so duplicate handling is asserted on
 * the referralId natural key.</p>
 */
class TherapyControllerEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "pt-clinician-a";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";

    private StaffRepository staff;
    private MockMvc mvc;
    private TherapyController controller;
    private ObjectMapper mapper;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        InMemoryTherapyStore store = new InMemoryTherapyStore();
        TherapyService service = new TherapyService(store, clock);
        staff = mock(StaffRepository.class);
        when(staff.activeRoles(SUBJECT)).thenReturn(List.of("pt_clinician"));
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));
        controller = new TherapyController(service, staff, transactions);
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

    /**
     * Null/blank required text and null/malformed/blank patientId are rejected by the
     * real controller path with the service's structured 422 codes.
     */
    @Test
    void postRejectsNullBlankAndMalformedInputs() throws Exception {
        postExpectingInvalid(new ReferralRequest(null, PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRALID");
        postExpectingInvalid(new ReferralRequest(" ", PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRALID");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "  "),
                "INVALID_CLINICALQUESTION");
        postExpectingInvalid(new ReferralRequest("ref", null, "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_PATIENTID");
        postExpectingInvalid(new ReferralRequest("ref", " ", "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_PATIENTID");
        postExpectingInvalid(new ReferralRequest("ref", "not-a-uuid", "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_PATIENTID");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRERORG");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", null, "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRERSUBJECT");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", "sub", "", "q"),
                "INVALID_RECEIVEDAT");
    }

    /**
     * Over-maximum-length text is rejected at the service boundary reached via HTTP.
     */
    @Test
    void postRejectsOverMaximumLengthText() throws Exception {
        postExpectingInvalid(new ReferralRequest("r".repeat(129), PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRALID");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "o".repeat(129), "sub", "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRERORG");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", "s".repeat(129), "2026-11-20T09:00:00Z", "q"),
                "INVALID_REFERRERSUBJECT");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", "sub", "t".repeat(65), "q"),
                "INVALID_RECEIVEDAT");
        postExpectingInvalid(new ReferralRequest("ref", PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "q".repeat(501)),
                "INVALID_CLINICALQUESTION");
    }

    /**
     * Maximum-length fields and Unicode/RTL-mark/emoji text are accepted and echoed.
     */
    @Test
    void postAcceptsMaxLengthAndUnicodeRtlEmojiText() throws Exception {
        String unicodeQuestion = "ألم الركبة \u200F rehab 😀";
        ReferralRequest request = new ReferralRequest(
                "r".repeat(128),
                PATIENT,
                "o".repeat(128),
                "s".repeat(128),
                "t".repeat(64),
                unicodeQuestion);
        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request))
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.referralId").value("r".repeat(128)))
                .andExpect(jsonPath("$.referrerOrg").value("o".repeat(128)))
                .andExpect(jsonPath("$.referrerSubject").value("s".repeat(128)))
                .andExpect(jsonPath("$.receivedAt").value("t".repeat(64)))
                .andExpect(jsonPath("$.clinicalQuestion").value(unicodeQuestion));
    }

    /**
     * A caller with a present but non-authorized role is denied on POST and GET (ARC-02).
     */
    @Test
    void wrongRolePresentButNotAllowedIsForbidden() throws Exception {
        when(staff.activeRoles("tenant-admin-user")).thenReturn(List.of("tenant_admin"));

        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validBody("ref-wrong-role"))
                        .header("X-Synthetic-Subject", "tenant-admin-user")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        String episodeId = createEpisode("ref-for-read", ORG_A, SUBJECT);
        mvc.perform(get("/api/v1/therapy/episodes/{id}", episodeId)
                        .header("X-Synthetic-Subject", "tenant-admin-user")
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * An episode created in ORG_A is invisible to ORG_B and reads as not found (ARC-02).
     *
     * <p>This uses the in-memory store, so it proves the controller/service concealment
     * decision (404 NOT_FOUND) and not PostgreSQL FORCE RLS isolation. Real-tenant
     * isolation is proven by the Postgres-backed therapy integration tests.</p>
     */
    @Test
    void otherTenantEpisodeReadLooksLikeNotFound() throws Exception {
        String episodeId = createEpisode("ref-cross-tenant", ORG_A, SUBJECT);

        mvc.perform(get("/api/v1/therapy/episodes/{id}", episodeId)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_B))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * A missing episode in the same tenant returns not found, distinguishing absence from
     * cross-tenant concealment.
     */
    @Test
    void unknownEpisodeInSameTenantReturnsNotFound() throws Exception {
        mvc.perform(get("/api/v1/therapy/episodes/{id}", "00000000-0000-0000-0000-000000000000")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    /**
     * Same referralId sent twice sequentially is accepted once then rejected as a conflict
     * (natural-key idempotency; the controller has no Idempotency-Key header).
     */
    @Test
    void postSameReferralIdTwiceSequentiallyReturnsConflict() throws Exception {
        String body = validBody("ref-dup-seq");
        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));
    }

    /**
     * Same referralId sent at the same time yields one 201 and one 409 deterministically.
     * The controller entry point is invoked concurrently with per-thread tenant context.
     */
    @Test
    void postSameReferralIdConcurrentlyAllowsOnlyOneWinner() throws Exception {
        CoordinatingReferralStore store = new CoordinatingReferralStore("ref-concurrent");
        Clock clock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        TherapyService concurrentService = new TherapyService(store, clock);
        StaffRepository concurrentStaff = mock(StaffRepository.class);
        when(concurrentStaff.activeRoles(SUBJECT)).thenReturn(List.of("pt_clinician"));
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));
        TherapyController concurrentController = new TherapyController(concurrentService, concurrentStaff, transactions);
        ReferralRequest request = new ReferralRequest("ref-concurrent", PATIENT, "org", "sub",
                "2026-11-20T09:00:00Z", "question");

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            Future<Object> first = executor.submit(() -> acceptOrConflict(concurrentController, request, ready, start));
            Future<Object> second = executor.submit(() -> acceptOrConflict(concurrentController, request, ready, start));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            Object firstResult = first.get(5, TimeUnit.SECONDS);
            Object secondResult = second.get(5, TimeUnit.SECONDS);
            TherapyContract.Episode winner = firstResult instanceof TherapyContract.Episode episode ? episode : null;
            ApiException loser = firstResult instanceof ApiException failure ? failure : null;
            if (secondResult instanceof TherapyContract.Episode episode) {
                winner = episode;
            }
            if (secondResult instanceof ApiException failure) {
                loser = failure;
            }
            assertNotNull(winner, "one concurrent accept must succeed");
            assertNotNull(loser, "the other concurrent accept must conflict");
            assertEquals(409, loser.status());
            assertEquals("CONFLICT", loser.code());
            assertEquals(1, store.savedEpisodeCount());
        } finally {
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(5, TimeUnit.SECONDS));
        }
    }

    /**
     * Opaque receivedAt date strings (midnight, DST offsets, facility time zones) are accepted.
     * The controller/service does no timezone logic; it validates only as non-blank text.
     */
    @Test
    void postAcceptsOpaqueDateStringsIncludingDstAndTimeZones() throws Exception {
        assertAcceptedReceivedAt("ref-midnight", "2026-11-20T00:00:00Z");
        assertAcceptedReceivedAt("ref-dst-spring", "2026-03-29T02:30:00+02:00");
        assertAcceptedReceivedAt("ref-dst-fall", "2026-11-01T01:30:00-04:00");
        assertAcceptedReceivedAt("ref-facility-tz", "2026-11-20T09:00:00+03:00");
    }

    private void assertAcceptedReceivedAt(String referralId, String receivedAt) throws Exception {
        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ReferralRequest(
                                referralId, PATIENT, "org", "sub", receivedAt, "question")))
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.receivedAt").value(receivedAt));
    }

    private void postExpectingInvalid(ReferralRequest request, String code) throws Exception {
        mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request))
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG_A))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value(code));
    }

    private String validBody(String referralId) throws Exception {
        return mapper.writeValueAsString(new ReferralRequest(
                referralId, PATIENT, "org", "sub", "2026-11-20T09:00:00Z", "question"));
    }

    private String createEpisode(String referralId, String org, String subject) throws Exception {
        MvcResult result = mvc.perform(post("/api/v1/therapy/episodes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validBody(referralId))
                        .header("X-Synthetic-Subject", subject)
                        .header("X-Active-Organization", org))
                .andExpect(status().isCreated())
                .andReturn();
        return mapper.readTree(result.getResponse().getContentAsString()).get("id").asString();
    }

    /**
     * Invokes the controller accept entry point after a start gate, returning conflict as value.
     */
    private static Object acceptOrConflict(TherapyController target, ReferralRequest request,
                                           CountDownLatch ready, CountDownLatch start) throws Exception {
        TenantContext.set(new TenantContext(ORG_A, SUBJECT, TenantContext.PURPOSE, "therapy-controller-edge"));
        try {
            ready.countDown();
            start.await(5, TimeUnit.SECONDS);
            return target.accept(request).getBody();
        } catch (ApiException failure) {
            return failure;
        } finally {
            TenantContext.clear();
        }
    }

    /**
     * Deterministic store wrapper that forces two concurrent accepts of the same referral
     * to meet at the atomic insert so exactly one wins.
     */
    private static final class CoordinatingReferralStore implements TherapyStore {
        private final InMemoryTherapyStore delegate = new InMemoryTherapyStore();
        private final String coordinatedReferralId;
        private final CountDownLatch bothArrived = new CountDownLatch(2);
        private final AtomicInteger savedEpisodes = new AtomicInteger();

        private CoordinatingReferralStore(String coordinatedReferralId) {
            this.coordinatedReferralId = coordinatedReferralId;
        }

        @Override
        public boolean hasReferral(String organizationId, String referralId) {
            return delegate.hasReferral(organizationId, referralId);
        }

        @Override
        public boolean trySaveNewEpisode(TherapyContract.TherapyAggregate aggregate) {
            if (coordinatedReferralId.equals(aggregate.episode().referralId())) {
                bothArrived.countDown();
                try {
                    assertTrue(bothArrived.await(5, TimeUnit.SECONDS));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(interrupted);
                }
            }
            boolean saved = delegate.trySaveNewEpisode(aggregate);
            if (saved) {
                savedEpisodes.incrementAndGet();
            }
            return saved;
        }

        @Override
        public void save(TherapyContract.TherapyAggregate aggregate) {
            delegate.save(aggregate);
        }

        @Override
        public java.util.Optional<TherapyContract.TherapyAggregate> find(String organizationId, String episodeId) {
            return delegate.find(organizationId, episodeId);
        }

        @Override
        public java.util.Optional<TherapyContract.OutcomeScale> scale(String organizationId, String key, int version) {
            return delegate.scale(organizationId, key, version);
        }

        @Override
        public java.util.List<TherapyContract.OutcomeScale> scales(String organizationId, String key) {
            return delegate.scales(organizationId, key);
        }

        @Override
        public int allocateScaleVersion(String organizationId, String key) {
            return delegate.allocateScaleVersion(organizationId, key);
        }

        @Override
        public void saveScale(TherapyContract.OutcomeScale scale) {
            delegate.saveScale(scale);
        }

        @Override
        public java.util.List<TherapyContract.TherapyAuditEvent> audit(String organizationId) {
            return delegate.audit(organizationId);
        }

        @Override
        public void appendAudit(TherapyContract.TherapyAuditEvent event) {
            delegate.appendAudit(event);
        }

        int savedEpisodeCount() {
            return savedEpisodes.get();
        }
    }
}
