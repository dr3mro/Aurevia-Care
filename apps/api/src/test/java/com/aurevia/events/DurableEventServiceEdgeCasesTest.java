package com.aurevia.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

import com.aurevia.api.ApiException;
import com.aurevia.events.DurableEventContract.DeliveryAuditEvent;
import com.aurevia.events.DurableEventContract.DeliveryState;
import com.aurevia.events.DurableEventContract.ExternalEvent;
import com.aurevia.events.DurableEventContract.LinkRequest;
import com.aurevia.events.DurableEventContract.Outcome;
import com.aurevia.events.DurableEventContract.OutboxEvent;
import com.aurevia.events.DurableEventContract.PublishRequest;
import com.aurevia.events.DurableEventContract.ReplayRequest;
import com.aurevia.events.DurableEventContract.ReviewRequest;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link DurableEventService} (ARC-05 / OPS-05 / ARC-02).
 *
 * <p>These cases pin input boundaries, role denials, tenant concealment, stale
 * preconditions and deterministic idempotent concurrency that were not named in
 * the neighbouring service/negative-path suites. Every case uses synthetic
 * identifiers and a fixed clock and asserts only behaviour the production code
 * has today. No production code, contract or migration is changed by this test.</p>
 */
class DurableEventServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String AGGREGATE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ORDER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String PATIENT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String TARGET = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    private static final String DIGEST = "a".repeat(64);
    private static final String KEY = "edge-order-1";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryDeliveryStore store;
    private DurableEventService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryDeliveryStore();
        store.addMember(ORG, "worker", "worker", true);
        store.addMember(ORG, "operator", "operator", true);
        store.addMember(ORG, "admin", "integration_admin", true);
        store.addMember(ORG, "clinician", "clinician", true);
        store.addMember(ORG, "auditor", "privacy_auditor", true);
        // Peer tenant caller is active so cross-tenant concealment is exercised
        // past authorization, at the tenant-scoped lookup.
        store.addMember(OTHER_ORG, "worker", "worker", true);
        store.addMember(OTHER_ORG, "admin", "integration_admin", true);
        store.addMember(OTHER_ORG, "clinician", "clinician", true);
        store.addOrder(ORG, ORDER, PATIENT);
        store.addPatient(ORG, PATIENT);
        service = new DurableEventService(store, new DeliveryActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        as("worker", ORG);
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    private void as(String subject, String organizationId) {
        TenantContext.set(new TenantContext(organizationId, subject, "DELIVERY", "corr-edge"));
    }

    private PublishRequest publishRequest(String aggregateId, int version, String sender, String eventType,
                                          String namespace, String digest, String key) {
        return new PublishRequest(aggregateId, version, sender, eventType, namespace, digest, key);
    }

    private OutboxEvent publish() {
        return service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, KEY));
    }

    private DeliveryAuditEvent lastAudit(String organizationId) {
        List<DeliveryAuditEvent> events = store.auditEvents(organizationId);
        return events.get(events.size() - 1);
    }

    private void assertInvalid(Executable command, String code) {
        ApiException failure = assertThrows(ApiException.class, command);
        assertEquals(422, failure.status());
        assertEquals(code, failure.code());
    }

    /**
     * Null and blank required fields are rejected at the validation boundary with
     * stable 422 codes before any durable fact is written.
     */
    @Test
    void nullAndBlankInputsAreRejectedWithStable422Codes() {
        assertInvalid(() -> service.publish(publishRequest(null, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "k-null-agg")), "INVALID_AGGREGATEID");
        assertInvalid(() -> service.publish(publishRequest("", 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "k-empty-agg")), "INVALID_AGGREGATEID");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, null, "observation.result",
                "partner-lab", DIGEST, "k-null-sender")), "INVALID_SENDER");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "", "observation.result",
                "partner-lab", DIGEST, "k-empty-sender")), "INVALID_SENDER");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", null,
                "partner-lab", DIGEST, "k-null-type")), "INVALID_EVENTTYPE");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                null, DIGEST, "k-null-ns")), "INVALID_NAMESPACE");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", null, "k-null-digest")), "INVALID_DIGEST");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", "", "k-empty-digest")), "INVALID_DIGEST");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, null)), "INVALID_IDEMPOTENCYKEY");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "")), "INVALID_IDEMPOTENCYKEY");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, -1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "k-neg-ver")), "INVALID_AGGREGATEVERSION");

        OutboxEvent event = publish();
        assertInvalid(() -> service.markFailed(event.eventId(), "1", null), "INVALID_REASON");
        assertInvalid(() -> service.markFailed(event.eventId(), "1", ""), "INVALID_REASON");
        assertInvalid(() -> service.markFailed(event.eventId(), "1", "   "), "INVALID_REASON");
        assertInvalid(() -> service.deadLetter(event.eventId(), null), "INVALID_REASON");
        as("admin", ORG);
        assertInvalid(() -> service.reviewDeadLetter(new ReviewRequest(event.eventId(), "resolved", null)),
                "INVALID_REASON");
        assertInvalid(() -> service.reviewDeadLetter(new ReviewRequest(event.eventId(), "resolved", "")),
                "INVALID_REASON");
        assertInvalid(() -> service.reviewDeadLetter(new ReviewRequest(event.eventId(), "resolved", " ")),
                "INVALID_REASON");
        assertInvalid(() -> service.replay(new ReplayRequest(event.eventId(), null)), "INVALID_REASON");
        assertInvalid(() -> service.replay(new ReplayRequest(event.eventId(), "")), "INVALID_REASON");

        // Only the valid publish wrote an audit fact.
        assertEquals(1, store.auditEvents(ORG).size());
        assertEquals(Outcome.SUCCESS, lastAudit(ORG).outcome());
    }

    /**
     * Max-length reason (256) is accepted and stored; 257 is rejected. Token
     * length 128 is accepted; 129 is rejected. Replay reason also enforces the
     * same 256-character bound.
     */
    @Test
    void maxLengthBoundariesAreEnforcedForReasonsAndTokens() {
        OutboxEvent event = publish();
        String reason256 = "r".repeat(256);
        String reason257 = "r".repeat(257);

        OutboxEvent failed = service.markFailed(event.eventId(), "1", reason256);
        assertEquals(reason256, failed.detail());
        assertEquals(DeliveryState.FAILED, failed.state());

        OutboxEvent event2 = service.publish(publishRequest(AGGREGATE, 1, "lab-partner",
                "observation.result", "partner-lab", DIGEST, "edge-key-2"));
        assertInvalid(() -> service.markFailed(event2.eventId(), "1", reason257), "INVALID_REASON");

        OutboxEvent event3 = service.publish(publishRequest(AGGREGATE, 1, "lab-partner",
                "observation.result", "partner-lab", DIGEST, "edge-key-3"));
        service.markFailed(event3.eventId(), "1", "timeout");
        assertInvalid(() -> service.deadLetter(event3.eventId(), reason257), "INVALID_REASON");
        // 256 is accepted for dead-letter reason.
        com.aurevia.events.DurableEventContract.DeadLetterEntry entry = service.deadLetter(event3.eventId(), reason256);
        assertEquals(reason256, entry.reason());

        as("admin", ORG);
        OutboxEvent event4 = service.publish(publishRequest(AGGREGATE, 1, "lab-partner",
                "observation.result", "partner-lab", DIGEST, "edge-key-4"));
        service.markFailed(event4.eventId(), "1", "timeout");
        service.deadLetter(event4.eventId(), "dl");
        assertInvalid(() -> service.reviewDeadLetter(new ReviewRequest(event4.eventId(), "resolved", reason257)),
                "INVALID_REASON");
        com.aurevia.events.DurableEventContract.DeadLetterEntry reviewed = service.reviewDeadLetter(
                new ReviewRequest(event4.eventId(), "resolved", reason256));
        assertEquals(reason256, reviewed.reviewReason());

        assertInvalid(() -> service.replay(new ReplayRequest(event.eventId(), reason257)), "INVALID_REASON");
        com.aurevia.events.DurableEventContract.ReplayRecord replay = service.replay(
                new ReplayRequest(event.eventId(), reason256));
        assertEquals(reason256, replay.reason());

        // Token length boundary: 128 accepted, 129 rejected.
        String token128 = "t".repeat(128);
        String token129 = "t".repeat(129);
        OutboxEvent tokenOk = service.publish(publishRequest(AGGREGATE, 1, token128,
                "observation.result", "partner-lab", DIGEST, "edge-key-token-128"));
        assertEquals(token128, tokenOk.sender());
        as("worker", ORG);
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner",
                "observation.result", "partner-lab", DIGEST, token129)), "INVALID_IDEMPOTENCYKEY");
    }

    /**
     * Reason text accepts Unicode including Arabic, RTL mark and emoji because
     * {@link DeliveryInputs#text} only enforces trimmed non-empty length. Token
     * fields reject non-ASCII/emoji because they must be bounded non-sensitive
     * tokens.
     */
    @Test
    void unicodeReasonIsAcceptedButTokenFieldsRejectNonAscii() {
        OutboxEvent event = publish();
        String unicodeReason = "علاج \u200F🙂";
        OutboxEvent failed = service.markFailed(event.eventId(), "1", unicodeReason);
        assertEquals(unicodeReason, failed.detail());

        as("worker", ORG);
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab🙂", "observation.result",
                "partner-lab", DIGEST, "k-emoji-sender")), "INVALID_SENDER");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "ملاحظة",
                "partner-lab", DIGEST, "k-arabic-type")), "INVALID_EVENTTYPE");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner\u200Flab", DIGEST, "k-rtl-ns")), "INVALID_NAMESPACE");
        assertInvalid(() -> service.publish(publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "مفتاح")), "INVALID_IDEMPOTENCYKEY");
    }

    /**
     * Wrong-role callers are denied with 403 and a DENIED audit fact, without
     * leaking whether the target exists.
     */
    @Test
    void wrongRoleCallsAreDeniedAndAudited() {
        OutboxEvent event = publish();

        as("clinician", ORG);
        ApiException clinicianPublish = assertThrows(ApiException.class, () -> service.publish(
                publishRequest(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-clinician")));
        assertEquals(403, clinicianPublish.status());
        assertEquals("FORBIDDEN", clinicianPublish.code());
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        as("auditor", ORG);
        ApiException auditorPublish = assertThrows(ApiException.class, () -> service.publish(
                publishRequest(AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST, "k-auditor")));
        assertEquals(403, auditorPublish.status());
        assertEquals("FORBIDDEN", auditorPublish.code());
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        as("worker", ORG);
        ApiException workerReplay = assertThrows(ApiException.class,
                () -> service.replay(new ReplayRequest(event.eventId(), "replay")));
        assertEquals(403, workerReplay.status());
        assertEquals("FORBIDDEN", workerReplay.code());
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        ApiException workerDeadLetters = assertThrows(ApiException.class, service::deadLetters);
        assertEquals(403, workerDeadLetters.status());
        assertEquals("FORBIDDEN", workerDeadLetters.code());
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());

        // Dead-letter review by worker is also denied (covered elsewhere for the
        // specific review call); assert the audit outcome is DENIED.
        ApiException workerReview = assertThrows(ApiException.class,
                () -> service.reviewDeadLetter(new ReviewRequest(event.eventId(), "resolved", "no")));
        assertEquals(403, workerReview.status());
        assertEquals(Outcome.DENIED, lastAudit(ORG).outcome());
    }

    /**
     * Cross-tenant identifiers are concealed as 404 NOT_FOUND without record
     * detail. The caller is active and permitted in their own tenant so the
     * denial comes from the tenant-scoped lookup, not from authorization.
     */
    @Test
    void crossTenantIdentifiersAreConcealedAcrossCommands() {
        OutboxEvent event = publish();
        OutboxEvent sent = service.markSent(event.eventId(), "1");
        OutboxEvent failed = service.markFailed(sent.eventId(), "2", "timeout");

        as("worker", OTHER_ORG);
        assertConcealedNotFound(() -> service.markDelivered(event.eventId(), "2"), event.eventId());
        assertConcealedNotFound(() -> service.markFailed(event.eventId(), "1", "probe"), event.eventId());
        assertConcealedNotFound(() -> service.retry(event.eventId(), "3"), event.eventId());

        as("admin", OTHER_ORG);
        assertConcealedNotFound(() -> service.reviewDeadLetter(
                new ReviewRequest(event.eventId(), "resolved", "probe")), event.eventId());
        assertConcealedNotFound(() -> service.replay(new ReplayRequest(event.eventId(), "probe")), event.eventId());

        // Link uses receipt lookup by external event id in the caller's tenant.
        as("worker", ORG);
        service.consume(new ExternalEvent("ext-edge-1", "lab-partner", "observation.result", "partner-lab",
                AGGREGATE, 1, ORDER, PATIENT, DIGEST));
        as("clinician", OTHER_ORG);
        assertConcealedNotFound(() -> service.linkExternal(
                new LinkRequest("ext-edge-1", ORDER, PATIENT, TARGET)), "ext-edge-1");

        // Source tenant data remains intact.
        assertEquals(DeliveryState.FAILED, store.outboxEvent(ORG, event.eventId()).orElseThrow().state());
        assertTrue(store.outboxEvent(OTHER_ORG, event.eventId()).isEmpty());
    }

    private void assertConcealedNotFound(Executable command, String probeId) {
        ApiException failure = assertThrows(ApiException.class, command);
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
        assertEquals("NOT_FOUND", failure.getMessage());
        assertFalse(failure.getMessage().contains(probeId));
        assertFalse(failure.getMessage().contains(ORG));
        assertFalse(failure.getMessage().contains(DIGEST));
    }

    /**
     * Stale If-Match versions are rejected with 412 STALE and an audited outcome.
     */
    @Test
    void staleVersionsAreRejectedOnMarkDeliveredMarkFailedAndRetry() {
        OutboxEvent published = publish();
        OutboxEvent sent = service.markSent(published.eventId(), "1");

        ApiException staleDelivered = assertThrows(ApiException.class,
                () -> service.markDelivered(sent.eventId(), "1"));
        assertEquals(412, staleDelivered.status());
        assertEquals("STALE_VERSION", staleDelivered.code());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());

        ApiException staleFailed = assertThrows(ApiException.class,
                () -> service.markFailed(sent.eventId(), "99", "timeout"));
        assertEquals(412, staleFailed.status());
        assertEquals("STALE_VERSION", staleFailed.code());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());

        OutboxEvent failed = service.markFailed(sent.eventId(), "2", "timeout");
        ApiException staleRetry = assertThrows(ApiException.class,
                () -> service.retry(failed.eventId(), "2"));
        assertEquals(412, staleRetry.status());
        assertEquals("STALE_VERSION", staleRetry.code());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());

        // State is unchanged after stale attempts.
        assertEquals(DeliveryState.FAILED, store.outboxEvent(ORG, published.eventId()).orElseThrow().state());
    }

    /**
     * A repeated publish with the same idempotency key and digest returns the
     * original event even when two callers race past the pre-check together. The
     * coordinating store makes the race deterministic: exactly one insert wins,
     * the loser returns the original event and records a duplicate audit.
     */
    @Test
    void concurrentPublishWithSameKeyAndDigestReturnsOriginalEvent() throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger reads = new java.util.concurrent.atomic.AtomicInteger();
        InMemoryDeliveryStore coordinating = new InMemoryDeliveryStore() {
            @Override
            public java.util.Optional<OutboxEvent> byIdempotencyKey(String organizationId, String sender,
                                                                    String eventType, String keyValue) {
                java.util.Optional<OutboxEvent> value = super.byIdempotencyKey(organizationId, sender,
                        eventType, keyValue);
                if (reads.incrementAndGet() <= 2) {
                    ready.countDown();
                    try {
                        assertTrue(release.await(5, TimeUnit.SECONDS));
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException(e);
                    }
                }
                return value;
            }
        };
        coordinating.addMember(ORG, "worker", "worker", true);
        DurableEventService coordinated = new DurableEventService(coordinating, new DeliveryActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        PublishRequest request = publishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", DIGEST, "edge-concurrent-key");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<OutboxEvent> first = pool.submit(() -> {
                as("worker", ORG);
                try {
                    return coordinated.publish(request);
                } finally {
                    TenantContext.clear();
                }
            });
            Future<OutboxEvent> second = pool.submit(() -> {
                as("worker", ORG);
                try {
                    return coordinated.publish(request);
                } finally {
                    TenantContext.clear();
                }
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            release.countDown();
            OutboxEvent left = first.get(5, TimeUnit.SECONDS);
            OutboxEvent right = second.get(5, TimeUnit.SECONDS);
            assertEquals(left.eventId(), right.eventId());
            assertEquals(left.payloadDigest(), right.payloadDigest());
            assertEquals(left.eventId(), coordinating.byIdempotencyKey(ORG, "lab-partner", "observation.result",
                    "edge-concurrent-key").orElseThrow().eventId());
            List<DeliveryAuditEvent> audits = coordinating.auditEvents(ORG);
            assertEquals(2, audits.size(), "one original publish and one duplicate replay");
            assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.SUCCESS));
            assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.DUPLICATE));
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
            TenantContext.clear();
        }
    }

    /**
     * A stale version-predicate miss on retry requeue must be audited as STALE and must not mutate the event.
     */
    @Test
    void staleVersionPredicateOnRetryRequeueIsAuditedWithoutSideEffects() {
        OutboxEvent published = publish();
        OutboxEvent failed = service.markFailed(published.eventId(), "1", "timeout");
        DeliveryStore stale = new InMemoryDeliveryStore() {
            @Override
            public boolean hasActiveMembership(String organizationId, String subject) { return store.hasActiveMembership(organizationId, subject); }
            @Override
            public List<String> activeRoles(String organizationId, String subject) { return store.activeRoles(organizationId, subject); }
            @Override
            public java.util.Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) { return store.outboxEvent(organizationId, eventId); }
            @Override
            public boolean putOutboxEvent(String organizationId, OutboxEvent event) { return false; }
            @Override
            public void appendAudit(String organizationId, DeliveryAuditEvent audit) { store.appendAudit(organizationId, audit); }
            @Override
            public List<DeliveryAuditEvent> auditEvents(String organizationId) { return store.auditEvents(organizationId); }
        };
        DurableEventService racing = new DurableEventService(stale, new DeliveryActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        ApiException failure = assertThrows(ApiException.class, () -> racing.retry(failed.eventId(), "2"));
        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        OutboxEvent stored = store.outboxEvent(ORG, published.eventId()).orElseThrow();
        assertEquals(DeliveryState.FAILED, stored.state());
        assertEquals(2, stored.aggregateVersion());
        assertEquals(failed.attempt(), stored.attempt());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());
    }

    /**
     * A stale version-predicate miss on retry exhaustion must not persist a dead-letter row.
     */
    @Test
    void staleVersionPredicateOnRetryExhaustionDoesNotDeadLetter() {
        OutboxEvent published = publish();
        OutboxEvent exhausted = new OutboxEvent(published.eventId(), published.organizationId(),
                published.aggregateId(), published.aggregateVersion() + 1, published.sender(),
                published.eventType(), published.namespace(), published.payloadDigest(),
                published.idempotencyKey(), DeliveryState.FAILED, DurableEventService.MAX_ATTEMPTS,
                published.nextAttemptAt(), published.createdAt(), "channel unavailable");
        store.putOutboxEvent(ORG, exhausted);
        DeliveryStore stale = new InMemoryDeliveryStore() {
            @Override
            public boolean hasActiveMembership(String organizationId, String subject) { return store.hasActiveMembership(organizationId, subject); }
            @Override
            public List<String> activeRoles(String organizationId, String subject) { return store.activeRoles(organizationId, subject); }
            @Override
            public java.util.Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) { return store.outboxEvent(organizationId, eventId); }
            @Override
            public boolean putOutboxEvent(String organizationId, OutboxEvent event) { return false; }
            @Override
            public void appendAudit(String organizationId, DeliveryAuditEvent audit) { store.appendAudit(organizationId, audit); }
            @Override
            public List<DeliveryAuditEvent> auditEvents(String organizationId) { return store.auditEvents(organizationId); }
            @Override
            public void putDeadLetter(String organizationId, com.aurevia.events.DurableEventContract.DeadLetterEntry entry) {
                store.putDeadLetter(organizationId, entry);
            }
            @Override
            public java.util.Optional<com.aurevia.events.DurableEventContract.DeadLetterEntry> deadLetter(String organizationId, String eventId) {
                return store.deadLetter(organizationId, eventId);
            }
            @Override
            public List<com.aurevia.events.DurableEventContract.DeadLetterEntry> deadLetters(String organizationId) {
                return store.deadLetters(organizationId);
            }
        };
        DurableEventService racing = new DurableEventService(stale, new DeliveryActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        ApiException failure = assertThrows(ApiException.class, () -> racing.retry(published.eventId(), "2"));
        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        assertTrue(store.deadLetters(ORG).isEmpty());
        assertEquals(DeliveryState.FAILED, store.outboxEvent(ORG, published.eventId()).orElseThrow().state());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());
    }

    /**
     * A stale version-predicate miss on dead-letter must not persist a dead-letter row.
     */
    @Test
    void staleVersionPredicateOnDeadLetterDoesNotPersistRow() {
        OutboxEvent published = publish();
        OutboxEvent failed = service.markFailed(published.eventId(), "1", "timeout");
        DeliveryStore stale = new InMemoryDeliveryStore() {
            @Override
            public boolean hasActiveMembership(String organizationId, String subject) { return store.hasActiveMembership(organizationId, subject); }
            @Override
            public List<String> activeRoles(String organizationId, String subject) { return store.activeRoles(organizationId, subject); }
            @Override
            public java.util.Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) { return store.outboxEvent(organizationId, eventId); }
            @Override
            public boolean putOutboxEvent(String organizationId, OutboxEvent event) { return false; }
            @Override
            public void appendAudit(String organizationId, DeliveryAuditEvent audit) { store.appendAudit(organizationId, audit); }
            @Override
            public List<DeliveryAuditEvent> auditEvents(String organizationId) { return store.auditEvents(organizationId); }
            @Override
            public void putDeadLetter(String organizationId, com.aurevia.events.DurableEventContract.DeadLetterEntry entry) {
                store.putDeadLetter(organizationId, entry);
            }
            @Override
            public List<com.aurevia.events.DurableEventContract.DeadLetterEntry> deadLetters(String organizationId) {
                return store.deadLetters(organizationId);
            }
        };
        DurableEventService racing = new DurableEventService(stale, new DeliveryActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        ApiException failure = assertThrows(ApiException.class, () -> racing.deadLetter(failed.eventId(), "manual"));
        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        assertTrue(store.deadLetters(ORG).isEmpty());
        assertEquals(DeliveryState.FAILED, store.outboxEvent(ORG, published.eventId()).orElseThrow().state());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());
    }

    /**
     * A stale version-predicate miss on dead-letter requeue must not mark the review as completed.
     */
    @Test
    void staleVersionPredicateOnReviewRequeueDoesNotPersistReview() {
        OutboxEvent published = publish();
        com.aurevia.events.DurableEventContract.DeadLetterEntry entry = service.deadLetter(service.markFailed(published.eventId(), "1", "timeout").eventId(),
                "review");
        DeliveryStore stale = new InMemoryDeliveryStore() {
            @Override
            public boolean hasActiveMembership(String organizationId, String subject) { return store.hasActiveMembership(organizationId, subject); }
            @Override
            public List<String> activeRoles(String organizationId, String subject) { return store.activeRoles(organizationId, subject); }
            @Override
            public java.util.Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) { return store.outboxEvent(organizationId, eventId); }
            @Override
            public boolean putOutboxEvent(String organizationId, OutboxEvent event) { return false; }
            @Override
            public void appendAudit(String organizationId, DeliveryAuditEvent audit) { store.appendAudit(organizationId, audit); }
            @Override
            public List<DeliveryAuditEvent> auditEvents(String organizationId) { return store.auditEvents(organizationId); }
            @Override
            public void putDeadLetter(String organizationId, com.aurevia.events.DurableEventContract.DeadLetterEntry deadLetterEntry) {
                store.putDeadLetter(organizationId, deadLetterEntry);
            }
            @Override
            public java.util.Optional<com.aurevia.events.DurableEventContract.DeadLetterEntry> deadLetter(String organizationId, String eventId) {
                return store.deadLetter(organizationId, eventId);
            }
            @Override
            public List<com.aurevia.events.DurableEventContract.DeadLetterEntry> deadLetters(String organizationId) {
                return store.deadLetters(organizationId);
            }
        };
        as("admin", ORG);
        DurableEventService racing = new DurableEventService(stale, new DeliveryActions(), Clock.fixed(NOW, ZoneOffset.UTC));
        ApiException failure = assertThrows(ApiException.class,
                () -> racing.reviewDeadLetter(new ReviewRequest(entry.eventId(), "requeued", "retry")));
        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        com.aurevia.events.DurableEventContract.DeadLetterEntry storedEntry = store.deadLetter(ORG, entry.eventId()).orElseThrow();
        assertEquals(null, storedEntry.reviewer(), "review must not be recorded on stale race");
        assertEquals(DeliveryState.DEAD_LETTERED,
                store.outboxEvent(ORG, published.eventId()).orElseThrow().state());
        assertEquals(Outcome.STALE, lastAudit(ORG).outcome());
    }
}
