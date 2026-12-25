package com.aurevia.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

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
 * Real-PostgreSQL concurrency coverage for ARC-05 durable delivery races.
 *
 * <p>The races run through {@link DurableEventService} against the real
 * {@link JdbcDeliveryStore} so PostgreSQL conflict handling and the version
 * predicate are exercised under tenant row-level security. A small delegating
 * wrapper latches the service-visible pre-check reads; the JDBC store's own
 * internal re-read stays inside the real store and is not latched. All
 * identifiers and digests are synthetic.</p>
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/aurevia_delivery_race_it")
@ActiveProfiles("synthetic-auth")
class DeliveryConcurrencyIntegrationTest {

    static final String ORG = "11111111-1111-1111-1111-111111111111";
    static final String AGGREGATE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    static final String PATIENT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    static final String DIGEST = "a".repeat(64);
    static final String OTHER_DIGEST = "b".repeat(64);
    static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_delivery_race_it";
    static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    static final Instant NOW = Instant.parse("2026-11-20T12:00:00Z");

    @Autowired
    JdbcDeliveryStore realStore;

    @BeforeAll
    static void prepare() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DO $$ BEGIN "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_migrate') THEN "
                    + "CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_app') THEN "
                    + "CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;");
            statement.execute("DROP DATABASE IF EXISTS aurevia_delivery_race_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_delivery_race_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG + "'");
            statement.execute("SET app.actor = 'worker-a'");
            statement.execute("INSERT INTO public.organization (organization_id, display_name) "
                    + "VALUES ('" + ORG + "', 'Race Org') "
                    + "ON CONFLICT (organization_id) DO NOTHING");
            seedUser(statement, ORG, "worker-a", "worker");
            seedUser(statement, ORG, "operator-a", "operator");
            statement.execute("SET app.current_org = '" + ORG + "'");
            statement.execute("SET app.actor = 'worker-a'");
            statement.execute("INSERT INTO public.patient_record "
                    + "(organization_id, id, version, mrn, mrn_issuer, display_name, normalized_name, dob) "
                    + "VALUES ('" + ORG + "', '" + PATIENT + "', 1, 'MRN-RACE', 'CLINIC', "
                    + "'Synthetic Race Patient', 'synthetic race patient', DATE '1990-05-20')");
        }
    }

    @AfterAll
    static void cleanUp() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_delivery_race_it WITH (FORCE)");
        }
    }

    private static void seedUser(Statement statement, String org, String subject, String role)
            throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = '" + subject + "'");
        statement.execute("INSERT INTO public.user_identity (organization_id, subject, display_name) "
                + "VALUES ('" + org + "', '" + subject + "', '" + subject + "') "
                + "ON CONFLICT DO NOTHING");
        statement.execute("INSERT INTO public.membership (organization_id, user_id, status) "
                + "SELECT '" + org + "', id, 'active' FROM public.user_identity WHERE subject = '" + subject + "' "
                + "ON CONFLICT DO NOTHING");
        statement.execute("INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) "
                + "SELECT '" + org + "', m.id, '" + role + "', u.id FROM public.membership m "
                + "JOIN public.user_identity u ON u.organization_id = m.organization_id AND u.id = m.user_id "
                + "WHERE u.subject = '" + subject + "' "
                + "ON CONFLICT DO NOTHING");
    }

    private <T> T as(String org, String subject, Supplier<T> action) {
        TenantContext.set(new TenantContext(org, subject, "DELIVERY", "delivery-race-it"));
        try {
            return action.get();
        } finally {
            TenantContext.clear();
        }
    }

    /**
     * Delegates to the real JDBC store and latches the first two reads for the selected method so
     * service pre-checks see the same snapshot. Internal store self-calls do not pass through here.
     */
    private static final class LatchingStore implements DeliveryStore {
        private final DeliveryStore delegate;
        private final CountDownLatch ready = new CountDownLatch(2);
        private final CountDownLatch release = new CountDownLatch(1);
        private final AtomicInteger receiptReads = new AtomicInteger();
        private final AtomicInteger idempotencyReads = new AtomicInteger();
        private final AtomicInteger outboxReads = new AtomicInteger();
        private final boolean latchReceipt;
        private final boolean latchIdempotency;
        private final boolean latchOutbox;

        LatchingStore(DeliveryStore delegate, boolean latchReceipt, boolean latchIdempotency,
                      boolean latchOutbox) {
            this.delegate = delegate;
            this.latchReceipt = latchReceipt;
            this.latchIdempotency = latchIdempotency;
            this.latchOutbox = latchOutbox;
        }

        private void gate(AtomicInteger counter) {
            if (counter.incrementAndGet() <= 2) {
                ready.countDown();
                try {
                    assertTrue(release.await(5, TimeUnit.SECONDS), "latch released");
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(e);
                }
            }
        }

        @Override
        public boolean hasActiveMembership(String organizationId, String subject) {
            return delegate.hasActiveMembership(organizationId, subject);
        }

        @Override
        public List<String> activeRoles(String organizationId, String subject) {
            return delegate.activeRoles(organizationId, subject);
        }

        @Override
        public Optional<OutboxEvent> outboxEvent(String organizationId, String eventId) {
            Optional<OutboxEvent> value = delegate.outboxEvent(organizationId, eventId);
            if (latchOutbox) {
                gate(outboxReads);
            }
            return value;
        }

        @Override
        public Optional<OutboxEvent> byIdempotencyKey(String organizationId, String sender,
                                                       String eventType, String keyValue) {
            Optional<OutboxEvent> value = delegate.byIdempotencyKey(organizationId, sender, eventType, keyValue);
            if (latchIdempotency) {
                gate(idempotencyReads);
            }
            return value;
        }

        @Override
        public OutboxEvent publishAtomically(String organizationId, OutboxEvent event,
                                             DurableEventContract.DeliveryAuditEvent audit) {
            return delegate.publishAtomically(organizationId, event, audit);
        }

        @Override
        public boolean putOutboxEvent(String organizationId, OutboxEvent event) {
            return delegate.putOutboxEvent(organizationId, event);
        }

        @Override
        public void appendAudit(String organizationId, DurableEventContract.DeliveryAuditEvent audit) {
            delegate.appendAudit(organizationId, audit);
        }

        @Override
        public List<DurableEventContract.DeliveryAuditEvent> auditEvents(String organizationId) {
            return delegate.auditEvents(organizationId);
        }

        @Override
        public Optional<ConsumerReceipt> receipt(String organizationId, String namespace, String sender,
                                                 String eventType, String externalEventId) {
            Optional<ConsumerReceipt> value = delegate.receipt(organizationId, namespace, sender, eventType,
                    externalEventId);
            if (latchReceipt) {
                gate(receiptReads);
            }
            return value;
        }

        @Override
        public Optional<ConsumerReceipt> receiptById(String organizationId, String externalEventId) {
            return delegate.receiptById(organizationId, externalEventId);
        }

        @Override
        public OptionalInt maxVersion(String organizationId, String namespace, String sender,
                                      String eventType, String aggregateId) {
            return delegate.maxVersion(organizationId, namespace, sender, eventType, aggregateId);
        }

        @Override
        public ConsumerReceipt putReceipt(String organizationId, ConsumerReceipt receipt) {
            return delegate.putReceipt(organizationId, receipt);
        }

        @Override
        public void putDeadLetter(String organizationId, DurableEventContract.DeadLetterEntry entry) {
            delegate.putDeadLetter(organizationId, entry);
        }

        @Override
        public Optional<DurableEventContract.DeadLetterEntry> deadLetter(String organizationId, String eventId) {
            return delegate.deadLetter(organizationId, eventId);
        }

        @Override
        public List<DurableEventContract.DeadLetterEntry> deadLetters(String organizationId) {
            return delegate.deadLetters(organizationId);
        }

        @Override
        public void putReplay(String organizationId, DurableEventContract.ReplayRecord replay) {
            delegate.putReplay(organizationId, replay);
        }

        @Override
        public void putLink(String organizationId, DurableEventContract.ExternalLink link) {
            delegate.putLink(organizationId, link);
        }

        @Override
        public boolean orderExists(String organizationId, String orderId) {
            return delegate.orderExists(organizationId, orderId);
        }

        @Override
        public boolean patientExists(String organizationId, String patientId) {
            return delegate.patientExists(organizationId, patientId);
        }
    }

    @Test
    void concurrentConsumeReturnsStoredReceiptWithOneDurableRow() throws Exception {
        LatchingStore store = new LatchingStore(realStore, true, false, false);
        DurableEventService service = new DurableEventService(store, new DeliveryActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        ExternalEvent event = new ExternalEvent("ext-race-pg-1", "lab-partner", "observation.result",
                "partner-lab", AGGREGATE, 1, null, null, DIGEST);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<ConsumerReceipt> first = pool.submit(() -> as(ORG, "worker-a", () -> service.consume(event)));
            Future<ConsumerReceipt> second = pool.submit(() -> as(ORG, "worker-a", () -> service.consume(event)));
            assertTrue(store.ready.await(10, TimeUnit.SECONDS));
            store.release.countDown();
            ConsumerReceipt left = first.get(10, TimeUnit.SECONDS);
            ConsumerReceipt right = second.get(10, TimeUnit.SECONDS);

            assertEquals(left.receiptId(), right.receiptId());
            assertEquals(ProcessingOutcome.ACCEPTED, left.outcome());
            ConsumerReceipt stored = as(ORG, "worker-a", () -> realStore
                    .receipt(ORG, "partner-lab", "lab-partner", "observation.result", "ext-race-pg-1")
                    .orElseThrow());
            assertEquals(stored.receiptId(), left.receiptId());
            List<DeliveryAuditEvent> audits = as(ORG, "worker-a", () -> realStore.auditEvents(ORG)).stream()
                    .filter(audit -> audit.action() == DurableEventContract.AuditAction.CONSUME)
                    .filter(audit -> "ext-race-pg-1".equals(audit.resourceId()))
                    .toList();
            assertEquals(2, audits.size());
            assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.SUCCESS));
            assertTrue(audits.stream().anyMatch(audit -> audit.outcome() == Outcome.DUPLICATE));
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
        }
    }

    @Test
    void concurrentPublishDifferentDigestConflictsAndPreservesOriginal() throws Exception {
        LatchingStore store = new LatchingStore(realStore, false, true, false);
        DurableEventService service = new DurableEventService(store, new DeliveryActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        String key = "race-pg-publish-" + java.util.UUID.randomUUID();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Object> first = pool.submit(() -> as(ORG, "worker-a", () -> {
                try {
                    return service.publish(new PublishRequest(AGGREGATE, 1, "lab-partner",
                            "observation.result", "partner-lab", DIGEST, key));
                } catch (RuntimeException e) {
                    return e;
                }
            }));
            Future<Object> second = pool.submit(() -> as(ORG, "worker-a", () -> {
                try {
                    return service.publish(new PublishRequest(AGGREGATE, 1, "lab-partner",
                            "observation.result", "partner-lab", OTHER_DIGEST, key));
                } catch (RuntimeException e) {
                    return e;
                }
            }));
            assertTrue(store.ready.await(10, TimeUnit.SECONDS));
            store.release.countDown();

            Object left = first.get(10, TimeUnit.SECONDS);
            Object right = second.get(10, TimeUnit.SECONDS);
            OutboxEvent winner = left instanceof OutboxEvent event ? event
                    : assertInstanceOf(OutboxEvent.class, right);
            ApiException conflict = assertInstanceOf(ApiException.class,
                    left instanceof ApiException ex ? ex : right);
            assertEquals(409, conflict.status());
            assertEquals("IDEMPOTENCY_CONFLICT", conflict.code());

            OutboxEvent stored = as(ORG, "worker-a",
                    () -> realStore.byIdempotencyKey(ORG, "lab-partner", "observation.result", key).orElseThrow());
            assertEquals(winner.eventId(), stored.eventId());
            assertEquals(winner.payloadDigest(), stored.payloadDigest());
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
        }
    }

    @Test
    void concurrentTransitionsAtSameVersionYieldOneWinnerAndOneStale() throws Exception {
        // Publish a real event first (no latch).
        DurableEventService plain = new DurableEventService(realStore, new DeliveryActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        OutboxEvent published = as(ORG, "worker-a", () -> plain.publish(new PublishRequest(
                AGGREGATE, 1, "lab-partner", "observation.result", "partner-lab", DIGEST,
                "race-pg-transition-" + java.util.UUID.randomUUID())));

        LatchingStore store = new LatchingStore(realStore, false, false, true);
        DurableEventService service = new DurableEventService(store, new DeliveryActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Object> sent = pool.submit(() -> as(ORG, "operator-a", () -> {
                try {
                    return service.markSent(published.eventId(), "1");
                } catch (RuntimeException e) {
                    return e;
                }
            }));
            Future<Object> failed = pool.submit(() -> as(ORG, "operator-a", () -> {
                try {
                    return service.markFailed(published.eventId(), "1", "timeout");
                } catch (RuntimeException e) {
                    return e;
                }
            }));
            assertTrue(store.ready.await(10, TimeUnit.SECONDS));
            store.release.countDown();

            Object left = sent.get(10, TimeUnit.SECONDS);
            Object right = failed.get(10, TimeUnit.SECONDS);
            OutboxEvent winner = left instanceof OutboxEvent event ? event
                    : assertInstanceOf(OutboxEvent.class, right);
            ApiException stale = assertInstanceOf(ApiException.class,
                    left instanceof ApiException ex ? ex : right);
            assertEquals(412, stale.status());
            assertEquals("STALE_VERSION", stale.code());

            OutboxEvent stored = as(ORG, "worker-a", () -> realStore.outboxEvent(ORG, published.eventId()).orElseThrow());
            assertEquals(winner.state(), stored.state());
            assertEquals(2, stored.aggregateVersion());
            assertTrue(stored.state() == DeliveryState.SENT || stored.state() == DeliveryState.FAILED);
            assertNotNull(stored.eventId());
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
        }
    }
}
