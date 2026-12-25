package com.aurevia.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.events.DurableEventContract.ConsumerReceipt;
import com.aurevia.events.DurableEventContract.DeliveryAuditEvent;
import com.aurevia.events.DurableEventContract.DeliveryState;
import com.aurevia.events.DurableEventContract.ExternalEvent;
import com.aurevia.events.DurableEventContract.Outcome;
import com.aurevia.events.DurableEventContract.OutboxEvent;
import com.aurevia.events.DurableEventContract.ProcessingOutcome;
import com.aurevia.events.DurableEventContract.PublishRequest;
import com.aurevia.tenant.TenantContext;

/**
 * Deterministic concurrency coverage for ARC-05 durable delivery races.
 *
 * <p>Each race uses a coordinating in-memory store that latches a read so both
 * threads observe the same pre-check snapshot before either write. The
 * assertions prove the atomic store/service contract: one durable row, one
 * audited business outcome, and a conflict/stale failure for the loser. All
 * identifiers and digests are synthetic.</p>
 */
class DurableEventConcurrencyTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String AGGREGATE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ORDER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String PATIENT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String DIGEST = "a".repeat(64);
    private static final String OTHER_DIGEST = "b".repeat(64);
    private static final Instant NOW = Instant.parse("2026-11-20T12:00:00Z");

    private ExecutorService pool;

    @BeforeEach
    void setUp() {
        pool = Executors.newFixedThreadPool(2);
    }

    @AfterEach
    void tearDown() throws Exception {
        pool.shutdownNow();
        pool.awaitTermination(5, TimeUnit.SECONDS);
        TenantContext.clear();
    }

    private void asWorker() {
        TenantContext.set(new TenantContext(ORG, "worker", "DELIVERY", "corr-race"));
    }

    private static DeliveryActions actions() {
        return new DeliveryActions();
    }

    private static Clock clock() {
        return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    private static PublishRequest publishRequest(String digest) {
        return new PublishRequest(AGGREGATE, 1, "lab-partner", "observation.result",
                "partner-lab", digest, "race-key");
    }

    private static ExternalEvent inbound(String externalId) {
        return new ExternalEvent(externalId, "lab-partner", "observation.result", "partner-lab",
                AGGREGATE, 1, ORDER, PATIENT, DIGEST);
    }

    private static List<DeliveryAuditEvent> consumeAudits(DeliveryStore store) {
        return store.auditEvents(ORG).stream()
                .filter(audit -> audit.action() == DurableEventContract.AuditAction.CONSUME)
                .toList();
    }

    private static List<DeliveryAuditEvent> publishAudits(DeliveryStore store) {
        return store.auditEvents(ORG).stream()
                .filter(audit -> audit.action() == DurableEventContract.AuditAction.PUBLISH)
                .toList();
    }

    /**
     * Coordinates the first two reads of one store method so both threads observe the same
     * empty/pre-transition snapshot before either write proceeds.
     */
    private static final class LatchingStore extends InMemoryDeliveryStore {
        private final CountDownLatch ready = new CountDownLatch(2);
        private final CountDownLatch release = new CountDownLatch(1);
        private final AtomicInteger receiptReads = new AtomicInteger();
        private final AtomicInteger idempotencyReads = new AtomicInteger();
        private final AtomicInteger outboxReads = new AtomicInteger();
        private final boolean latchReceipt;
        private final boolean latchIdempotency;
        private final boolean latchOutbox;

        LatchingStore(boolean latchReceipt, boolean latchIdempotency, boolean latchOutbox) {
            this.latchReceipt = latchReceipt;
            this.latchIdempotency = latchIdempotency;
            this.latchOutbox = latchOutbox;
        }

        private void gate(AtomicInteger counter) throws InterruptedException {
            if (counter.incrementAndGet() <= 2) {
                ready.countDown();
                assertTrue(release.await(5, TimeUnit.SECONDS), "latch released");
            }
        }

        @Override
        public Optional<ConsumerReceipt> receipt(String organizationId, String namespace, String sender,
                                                 String eventType, String externalEventId) {
            Optional<ConsumerReceipt> value = super.receipt(organizationId, namespace, sender, eventType,
                    externalEventId);
            if (latchReceipt) {
                try {
                    gate(receiptReads);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(e);
                }
            }
            return value;
        }

        @Override
        public Optional<OutboxEvent> byIdempotencyKey(String organizationId, String sender,
                                                       String eventType, String keyValue) {
            Optional<OutboxEvent> value = super.byIdempotencyKey(organizationId, sender, eventType, keyValue);
            if (latchIdempotency) {
                try {
                    gate(idempotencyReads);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(e);
                }
            }
            return value;
        }

        @Override
        public Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) {
            Optional<OutboxEvent> value = super.outboxEvent(organizationId, eventId);
            if (latchOutbox) {
                try {
                    gate(outboxReads);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(e);
                }
            }
            return value;
        }
    }

    @Test
    void concurrentConsumeReturnsStoredReceiptWithOneRowAndDuplicateAudit() throws Exception {
        LatchingStore store = new LatchingStore(true, false, false);
        store.addMember(ORG, "worker", "worker", true);
        store.addOrder(ORG, ORDER, PATIENT);
        store.addPatient(ORG, PATIENT);
        DurableEventService service = new DurableEventService(store, actions(), clock());
        ExternalEvent event = inbound("ext-race-1");

        Future<ConsumerReceipt> first = pool.submit(() -> {
            asWorker();
            try {
                return service.consume(event);
            } finally {
                TenantContext.clear();
            }
        });
        Future<ConsumerReceipt> second = pool.submit(() -> {
            asWorker();
            try {
                return service.consume(event);
            } finally {
                TenantContext.clear();
            }
        });

        assertTrue(store.ready.await(5, TimeUnit.SECONDS));
        store.release.countDown();

        ConsumerReceipt left = first.get(5, TimeUnit.SECONDS);
        ConsumerReceipt right = second.get(5, TimeUnit.SECONDS);

        assertEquals(left.receiptId(), right.receiptId(), "loser must return the stored receipt");
        assertEquals(ProcessingOutcome.ACCEPTED, left.outcome());
        assertEquals(ProcessingOutcome.ACCEPTED, right.outcome());
        assertEquals(1, store.receipt(ORG, "partner-lab", "lab-partner", "observation.result", "ext-race-1")
                .stream().count(), "exactly one durable receipt row");

        List<DeliveryAuditEvent> audits = consumeAudits(store);
        assertEquals(2, audits.size(), "one business outcome plus one duplicate audit");
        assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.SUCCESS));
        assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.DUPLICATE));
    }

    @Test
    void concurrentPublishSameKeyDifferentDigestConflictsWithoutCorruptingOriginal() throws Exception {
        LatchingStore store = new LatchingStore(false, true, false);
        store.addMember(ORG, "worker", "worker", true);
        DurableEventService service = new DurableEventService(store, actions(), clock());

        Future<Object> first = pool.submit(() -> {
            asWorker();
            try {
                return service.publish(publishRequest(DIGEST));
            } catch (RuntimeException e) {
                return e;
            } finally {
                TenantContext.clear();
            }
        });
        Future<Object> second = pool.submit(() -> {
            asWorker();
            try {
                return service.publish(publishRequest(OTHER_DIGEST));
            } catch (RuntimeException e) {
                return e;
            } finally {
                TenantContext.clear();
            }
        });

        assertTrue(store.ready.await(5, TimeUnit.SECONDS));
        store.release.countDown();

        Object left = first.get(5, TimeUnit.SECONDS);
        Object right = second.get(5, TimeUnit.SECONDS);

        OutboxEvent winner = left instanceof OutboxEvent event ? event
                : assertInstanceOf(OutboxEvent.class, right);
        ApiException conflict = assertInstanceOf(ApiException.class,
                left instanceof ApiException ex ? ex : right);
        assertEquals(409, conflict.status());
        assertEquals("IDEMPOTENCY_CONFLICT", conflict.code());

        OutboxEvent stored = store.byIdempotencyKey(ORG, "lab-partner", "observation.result", "race-key")
                .orElseThrow();
        assertEquals(winner.eventId(), stored.eventId());
        assertEquals(stored.payloadDigest(), winner.payloadDigest());
        assertTrue(stored.payloadDigest().equals(DIGEST) || stored.payloadDigest().equals(OTHER_DIGEST));
        assertEquals(1, store.auditEvents(ORG).stream()
                .filter(audit -> audit.action() == DurableEventContract.AuditAction.PUBLISH)
                .filter(audit -> audit.outcome() == Outcome.SUCCESS)
                .count(), "only the inserted publish records SUCCESS");
        assertTrue(publishAudits(store).stream().anyMatch(audit -> audit.outcome() == Outcome.CONFLICT));
    }

    @Test
    void concurrentTransitionsAtSameVersionYieldOneWinnerAndOneStale() throws Exception {
        LatchingStore store = new LatchingStore(false, false, true);
        store.addMember(ORG, "worker", "worker", true);
        store.addMember(ORG, "operator", "operator", true);
        DurableEventService service = new DurableEventService(store, actions(), clock());
        asWorker();
        OutboxEvent published = service.publish(publishRequest(DIGEST));
        TenantContext.clear();

        Future<Object> sent = pool.submit(() -> {
            TenantContext.set(new TenantContext(ORG, "operator", "DELIVERY", "corr-race"));
            try {
                return service.markSent(published.eventId(), "1");
            } catch (RuntimeException e) {
                return e;
            } finally {
                TenantContext.clear();
            }
        });
        Future<Object> failed = pool.submit(() -> {
            TenantContext.set(new TenantContext(ORG, "operator", "DELIVERY", "corr-race"));
            try {
                return service.markFailed(published.eventId(), "1", "timeout");
            } catch (RuntimeException e) {
                return e;
            } finally {
                TenantContext.clear();
            }
        });

        assertTrue(store.ready.await(5, TimeUnit.SECONDS));
        store.release.countDown();

        Object left = sent.get(5, TimeUnit.SECONDS);
        Object right = failed.get(5, TimeUnit.SECONDS);

        OutboxEvent winner = left instanceof OutboxEvent event ? event
                : assertInstanceOf(OutboxEvent.class, right);
        ApiException stale = assertInstanceOf(ApiException.class, left instanceof ApiException ex ? ex : right);
        assertEquals(412, stale.status());
        assertEquals("STALE_VERSION", stale.code());

        OutboxEvent stored = store.outboxEvent(ORG, published.eventId()).orElseThrow();
        assertEquals(winner.state(), stored.state(), "final state must be the single winner's state");
        assertEquals(2, stored.aggregateVersion());
        assertTrue(stored.state() == DeliveryState.SENT || stored.state() == DeliveryState.FAILED);
        assertNotNull(stored.eventId());
    }
}
