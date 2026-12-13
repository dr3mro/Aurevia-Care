package com.aurevia.therapy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.therapy.TherapyContract.AckRequest;
import com.aurevia.therapy.TherapyContract.Actor;
import com.aurevia.therapy.TherapyContract.ClinicalNote;
import com.aurevia.therapy.TherapyContract.Episode;
import com.aurevia.therapy.TherapyContract.EvaluationRequest;
import com.aurevia.therapy.TherapyContract.Goal;
import com.aurevia.therapy.TherapyContract.InterventionRequest;
import com.aurevia.therapy.TherapyContract.Measurement;
import com.aurevia.therapy.TherapyContract.NoteKind;
import com.aurevia.therapy.TherapyContract.NoteRequest;
import com.aurevia.therapy.TherapyContract.OutcomeRequest;
import com.aurevia.therapy.TherapyContract.ReferralRequest;
import com.aurevia.therapy.TherapyContract.ScaleRequest;
import com.aurevia.therapy.TherapyContract.SummaryRequest;

/**
 * Edge-case coverage for {@link TherapyService} on PT-01 and ARC-02 behaviors.
 *
 * <p>These tests exercise only behavior the service has today. They use synthetic
 * in-memory fixtures, a fixed clock, and deterministic assertions. The class
 * covers missing cases around input boundaries, Unicode text, role authorization,
 * cross-tenant invisibility, stale optimistic versions, duplicate referral
 * idempotency, and opaque date/time strings accepted by the current text
 * validation.</p>
 */
class TherapyServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "pt-edge";
    private static final String PATIENT = "33333333-3333-3333-3333-333333333333";
    private static final String REFERRER_ORG = "ref-org";
    private static final String REFERRER_SUBJECT = "ref-subject";
    private static final String RECEIVED_AT = "2026-11-20T09:00:00Z";
    private static final String QUESTION = "edge-case question";

    private static final Actor CLINICIAN_A = new Actor(ORG_A, SUBJECT, Set.of(TherapyService.PT_CLINICIAN));
    private static final Actor CLINICIAN_B = new Actor(ORG_B, SUBJECT, Set.of(TherapyService.PT_CLINICIAN));
    private static final Actor COORDINATOR_A = new Actor(ORG_A, SUBJECT, Set.of(TherapyService.PT_COORDINATOR));
    private static final Actor TENANT_ADMIN_A = new Actor(ORG_A, SUBJECT, Set.of(TherapyService.TENANT_ADMIN));
    private static final Actor GOVERNANCE_A = new Actor(ORG_A, SUBJECT, Set.of(TherapyService.CLINICAL_GOVERNANCE));
    private static final Actor AUDITOR_A = new Actor(ORG_A, SUBJECT, Set.of(TherapyService.PRIVACY_AUDITOR));

    private TherapyService service;

    @BeforeEach
    void setUp() {
        service = new TherapyService(new InMemoryTherapyStore(),
                Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC));
    }

    /**
     * Verifies maximum-length text inputs accepted by {@code text(...)} boundaries.
     */
    @Test
    void acceptReferral_acceptsMaximumLengthTextInputs() {
        ReferralRequest request = new ReferralRequest(
                "r".repeat(128),
                PATIENT,
                "o".repeat(128),
                "s".repeat(128),
                "t".repeat(64),
                "q".repeat(500));

        Episode episode = service.acceptReferral(CLINICIAN_A, request);

        assertEquals("r".repeat(128), episode.referralId());
        assertEquals("o".repeat(128), episode.referrerOrg());
        assertEquals("s".repeat(128), episode.referrerSubject());
        assertEquals("t".repeat(64), episode.receivedAt());
        assertEquals("q".repeat(500), episode.clinicalQuestion());
    }

    /**
     * Verifies null and empty text inputs are rejected with structured 422 errors.
     */
    @Test
    void acceptReferral_rejectsNullAndEmptyRequiredTextFields() {
        ApiException nullOrg = assertThrows(ApiException.class,
                () -> service.acceptReferral(CLINICIAN_A, new ReferralRequest(
                        "ref-null-org", PATIENT, null, REFERRER_SUBJECT, RECEIVED_AT, QUESTION)));
        assertEquals(422, nullOrg.status());
        assertEquals("INVALID_REFERRERORG", nullOrg.code());

        ApiException emptyQuestion = assertThrows(ApiException.class,
                () -> service.acceptReferral(CLINICIAN_A, new ReferralRequest(
                        "ref-empty-question", PATIENT, REFERRER_ORG, REFERRER_SUBJECT, RECEIVED_AT, " ")));
        assertEquals(422, emptyQuestion.status());
        assertEquals("INVALID_CLINICALQUESTION", emptyQuestion.code());
    }

    /**
     * Verifies Unicode text, RTL marks and emoji are accepted as opaque text.
     */
    @Test
    void acceptReferral_acceptsUnicodeRtlAndEmojiText() {
        String unicodeQuestion = "ألم الركبة \u200F rehab 😀";
        ReferralRequest request = new ReferralRequest(
                "ref-unicode-1", PATIENT, "مرجع\u200F-org", "مرسل-😀", RECEIVED_AT, unicodeQuestion);

        Episode episode = service.acceptReferral(CLINICIAN_A, request);

        assertEquals(unicodeQuestion, episode.clinicalQuestion());
        assertEquals("مرجع\u200F-org", episode.referrerOrg());
        assertEquals("مرسل-😀", episode.referrerSubject());
    }

    /**
     * Verifies date/time strings are treated as opaque text, including midnight,
     * DST offsets and different facility time zones.
     */
    @Test
    void acceptReferral_acceptsOpaqueDateStringsIncludingDstAndTimeZones() {
        ReferralRequest midnight = new ReferralRequest(
                "ref-midnight", PATIENT, REFERRER_ORG, REFERRER_SUBJECT,
                "2026-11-20T00:00:00Z", QUESTION);
        ReferralRequest dstSpring = new ReferralRequest(
                "ref-dst-spring", PATIENT, REFERRER_ORG, REFERRER_SUBJECT,
                "2026-03-29T02:30:00+02:00", QUESTION);
        ReferralRequest dstFall = new ReferralRequest(
                "ref-dst-fall", PATIENT, REFERRER_ORG, REFERRER_SUBJECT,
                "2026-11-01T01:30:00-04:00", QUESTION);
        ReferralRequest facilityTz = new ReferralRequest(
                "ref-facility-tz", PATIENT, REFERRER_ORG, REFERRER_SUBJECT,
                "2026-11-20T09:00:00+03:00", QUESTION);

        assertEquals("2026-11-20T00:00:00Z", service.acceptReferral(CLINICIAN_A, midnight).receivedAt());
        assertEquals("2026-03-29T02:30:00+02:00", service.acceptReferral(CLINICIAN_A, dstSpring).receivedAt());
        assertEquals("2026-11-01T01:30:00-04:00", service.acceptReferral(CLINICIAN_A, dstFall).receivedAt());
        assertEquals("2026-11-20T09:00:00+03:00", service.acceptReferral(CLINICIAN_A, facilityTz).receivedAt());
    }

    /**
     * Verifies a wrong-role caller is denied on protected clinical commands.
     */
    @Test
    void protectedClinicalCommands_rejectWrongRole() {
        Episode episode = acceptEpisode("ref-role-1");

        ApiException noteDenied = assertThrows(ApiException.class,
                () -> service.recordNote(COORDINATOR_A, episode.id(),
                        new NoteRequest(NoteKind.SESSION, "content", RECEIVED_AT, null), 1));
        assertForbidden(noteDenied);

        ApiException interventionDenied = assertThrows(ApiException.class,
                () -> service.recordIntervention(COORDINATOR_A, episode.id(),
                        new InterventionRequest("desc", RECEIVED_AT), 1));
        assertForbidden(interventionDenied);

        ApiException outcomeDenied = assertThrows(ApiException.class,
                () -> service.recordOutcome(COORDINATOR_A, episode.id(),
                        new OutcomeRequest("SCALE", 1, "1", "unit", RECEIVED_AT), 1));
        assertForbidden(outcomeDenied);
    }

    /**
     * Verifies wrong roles on summary, acknowledgment, scale and audit commands.
     */
    @Test
    void administrativeAndSummaryCommands_rejectWrongRole() {
        Episode episode = acceptEpisode("ref-role-2");

        ApiException summaryDenied = assertThrows(ApiException.class,
                () -> service.sendSummary(TENANT_ADMIN_A, episode.id(),
                        new SummaryRequest("summary", REFERRER_ORG, REFERRER_SUBJECT), 1));
        assertForbidden(summaryDenied);

        ApiException ackDenied = assertThrows(ApiException.class,
                () -> service.acknowledgeReturn(TENANT_ADMIN_A, episode.id(),
                        new AckRequest(1, RECEIVED_AT, REFERRER_SUBJECT, "note"), 1));
        assertForbidden(ackDenied);

        ApiException defineDenied = assertThrows(ApiException.class,
                () -> service.defineOutcomeScale(CLINICIAN_A,
                        new ScaleRequest("K1", "desc", "unit", List.of("a"))));
        assertForbidden(defineDenied);

        ApiException approveDenied = assertThrows(ApiException.class,
                () -> service.approveOutcomeScale(TENANT_ADMIN_A, "K1", 1));
        assertForbidden(approveDenied);

        ApiException versionsDenied = assertThrows(ApiException.class,
                () -> service.versions(AUDITOR_A, "K1"));
        assertForbidden(versionsDenied);

        ApiException auditDenied = assertThrows(ApiException.class,
                () -> service.auditTrail(CLINICIAN_A));
        assertForbidden(auditDenied);
    }

    /**
     * Verifies a caller from another tenant cannot see or mutate an episode.
     */
    @Test
    void otherTenantEpisodeId_looksLikeNotFound() {
        Episode episode = acceptEpisode("ref-tenant-1");

        ApiException get = assertThrows(ApiException.class,
                () -> service.get(CLINICIAN_B, episode.id()));
        assertNotFound(get);

        ApiException eval = assertThrows(ApiException.class,
                () -> service.recordEvaluation(CLINICIAN_B, episode.id(), validEvaluation(), 1));
        assertNotFound(eval);

        ApiException note = assertThrows(ApiException.class,
                () -> service.recordNote(CLINICIAN_B, episode.id(),
                        new NoteRequest(NoteKind.SESSION, "content", RECEIVED_AT, null), 1));
        assertNotFound(note);

        ApiException intervention = assertThrows(ApiException.class,
                () -> service.recordIntervention(CLINICIAN_B, episode.id(),
                        new InterventionRequest("desc", RECEIVED_AT), 1));
        assertNotFound(intervention);
    }

    /**
     * Verifies cross-tenant invisibility on outcome, sign, summary and acknowledgment commands.
     */
    @Test
    void otherTenantEpisodeId_looksLikeNotFoundForAdvancedCommands() {
        Episode episode = acceptEpisode("ref-tenant-2");
        service.recordEvaluation(CLINICIAN_A, episode.id(), validEvaluation(), 1);
        service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.SESSION, "session", RECEIVED_AT, null), 2);
        int afterNote = 3;

        ApiException outcome = assertThrows(ApiException.class,
                () -> service.recordOutcome(CLINICIAN_B, episode.id(),
                        new OutcomeRequest("SCALE", 1, "1", "unit", RECEIVED_AT), afterNote));
        assertNotFound(outcome);

        ApiException sign = assertThrows(ApiException.class,
                () -> service.signNote(CLINICIAN_B, episode.id(), NoteKind.SESSION, 1, "attest", afterNote));
        assertNotFound(sign);

        ApiException summary = assertThrows(ApiException.class,
                () -> service.sendSummary(CLINICIAN_B, episode.id(),
                        new SummaryRequest("summary", REFERRER_ORG, REFERRER_SUBJECT), afterNote));
        assertNotFound(summary);

        ApiException ack = assertThrows(ApiException.class,
                () -> service.acknowledgeReturn(CLINICIAN_B, episode.id(),
                        new AckRequest(1, RECEIVED_AT, REFERRER_SUBJECT, "note"), afterNote));
        assertNotFound(ack);
    }

    /**
     * Verifies a scale defined in another tenant is invisible to approval in this tenant.
     */
    @Test
    void approveOutcomeScale_otherTenantScaleLooksLikeNotFound() {
        service.defineOutcomeScale(TENANT_ADMIN_A,
                new ScaleRequest("CROSS-TENANT", "scale", "score", List.of("1", "2")));

        Actor governanceB = new Actor(ORG_B, SUBJECT, Set.of(TherapyService.CLINICAL_GOVERNANCE));
        ApiException hidden = assertThrows(ApiException.class,
                () -> service.approveOutcomeScale(governanceB, "CROSS-TENANT", 1));

        assertNotFound(hidden);
    }

    /**
     * Verifies stale expected versions are rejected for mutable episode commands.
     */
    @Test
    void mutableCommands_rejectStaleExpectedVersion() {
        Episode episode = acceptEpisode("ref-stale-1");

        ApiException note = assertThrows(ApiException.class,
                () -> service.recordNote(CLINICIAN_A, episode.id(),
                        new NoteRequest(NoteKind.SESSION, "content", RECEIVED_AT, null), 0));
        assertStale(note);

        ApiException intervention = assertThrows(ApiException.class,
                () -> service.recordIntervention(CLINICIAN_A, episode.id(),
                        new InterventionRequest("desc", RECEIVED_AT), 99));
        assertStale(intervention);

        service.recordEvaluation(CLINICIAN_A, episode.id(), validEvaluation(), 1);
        ApiException sign = assertThrows(ApiException.class,
                () -> service.signNote(CLINICIAN_A, episode.id(), NoteKind.SESSION, 1, "attest", 1));
        assertStale(sign);
    }

    /**
     * Verifies stale versions on outcome, summary and acknowledgment commands.
     */
    @Test
    void advancedCommands_rejectStaleExpectedVersion() {
        Episode episode = acceptEpisode("ref-stale-2");
        service.recordEvaluation(CLINICIAN_A, episode.id(), validEvaluation(), 1);
        defineApprovedScale("ST-1");
        int version = 2;

        ApiException outcome = assertThrows(ApiException.class,
                () -> service.recordOutcome(CLINICIAN_A, episode.id(),
                        new OutcomeRequest("ST-1", 1, "1", "score", RECEIVED_AT), 1));
        assertStale(outcome);

        service.recordOutcome(CLINICIAN_A, episode.id(),
                new OutcomeRequest("ST-1", 1, "1", "score", RECEIVED_AT), version);
        version++;
        service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.SESSION, "session", RECEIVED_AT, null), version);
        version++;
        service.signNote(CLINICIAN_A, episode.id(), NoteKind.SESSION, 1, "attest", version);
        version++;
        service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.DISCHARGE, "discharge", RECEIVED_AT, null), version);
        version++;
        service.signNote(CLINICIAN_A, episode.id(), NoteKind.DISCHARGE, 1, "attest", version);
        version++;

        ApiException summary = assertThrows(ApiException.class,
                () -> service.sendSummary(CLINICIAN_A, episode.id(),
                        new SummaryRequest("summary", REFERRER_ORG, REFERRER_SUBJECT), 1));
        assertStale(summary);

        service.sendSummary(CLINICIAN_A, episode.id(),
                new SummaryRequest("summary", REFERRER_ORG, REFERRER_SUBJECT), version);
        version++;

        ApiException ack = assertThrows(ApiException.class,
                () -> service.acknowledgeReturn(CLINICIAN_A, episode.id(),
                        new AckRequest(1, RECEIVED_AT, REFERRER_SUBJECT, "note"), 1));
        assertStale(ack);
    }

    /**
     * Verifies the same referral idempotency key is rejected on a sequential retry.
     */
    @Test
    void acceptReferral_duplicateReferralIdSequentialIsConflict() {
        ReferralRequest request = new ReferralRequest(
                "ref-dup-seq", PATIENT, REFERRER_ORG, REFERRER_SUBJECT, RECEIVED_AT, QUESTION);
        service.acceptReferral(CLINICIAN_A, request);

        ApiException duplicate = assertThrows(ApiException.class,
                () -> service.acceptReferral(CLINICIAN_A, request));

        assertEquals(409, duplicate.status());
        assertEquals("CONFLICT", duplicate.code());
    }

    /**
     * Covers the requested concurrent same-idempotency-key case deterministically.
     *
     * <p>{@link TherapyService#acceptReferral} now decides the winner with one
     * atomic store operation ({@code trySaveNewEpisode}). A coordinating store
     * forces both calls to arrive together, and exactly one accept succeeds:
     * the loser is refused with the established 409 CONFLICT contract and only
     * one episode is persisted (#1913).</p>
     */
    @Test
    void acceptReferral_sameIdempotencyKeyAtSameTime_onlyOneAcceptSucceeds() throws Exception {
        CoordinatingReferralStore store = new CoordinatingReferralStore();
        TherapyService concurrentService = new TherapyService(store,
                Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC));
        ReferralRequest request = new ReferralRequest(
                "ref-concurrent", PATIENT, REFERRER_ORG, REFERRER_SUBJECT, RECEIVED_AT, QUESTION);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            Future<Object> first = executor.submit(() -> acceptOrFailure(concurrentService, request,
                    ready, start));
            Future<Object> second = executor.submit(() -> acceptOrFailure(concurrentService, request,
                    ready, start));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            Object firstResult = first.get(5, TimeUnit.SECONDS);
            Object secondResult = second.get(5, TimeUnit.SECONDS);
            Episode winner = firstResult instanceof Episode episode ? episode : null;
            ApiException loser = firstResult instanceof ApiException failure ? failure : null;
            if (secondResult instanceof Episode episode) {
                winner = episode;
            }
            if (secondResult instanceof ApiException failure) {
                loser = failure;
            }
            assertNotNull(winner, "one concurrent accept must succeed");
            assertNotNull(loser, "the other concurrent accept must conflict");
            assertEquals(409, loser.status());
            assertEquals("CONFLICT", loser.code());
            assertEquals(1, store.episodeCount());
        } finally {
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(5, TimeUnit.SECONDS));
        }
    }

    /** Accept a referral after the start gate, returning the refusal as a value. */
    private static Object acceptOrFailure(TherapyService service, ReferralRequest request,
                                          CountDownLatch ready, CountDownLatch start) throws Exception {
        ready.countDown();
        start.await(5, TimeUnit.SECONDS);
        try {
            return service.acceptReferral(CLINICIAN_A, request);
        } catch (ApiException failure) {
            return failure;
        }
    }

    /**
     * Verifies maximum-length note content and opaque date strings are accepted.
     */
    @Test
    void recordNote_acceptsMaximumLengthContentAndOpaqueDates() {
        Episode episode = acceptEpisode("ref-note-max");
        String maxContent = "n".repeat(5000);
        String midnightDst = "2026-03-29T00:30:00+02:00";

        ClinicalNote note = service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.SESSION, maxContent, midnightDst, null), 1);

        assertEquals(maxContent, note.content());
        assertEquals(midnightDst, note.effectiveAt());
    }

    /**
     * Verifies maximum-length boundaries on intervention, sign, summary and ack fields.
     */
    @Test
    void commandFields_acceptMaximumLengthsForValidatedText() {
        String maxReferrerOrg = "o".repeat(128);
        String maxReferrerSubject = "r".repeat(128);
        Episode episode = service.acceptReferral(CLINICIAN_A, new ReferralRequest(
                "ref-max-2", PATIENT, maxReferrerOrg, maxReferrerSubject, RECEIVED_AT, QUESTION));
        service.recordEvaluation(CLINICIAN_A, episode.id(), validEvaluation(), 1);

        String maxDescription = "d".repeat(500);
        String maxPerformedAt = "p".repeat(64);
        var intervention = service.recordIntervention(CLINICIAN_A, episode.id(),
                new InterventionRequest(maxDescription, maxPerformedAt), 2);
        assertEquals(maxDescription, intervention.description());
        assertEquals(maxPerformedAt, intervention.performedAt());

        String maxContent = "c".repeat(5000);
        String maxEffectiveAt = "e".repeat(64);
        ClinicalNote session = service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.SESSION, maxContent, maxEffectiveAt, null), 3);
        assertEquals(maxContent, session.content());
        assertEquals(maxEffectiveAt, session.effectiveAt());
        ClinicalNote signed = service.signNote(CLINICIAN_A, episode.id(), NoteKind.SESSION, 1,
                "a".repeat(1000), 4);
        assertEquals("a".repeat(1000), signed.attestation());

        service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.DISCHARGE, "discharge", RECEIVED_AT, null), 5);
        service.signNote(CLINICIAN_A, episode.id(), NoteKind.DISCHARGE, 1, "attest", 6);

        String maxSummary = "s".repeat(10000);
        var summary = service.sendSummary(CLINICIAN_A, episode.id(),
                new SummaryRequest(maxSummary, maxReferrerOrg, maxReferrerSubject), 7);
        assertEquals(maxSummary, summary.content());
        assertEquals(maxReferrerOrg, summary.referrerOrg());
        assertEquals(maxReferrerSubject, summary.referrerSubject());
        assertTrue(summary.approved());

        var ack = service.acknowledgeReturn(CLINICIAN_A, episode.id(),
                new AckRequest(1, "t".repeat(64), maxReferrerSubject, "n".repeat(1000)), 8);
        assertEquals("n".repeat(1000), ack.note());
        assertEquals("t".repeat(64), ack.receivedAt());
        assertEquals(maxReferrerSubject, ack.receivedBy());
    }

    /**
     * Verifies wrong-role and stale-version on note signing with a real draft.
     */
    @Test
    void signNote_rejectsWrongRoleAndStaleVersion() {
        Episode episode = acceptEpisode("ref-sign-1");
        service.recordEvaluation(CLINICIAN_A, episode.id(), validEvaluation(), 1);
        service.recordNote(CLINICIAN_A, episode.id(),
                new NoteRequest(NoteKind.SESSION, "session", RECEIVED_AT, null), 2);

        ApiException wrongRole = assertThrows(ApiException.class,
                () -> service.signNote(COORDINATOR_A, episode.id(), NoteKind.SESSION, 1, "attest", 3));
        assertForbidden(wrongRole);

        ApiException stale = assertThrows(ApiException.class,
                () -> service.signNote(CLINICIAN_A, episode.id(), NoteKind.SESSION, 1, "attest", 2));
        assertStale(stale);
    }

    private Episode acceptEpisode(String referralId) {
        return service.acceptReferral(CLINICIAN_A, new ReferralRequest(
                referralId, PATIENT, REFERRER_ORG, REFERRER_SUBJECT, RECEIVED_AT, QUESTION));
    }

    private static EvaluationRequest validEvaluation() {
        return new EvaluationRequest(
                List.of("limited ROM"),
                List.of(new Measurement("FLEX", "90", "deg", RECEIVED_AT)),
                List.of(new Goal("restore ROM", "120 deg", null)),
                3, 6);
    }

    private void defineApprovedScale(String key) {
        service.defineOutcomeScale(TENANT_ADMIN_A,
                new ScaleRequest(key, "scale", "score", List.of("1", "2")));
        service.approveOutcomeScale(GOVERNANCE_A, key, 1);
    }

    private static void assertForbidden(ApiException exception) {
        assertEquals(403, exception.status());
        assertEquals("FORBIDDEN", exception.code());
    }

    private static void assertNotFound(ApiException exception) {
        assertEquals(404, exception.status());
        assertEquals("NOT_FOUND", exception.code());
    }

    private static void assertStale(ApiException exception) {
        assertEquals(412, exception.status());
        assertEquals("STALE_VERSION", exception.code());
    }

    /**
     * Test-local store that deterministically forces two concurrent accepts to
     * arrive at the atomic insert together. The delegate's atomic claim still
     * decides the single winner.
     */
    private static final class CoordinatingReferralStore implements TherapyStore {
        private final InMemoryTherapyStore delegate = new InMemoryTherapyStore();
        private final CountDownLatch bothArrived = new CountDownLatch(2);
        private final AtomicInteger savedEpisodes = new AtomicInteger();

        @Override
        public boolean hasReferral(String organizationId, String referralId) {
            return delegate.hasReferral(organizationId, referralId);
        }

        @Override
        public boolean trySaveNewEpisode(TherapyContract.TherapyAggregate aggregate) {
            if ("ref-concurrent".equals(aggregate.episode().referralId())) {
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

        int episodeCount() {
            return savedEpisodes.get();
        }
    }
}
