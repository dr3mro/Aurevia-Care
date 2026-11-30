package com.aurevia.radiology;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.api.contract.IdempotencyKey;
import com.aurevia.api.contract.IdempotencyLedger.Decision;
import com.aurevia.api.contract.IdempotencyLedger.Scope;
import com.aurevia.api.contract.IdempotencyResponseStore;
import com.aurevia.api.contract.RequestDigest;
import com.aurevia.api.contract.ResponseResolution;
import com.aurevia.api.contract.StoredResponse;
import com.aurevia.radiology.RadCommands.AccessionCommand;
import com.aurevia.radiology.RadCommands.IntakeCommand;
import com.aurevia.radiology.RadCommands.ScheduleCommand;
import com.aurevia.radiology.RadTypes.Modality;
import com.aurevia.radiology.RadTypes.OrderState;
import com.aurevia.radiology.RadTypes.RadEventType;
import com.aurevia.radiology.RadTypes.StudyLinkReviewStatus;
import com.aurevia.radiology.RadTypes.Urgency;
import com.aurevia.staff.StaffRepository;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.IdempotencyBodyCaptureFilter;
import com.aurevia.web.IdempotencyFilter;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Negative paths and tenant isolation at the radiology imaging HTTP entry point (RAD-01, ARC-02).
 *
 * <p>Every case drives the real {@link com.aurevia.radiology.ImagingController} and the real
 * {@link com.aurevia.radiology.ImagingService} through the Spring MVC pipeline with the tenant
 * interceptor and uniform error advice. Assertions are on the HTTP status and the machine-readable
 * error code (and, for the peer-tenant read, on the absence of record fields in the raw body), so a
 * behavior that exists only in a domain kernel cannot pass. The role source is the active tenant's
 * mocked membership; no identity is taken from a command body.</p>
 *
 * <p>The imaging kernel has no audit appender and no persistence, so no audit row is claimed here
 * and forced row-level security stays database-suite evidence. The standalone pipeline used for
 * most cases carries no keyed-replay interceptor. A second pipeline wires the real idempotency
 * interceptor and body-capture filter to prove keyed replay separately; the ordinary repeated
 * command asserts issuer-style business uniqueness instead, never a replayed response.</p>
 *
 * <p>This class is test-only: no production code, contract, migration, dependency or existing test
 * is changed. All identifiers, subjects, organizations and narratives are synthetic.</p>
 */
class RadiologyNegativePathsTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String CLERK = "clerk-negative";
    private static final String FINANCE = "finance-negative";
    private static final String RAD_TECH = "radtech-negative";
    private static final String REVIEWER = "reviewer-negative";
    private static final String ORDER = "order-negative-1";
    private static final String DUPLICATE_ORDER = "order-negative-duplicate";
    private static final String KEYED_ORDER = "order-negative-keyed";
    private static final String PATIENT = "patient-negative-1";
    private static final String OTHER_PATIENT = "patient-negative-other";
    private static final String ACC = "ACC-NEGATIVE-1";
    private static final String ISSUER = "ISSUER-NEGATIVE";
    private static final String UID = "1.2.840.113619.2.55.3.negative";
    private static final String WORKSTATION = "pacs-workstation-negative";
    private static final String QUESTION = "rule out pulmonary embolism";
    private static final String CORRELATION = "corr-radiology-negative";
    private static final String KEY = "rad-retry-key";
    private static final String AT = "2026-11-20T10:00:00Z";

    private ImagingService service;
    private MockMvc mvc;
    private MockMvc keyedMvc;

    /** Build the in-memory imaging kernel and two standalone HTTP pipelines with synthetic roles. */
    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse(AT), ZoneOffset.UTC);
        service = new ImagingService(
                new RadPolicyCatalog(List.of(Modality.values()), List.of()), clock);
        StaffRepository staff = mock(StaffRepository.class);
        // Reception may receive an order but may not associate a study or resolve a review.
        when(staff.activeRoles(CLERK)).thenReturn(List.of(RadRules.RECEPTION));
        when(staff.activeRoles(FINANCE)).thenReturn(List.of("finance"));
        when(staff.activeRoles(RAD_TECH)).thenReturn(List.of(RadRules.RADIOLOGY_STAFF));
        when(staff.activeRoles(REVIEWER)).thenReturn(List.of(RadRules.RADIOLOGY_STAFF));
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        // The controller resolves roles inside this template; an unexecuted callback would be a 500.
        when(transactions.execute(any())).thenAnswer(invocation ->
                ((TransactionCallback<?>) invocation.getArgument(0)).doInTransaction(null));
        ImagingController controller = new ImagingController(service, staff, transactions);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
        FakeStore store = new FakeStore();
        keyedMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment),
                        new IdempotencyFilter(store, (context, command) -> true))
                .addFilters(new IdempotencyBodyCaptureFilter(store))
                .build();
    }

    /** Release the thread-bound context so one request cannot leak identity into the next. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Drive an order to accession directly; the controller exposes no schedule or accession route. */
    private void accessionedOrder() {
        Set<String> roles = Set.of(RadRules.RADIOLOGY_STAFF);
        ImagingOrder order = service.intake(new IntakeCommand(ORG, RAD_TECH, roles, ORDER, PATIENT,
                "enc-negative", "CT-CHEST", Urgency.ROUTINE, QUESTION, "referring-clinic",
                "radiology", "clinician-negative", "rad-work-queue", "referrer-negative",
                Modality.CT));
        order = service.schedule(new ScheduleCommand(ORG, RAD_TECH, roles, ORDER, order.version(),
                Instant.parse(AT).plus(Duration.ofDays(1)), Modality.CT));
        service.accession(new AccessionCommand(ORG, RAD_TECH, roles, ORDER, order.version(),
                ACC, ISSUER));
    }

    /** Post a raw intake body as one synthetic subject in one active organization. */
    private ResultActions postIntake(String body, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/imaging/orders")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Post a raw study-link body for one tenant-local order. */
    private ResultActions linkStudy(String body, String subject, String organization) throws Exception {
        return mvc.perform(post("/api/v1/imaging/orders/" + ORDER + "/studies")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Read one order as a synthetic subject in one active organization. */
    private ResultActions readOrder(String subject, String organization) throws Exception {
        return mvc.perform(get("/api/v1/imaging/orders/{orderId}", ORDER)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Post one keyed intake through the pipeline that freezes and replays successful responses. */
    private ResultActions postKeyedIntake(String body, String subject, String organization) throws Exception {
        return keyedMvc.perform(post("/api/v1/imaging/orders")
                .contentType(MediaType.APPLICATION_JSON).content(body)
                .header("Idempotency-Key", KEY)
                .header("X-Synthetic-Subject", subject)
                .header("X-Active-Organization", organization)
                .header("X-Correlation-Id", CORRELATION));
    }

    /** Render an intake JSON body with independently corrupt clinical question or urgency. */
    private static String intakeJson(String orderId, String patient, String question, String urgency) {
        return "{\"orderId\":" + quoted(orderId)
                + ",\"patientId\":" + quoted(patient)
                + ",\"encounterId\":\"enc-negative\""
                + ",\"orderCode\":\"CT-CHEST\""
                + ",\"urgency\":" + enumLiteral(urgency)
                + ",\"clinicalQuestion\":" + quoted(question)
                + ",\"sourceActor\":\"referring-clinic\""
                + ",\"destination\":\"radiology\""
                + ",\"responsibleClinician\":\"clinician-negative\""
                + ",\"workQueue\":\"rad-work-queue\""
                + ",\"referrer\":\"referrer-negative\""
                + ",\"modality\":\"CT\"}";
    }

    /** Render a study-link JSON body with independently corrupt labels or version. */
    private static String linkJson(int expectedVersion, String uid, String patient, String accession,
                                   String workstation) {
        return "{\"expectedVersion\":" + expectedVersion
                + ",\"studyInstanceUid\":" + quoted(uid)
                + ",\"patientId\":" + quoted(patient)
                + ",\"accession\":" + quoted(accession)
                + ",\"workstationRef\":" + quoted(workstation) + "}";
    }

    /** Render a review-resolution JSON body with one independently corrupt field. */
    private static String reviewJson(String orderId, String uid, String resolution) {
        return "{\"orderId\":" + quoted(orderId)
                + ",\"studyInstanceUid\":" + quoted(uid)
                + ",\"resolution\":" + quoted(resolution) + "}";
    }

    /** Render a nullable string as JSON so a missing value stays distinguishable from a blank one. */
    private static String quoted(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    /** Render an enum literal, allowing an explicit JSON null or an unknown value. */
    private static String enumLiteral(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    /** A blank clinical question and a missing urgency are refused before any order is appended. */
    @Test
    void blankClinicalQuestionAndMissingUrgencyAreRejectedAtIntake() throws Exception {
        postIntake(intakeJson(ORDER, PATIENT, " ", "ROUTINE"), CLERK, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("NO_CLINICAL_QUESTION"));
        postIntake(intakeJson(ORDER, PATIENT, QUESTION, null), CLERK, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_URGENCY"));

        assertTrue(service.events(ORG).isEmpty());
    }

    /** A blank study identifier is refused before a role, tenant or version decision is made. */
    @Test
    void blankStudyUidIsRejectedAtLink() throws Exception {
        accessionedOrder();
        linkStudy(linkJson(3, " ", PATIENT, ACC, WORKSTATION), RAD_TECH, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STUDY"));

        ImagingOrder current = service.read(ORG, ORDER);
        assertEquals(3, current.version());
        assertNull(current.studyInstanceUid());
    }

    /** A blank review resolution is refused before the review is looked up. */
    @Test
    void blankResolutionIsRejectedAtReview() throws Exception {
        accessionedOrder();
        linkStudy(linkJson(3, UID, OTHER_PATIENT, ACC, WORKSTATION), RAD_TECH, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("LABEL_MISMATCH"));
        mvc.perform(post("/api/v1/imaging/orders/study-link-reviews/resolve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reviewJson(ORDER, UID, " "))
                        .header("X-Synthetic-Subject", REVIEWER)
                        .header("X-Active-Organization", ORG)
                        .header("X-Correlation-Id", CORRELATION))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("RESOLUTION_REQUIRED"));

        assertEquals(StudyLinkReviewStatus.OPEN, service.studyLinkReviews(ORG).get(0).status());
    }

    /** Unreadable input and an unknown enum both become one uniform, non-echoing client error. */
    @Test
    void malformedBodyAndUnknownUrgencyAreRejected() throws Exception {
        postIntake("{not json", CLERK, ORG)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));
        postIntake(intakeJson(ORDER, PATIENT, QUESTION, "NOPE"), CLERK, ORG)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"));

        assertTrue(service.events(ORG).isEmpty());
    }

    /** An unprivileged caller cannot receive an order or associate a study or resolve a review. */
    @Test
    void wrongRolesCannotIntakeLinkOrResolve() throws Exception {
        postIntake(intakeJson(ORDER, PATIENT, QUESTION, "ROUTINE"), FINANCE, ORG)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        accessionedOrder();
        linkStudy(linkJson(3, UID, PATIENT, ACC, WORKSTATION), CLERK, ORG)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        linkStudy(linkJson(3, UID, OTHER_PATIENT, ACC, WORKSTATION), RAD_TECH, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("LABEL_MISMATCH"));
        mvc.perform(post("/api/v1/imaging/orders/study-link-reviews/resolve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reviewJson(ORDER, UID, "reviewed"))
                        .header("X-Synthetic-Subject", CLERK)
                        .header("X-Active-Organization", ORG)
                        .header("X-Correlation-Id", CORRELATION))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        ImagingOrder current = service.read(ORG, ORDER);
        assertEquals(OrderState.ACCESSIONED, current.state());
        assertNull(current.studyInstanceUid());
    }

    /**
     * A peer tenant gets a concealed not-found, never the owner's identifiers.
     *
     * <p>Both callers hold radiology staff in their own organization, so the decision is made by
     * the tenant fold rather than by role. The owner control proves the record exists before the
     * peer request, so the 404 cannot be vacuous. The correlation header is a neutral token because
     * the error body echoes it.</p>
     */
    @Test
    void peerTenantReadIsConcealedAsNotFound() throws Exception {
        accessionedOrder();
        String ownerBody = readOrder(RAD_TECH, ORG)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.orderId").value(ORDER))
                .andExpect(jsonPath("$.patientId").value(PATIENT))
                .andReturn().getResponse().getContentAsString();
        assertTrue(ownerBody.contains(ORDER));

        String peerBody = readOrder(RAD_TECH, OTHER_ORG)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("imaging order not found"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(peerBody.contains(ORDER));
        assertFalse(peerBody.contains(PATIENT));
        assertFalse(peerBody.contains(ORG));
    }

    /** A version behind the current revision is refused before any study can be linked. */
    @Test
    void staleVersionCannotLinkAStudy() throws Exception {
        accessionedOrder();
        linkStudy(linkJson(2, UID, PATIENT, ACC, WORKSTATION), RAD_TECH, ORG)
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.code").value("STALE_VERSION"));

        ImagingOrder current = service.read(ORG, ORDER);
        assertEquals(3, current.version());
        assertNull(current.studyInstanceUid());
    }

    /**
     * Repeating an authorized intake conflicts on the durable business key.
     *
     * <p>This pipeline has no idempotency interceptor, so the second command reaches the domain
     * kernel and is refused by its tenant-local order uniqueness. The assertions on history and
     * emitted facts prove that no second revision or event was produced; no replayed response is
     * claimed.</p>
     */
    @Test
    void repeatedIntakeConflictsWithoutASecondRevision() throws Exception {
        String body = intakeJson(DUPLICATE_ORDER, PATIENT, QUESTION, "ROUTINE");
        postIntake(body, CLERK, ORG)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.orderId").value(DUPLICATE_ORDER));
        postIntake(body, CLERK, ORG)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_ORDER"));

        assertEquals(1, service.history(ORG, DUPLICATE_ORDER).size());
        assertEquals(1, service.events(ORG).stream()
                .filter(event -> event.type() == RadEventType.ORDER_INTAKED).count());
    }

    /** Two identical failed label checks keep one review because the key is order plus study. */
    @Test
    void repeatedMismatchedLinkKeepsOneReview() throws Exception {
        accessionedOrder();
        String mismatch = linkJson(3, UID, OTHER_PATIENT, ACC, WORKSTATION);
        linkStudy(mismatch, RAD_TECH, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("LABEL_MISMATCH"));
        linkStudy(mismatch, RAD_TECH, ORG)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("LABEL_MISMATCH"));

        assertEquals(1, service.studyLinkReviews(ORG).size());
        assertEquals(1, service.events(ORG).stream()
                .filter(event -> event.type() == RadEventType.STUDY_LINK_REVIEW_OPENED).count());
        assertEquals(3, service.read(ORG, ORDER).version());
    }

    /**
     * A repeated keyed intake replays the frozen outcome without running the domain command again.
     *
     * <p>Here the real idempotency interceptor and body-capture filter are installed. The identical
     * body under one tenant, caller, command and key is answered from the first response, so the
     * order history and emitted facts stay at one.</p>
     */
    @Test
    void sameKeyedIntakeReplaysTheFirstOutcomeWithoutASecondOrder() throws Exception {
        String body = intakeJson(KEYED_ORDER, PATIENT, QUESTION, "ROUTINE");
        String first = postKeyedIntake(body, CLERK, ORG)
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String replay = postKeyedIntake(body, CLERK, ORG)
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        assertEquals(first, replay);
        assertEquals(1, service.history(ORG, KEYED_ORDER).size());
        assertEquals(1, service.events(ORG).stream()
                .filter(event -> event.type() == RadEventType.ORDER_INTAKED).count());
    }

    /** Test-only cache that freezes the first successful response for one scope and key. */
    static final class FakeStore implements IdempotencyResponseStore {

        private final Map<String, Entry> rows = new ConcurrentHashMap<>();

        @Override
        public ResponseResolution evaluate(Scope scope, IdempotencyKey key, RequestDigest digest) {
            Entry stored = rows.get(slot(scope, key));
            if (stored == null) {
                return new ResponseResolution(Decision.PROCEED, null);
            }
            if (!stored.digest().equals(digest.hex())) {
                return new ResponseResolution(Decision.CONFLICT, null);
            }
            return new ResponseResolution(Decision.REPLAY, stored.response());
        }

        @Override
        public void store(Scope scope, IdempotencyKey key, RequestDigest digest,
                          StoredResponse response) {
            rows.putIfAbsent(slot(scope, key), new Entry(digest.hex(), response));
        }

        /** Build the tenant, caller, command and key slot that owns one frozen response. */
        private static String slot(Scope scope, IdempotencyKey key) {
            return scope.organizationId() + "|" + scope.subject() + "|" + scope.command()
                    + "|" + key.value();
        }

        /** Digest and first response frozen under one key. */
        private record Entry(String digest, StoredResponse response) {
        }
    }
}
