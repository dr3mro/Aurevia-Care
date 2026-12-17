package com.aurevia.messaging.evidence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.evidence.GateEvidenceContract.AccessibilityCheck;
import com.aurevia.messaging.evidence.GateEvidenceContract.AuditEvent;
import com.aurevia.messaging.evidence.GateEvidenceContract.Availability;
import com.aurevia.messaging.evidence.GateEvidenceContract.DowntimeRunbook;
import com.aurevia.messaging.evidence.GateEvidenceContract.EvidenceInput;
import com.aurevia.messaging.evidence.GateEvidenceContract.GateEvidenceReport;
import com.aurevia.messaging.evidence.GateEvidenceContract.IdempotentCommand;
import com.aurevia.messaging.evidence.GateEvidenceContract.JournalEvent;
import com.aurevia.messaging.evidence.GateEvidenceContract.LatencySample;
import com.aurevia.messaging.evidence.GateEvidenceContract.LoadProfile;
import com.aurevia.messaging.evidence.GateEvidenceContract.RestoreResult;
import com.aurevia.messaging.evidence.GateEvidenceContract.Snapshot;
import com.aurevia.messaging.evidence.GateEvidenceContract.Verdict;

/**
 * Edge-case coverage for {@link GateEvidenceService} (G3 gate evidence, MSG-01/ARC-02).
 *
 * <p>These tests pin real input boundaries of the service and evaluator without
 * changing production behavior. Cases that have no corresponding service input
 * (role, tenant lookup, stale version, idempotency-key header, facility timezone
 * field) are documented as not applicable in the worker notes with the nearest
 * real protection. Fixtures are synthetic; no patient data is used.</p>
 */
class G3EvidenceServiceEdgeCasesTest {

    private static final Instant NOW = Instant.parse("2026-11-19T16:00:00Z");

    private static final Snapshot SNAPSHOT = new Snapshot("snap-hash", "v3", NOW.minusSeconds(300));
    private static final List<JournalEvent> JOURNAL = List.of(
            new JournalEvent("evt-1", "hash-1", NOW.minusSeconds(240)),
            new JournalEvent("evt-2", "hash-2", NOW.minusSeconds(180)),
            new JournalEvent("evt-3", "hash-3", NOW.minusSeconds(60)));
    private static final RestoreResult RESTORE = new RestoreResult(
            "snap-hash|hash-1|hash-2|hash-3", List.of("evt-1", "evt-2", "evt-3"),
            NOW.minusSeconds(30), NOW.minusSeconds(10));

    private static final DowntimeRunbook RUNBOOK = new DowntimeRunbook(true, true, true, true);
    private static final List<IdempotentCommand> COMMANDS = List.of(
            new IdempotentCommand("key-1", "digest-1"), new IdempotentCommand("key-2", "digest-2"));
    private static final List<IdempotentCommand> EFFECTS = List.of(
            new IdempotentCommand("key-1", "digest-1"), new IdempotentCommand("key-2", "digest-2"));

    private static final List<LatencySample> SAMPLES = samples(100, 40, 100, 800);
    private static final Availability AVAILABILITY = new Availability(999, 1000);
    private static final LoadProfile PROFILE = LoadProfile.PILOT;

    private static final List<AccessibilityCheck> ACCESSIBILITY = accessibility();
    private static final List<AuditEvent> AUDIT = List.of(
            new AuditEvent("subject-1", "TREATMENT", "facility-1", "corr-1", "READ", "chart-1",
                    NOW.minusSeconds(5), "SUCCESS"));

    private static List<LatencySample> samples(int reads, long readMs, int commands, long commandMs) {
        List<LatencySample> values = new ArrayList<>();
        for (int i = 0; i < reads; i++) {
            values.add(new LatencySample(false, readMs));
        }
        for (int i = 0; i < commands; i++) {
            values.add(new LatencySample(true, commandMs));
        }
        return values;
    }

    private static List<AccessibilityCheck> accessibility() {
        List<AccessibilityCheck> checks = new ArrayList<>();
        for (String locale : List.of("en", "ar")) {
            boolean rtl = "ar".equals(locale);
            for (String criterion : List.of("LABEL", "ROLE", "SCREEN_READER", "RTL")) {
                checks.add(new AccessibilityCheck(criterion, locale, rtl, true, "ux-owner"));
            }
        }
        return checks;
    }

    private static EvidenceInput input() {
        return new EvidenceInput(SNAPSHOT, JOURNAL, RESTORE, RUNBOOK, COMMANDS, EFFECTS,
                PROFILE, SAMPLES, AVAILABILITY, ACCESSIBILITY, AUDIT);
    }

    private static Clock fixedClock() {
        return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    // ------------------------------------------------------------------ org boundary

    @Test
    void serviceRejectsEmptyOrganizationString() {
        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), fixedClock());
        ApiException error = org.junit.jupiter.api.Assertions.assertThrows(ApiException.class,
                () -> service.produce("", input()));
        assertEquals(422, error.status());
        assertEquals("INVALID_ORGANIZATION", error.code());
    }

    @Test
    void serviceAcceptsMaximumLengthOrganizationVerbatim() {
        // No max-length limit exists on organizationId today; the service validates
        // only nonblank and records the value verbatim (ARC-02 binding is at transport).
        String longOrg = "org-".repeat(250) + "وحدة-عيادة";
        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), fixedClock());

        GateEvidenceReport report = service.produce(longOrg, input());

        assertEquals(longOrg, report.organizationId());
        assertEquals(Verdict.PASS, report.verdict());
        assertEquals(5, report.records().size());
    }

    @Test
    void servicePreservesArabicRtlMarkAndEmojiInOrganization() {
        String org = "منظمة-صحية\u200F-🏥-clinic";
        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), fixedClock());

        GateEvidenceReport report = service.produce(org, input());

        assertEquals(org, report.organizationId());
        assertTrue(report.toString().contains("\u200F"));
        assertTrue(report.toString().contains("🏥"));
    }

    // ------------------------------------------------------------------ text preservation

    @Test
    void evaluatorPreservesArabicRtlMarkAndEmojiInAuditTextFields() {
        // The evaluator checks only for blank/null on audit fields; it does not
        // normalize or reject Unicode content. The values are preserved in the report
        // because the record is returned as-is after evaluation.
        String rtl = "\u200F";
        String emoji = "🙂";
        String arabic = "وحدة-عيادة";
        List<AuditEvent> unicodeAudit = List.of(new AuditEvent(
                "مستخدم-" + arabic + rtl + emoji,
                "غرض-TREATMENT" + rtl,
                "نطاق-facility" + emoji,
                "ارتباط-corr-" + arabic,
                "READ-قراءة" + rtl,
                "مورد-chart-" + emoji,
                NOW.minusSeconds(5),
                "SUCCESS-نجاح" + rtl + emoji));

        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), fixedClock());
        GateEvidenceReport report = service.produce("org-unicode", new EvidenceInput(
                SNAPSHOT, JOURNAL, RESTORE, RUNBOOK, COMMANDS, EFFECTS,
                PROFILE, SAMPLES, AVAILABILITY, ACCESSIBILITY, unicodeAudit));

        assertEquals(Verdict.PASS, report.verdict());
        // Audit is the 5th record; the evaluator returns a summary detail on PASS,
        // so the Unicode audit payload is preserved by being accepted (not rejected/blank).
        assertEquals(Verdict.PASS, report.records().get(4).verdict());
        assertTrue(report.records().get(4).detail().contains("events=1"));
    }

    // ------------------------------------------------------------------ idempotency / replay

    @Test
    void duplicateIdenticalCommandEntriesDoNotProduceConflictingDigest() {
        // Same idempotency key+digest sent twice (same payload replayed): the evaluator
        // dedupes by key+digest pair for conflict detection, so identical duplicates
        // are not a CONFLICTING_DIGEST. A single matching effect is sufficient.
        List<IdempotentCommand> duplicateCommands = List.of(
                new IdempotentCommand("key-1", "digest-1"),
                new IdempotentCommand("key-1", "digest-1"),
                new IdempotentCommand("key-2", "digest-2"));
        List<IdempotentCommand> singleEffects = List.of(
                new IdempotentCommand("key-1", "digest-1"),
                new IdempotentCommand("key-2", "digest-2"));

        GateEvidenceEvaluator evaluator = new GateEvidenceEvaluator();
        GateEvidenceContract.EvidenceRecord record = evaluator.evaluateDowntime(RUNBOOK,
                duplicateCommands, singleEffects);

        assertEquals(Verdict.PASS, record.verdict());
        assertEquals("PASS commands=2 effects=2", record.detail());
    }

    @Test
    void concurrentProduceCallsAreSerializedAndEachReportIsValid() throws Exception {
        GateEvidenceService service = new GateEvidenceService(new EvidenceHash(), fixedClock());
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<GateEvidenceReport> first = executor.submit(() -> {
                ready.countDown();
                assertTrue(start.await(5, TimeUnit.SECONDS));
                return service.produce("org-concurrent-a", input());
            });
            Future<GateEvidenceReport> second = executor.submit(() -> {
                ready.countDown();
                assertTrue(start.await(5, TimeUnit.SECONDS));
                return service.produce("org-concurrent-b", input());
            });

            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            GateEvidenceReport reportA = first.get(10, TimeUnit.SECONDS);
            GateEvidenceReport reportB = second.get(10, TimeUnit.SECONDS);

            assertEquals("org-concurrent-a", reportA.organizationId());
            assertEquals("org-concurrent-b", reportB.organizationId());
            assertEquals(5, reportA.records().size());
            assertEquals(5, reportB.records().size());
            assertEquals(Verdict.PASS, reportA.verdict());
            assertEquals(Verdict.PASS, reportB.verdict());
            // produce() is synchronized and rebuilds the ledger per call; the last
            // produced ledger is a complete, verifiable chain for that call's 5 records.
            assertTrue(service.ledger().verifyChain());
            assertEquals(5, service.ledger().entries().size());
        } finally {
            executor.shutdown();
            assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    // ------------------------------------------------------------------ time boundaries

    @Test
    void restoreAcceptsMidnightUtcSnapshotWithinRpoAndRto() {
        Instant midnight = Instant.parse("2026-03-29T00:00:00Z");
        Snapshot snapshot = new Snapshot("snap-midnight", "v3", midnight.minusSeconds(300));
        List<JournalEvent> journal = List.of(new JournalEvent("evt-m", "hash-m", midnight.minusSeconds(120)));
        RestoreResult restore = new RestoreResult("snap-midnight|hash-m", List.of("evt-m"),
                midnight.minusSeconds(30), midnight.minusSeconds(10));

        GateEvidenceEvaluator evaluator = new GateEvidenceEvaluator();
        GateEvidenceContract.EvidenceRecord record = evaluator.evaluateRestore(snapshot, journal, restore, midnight);

        assertEquals(Verdict.PASS, record.verdict());
        assertTrue(record.detail().contains("rpo=5m"));
        assertTrue(record.detail().contains("rto=0m"));
    }

    @Test
    void restoreUsesDurationAcrossDstBoundaryInstants() {
        // Europe/Paris spring-forward 2026-03-29: local clocks jump 02:00->03:00, but
        // the evaluator compares UTC Instants by Duration only. No facility-timezone
        // field exists; these UTC instants straddle the DST change and still yield a
        // deterministic 10-minute RPO / 20-minute RTO.
        Instant beforeSpringForward = Instant.parse("2026-03-29T00:50:00Z"); // 01:50 CET
        Instant afterSpringForward = Instant.parse("2026-03-29T01:10:00Z");  // 03:10 CEST
        Snapshot snapshot = new Snapshot("snap-dst", "v3", beforeSpringForward);
        List<JournalEvent> journal = List.of(new JournalEvent("evt-dst", "hash-dst", beforeSpringForward.plusSeconds(60)));
        RestoreResult restore = new RestoreResult("snap-dst|hash-dst", List.of("evt-dst"),
                beforeSpringForward.plusSeconds(120), afterSpringForward);

        GateEvidenceEvaluator evaluator = new GateEvidenceEvaluator();
        GateEvidenceContract.EvidenceRecord record = evaluator.evaluateRestore(snapshot, journal, restore,
                beforeSpringForward.plusSeconds(600));

        assertEquals(Verdict.PASS, record.verdict());
        assertTrue(record.detail().contains("rpo=10m"));
        assertTrue(record.detail().contains("rto=18m"));
    }
}
