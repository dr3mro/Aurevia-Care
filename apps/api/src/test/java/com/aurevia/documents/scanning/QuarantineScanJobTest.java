package com.aurevia.documents.scanning;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.documents.DocumentActions;
import com.aurevia.documents.DocumentContract.Actor;
import com.aurevia.documents.DocumentContract.Artifact;
import com.aurevia.documents.DocumentContract.ArtifactState;
import com.aurevia.documents.DocumentContract.DocumentAuthorization;
import com.aurevia.documents.DocumentContract.EventType;
import com.aurevia.documents.DocumentContract.MediaType;
import com.aurevia.documents.DocumentContract.ScanVerdict;
import com.aurevia.documents.DocumentContract.UploadRequest;
import com.aurevia.documents.DocumentGuard;
import com.aurevia.documents.DocumentStore;
import com.aurevia.documents.InMemoryDocumentStore;
import com.aurevia.documents.QuarantineService;
/**
 * Verifies the background quarantine scan job records only real scanner verdicts
 * (MSG-03, ARC-06, OPS-02).
 */
final class QuarantineScanJobTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "22222222-2222-2222-2222-222222222222";
    private static final String CONTEXT = "33333333-3333-3333-3333-333333333333";
    private static final Instant NOW = Instant.parse("2026-12-27T10:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    /**
     * The standard EICAR test string is detected and recorded as a failed scan by
     * the scanner identity.
     */
    @Test
    void eicarTestStringIsDetectedAndRecordedAsFailed() {
        Fixture fixture = new Fixture();
        byte[] payload = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
                .getBytes(StandardCharsets.US_ASCII);
        Artifact quarantined = fixture.upload(payload);

        Optional<ScanReport> report = fixture.job.scan(fixture.scanner, quarantined, payload,
                quarantined.version());

        assertTrue(report.isPresent());
        assertFalse(report.get().clean());
        assertEquals("deterministic-test-scanner", report.get().engine());
        assertEquals("test-1", report.get().engineVersion());
        assertEquals(quarantined.checksum(), report.get().checksum());
        assertEquals(NOW, report.get().scannedAt());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.FAILED, stored.state());
        assertEquals(ScanVerdict.FAILED, stored.verdict());
        assertTrue(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.SCAN_FAILED
                        && event.actorSubject().equals("scanner-a")
                        && event.detail().contains("engine=deterministic-test-scanner")
                        && event.detail().contains("version=test-1")
                        && event.detail().contains("checksum=" + quarantined.checksum())
                        && event.detail().contains("scannedAt=" + NOW)));
    }

    /**
     * A clean scan records a clean verdict with engine provenance.
     */
    @Test
    void cleanScanRecordsVerdictAndProvenance() {
        Fixture fixture = new Fixture();
        byte[] payload = "clean-pdf-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(payload);
        fixture.scannerAdapter.allow(quarantined.checksum());

        Optional<ScanReport> report = fixture.job.scan(fixture.scanner, quarantined, payload,
                quarantined.version());

        assertTrue(report.isPresent());
        assertTrue(report.get().clean());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.CLEAN, stored.state());
        assertEquals(ScanVerdict.CLEAN, stored.verdict());
        assertTrue(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.SCAN_CLEAN
                        && event.detail().contains("engine=deterministic-test-scanner")
                        && event.detail().contains("scannedAt=" + NOW)));
    }

    /**
     * A scanner outage leaves the artifact in quarantine with no recorded verdict.
     */
    @Test
    void scannerOutageKeepsArtifactInQuarantine() {
        Fixture fixture = new Fixture();
        byte[] payload = "clean-pdf-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(payload);
        fixture.scannerAdapter.setUnavailable("connection timed out");

        Optional<ScanReport> report = fixture.job.scan(fixture.scanner, quarantined, payload,
                quarantined.version());

        assertTrue(report.isEmpty());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.QUARANTINED, stored.state());
        assertEquals(ScanVerdict.PENDING, stored.verdict());
        assertFalse(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.SCAN_CLEAN
                        || event.eventType() == EventType.SCAN_FAILED));
    }

    /**
     * A file replaced after its scan is not recorded because the bytes no longer
     * match the quarantined artifact checksum.
     */
    @Test
    void replacedFileAfterScanIsNotRecorded() {
        Fixture fixture = new Fixture();
        byte[] original = "original-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(original);
        byte[] replaced = "replaced-content".getBytes(StandardCharsets.UTF_8);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> fixture.job.scan(fixture.scanner, quarantined, replaced, quarantined.version()));

        assertEquals("quarantined bytes do not match artifact checksum", error.getMessage());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.QUARANTINED, stored.state());
        assertEquals(ScanVerdict.PENDING, stored.verdict());
        assertFalse(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.SCAN_CLEAN
                        || event.eventType() == EventType.SCAN_FAILED));
    }

    /**
     * A staff user cannot record a scan verdict; only the scanner identity may.
     */
    @Test
    void staffUserCallingScanIsDenied() {
        Fixture fixture = new Fixture();
        byte[] payload = "clean-pdf-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(payload);
        // Configure a clean verdict so the scanner produces a report and the job
        // attempts to record it; authorization must still deny the staff actor.
        fixture.scannerAdapter.allow(quarantined.checksum());
        Actor staff = Actor.staff(ORG, "staff-a", "clinical_assistant");

        ApiException denied = assertThrows(ApiException.class,
                () -> fixture.job.scan(staff, quarantined, payload, quarantined.version()));

        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.QUARANTINED, stored.state());
        assertEquals(ScanVerdict.PENDING, stored.verdict());
        assertTrue(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.ACCESS_DENIED
                        && event.actorSubject().equals("staff-a")));
        // Explicit action-level proof: staff role is not granted SCAN.
        assertFalse(DocumentActions.allows(DocumentActions.Action.SCAN, "clinical_assistant"));
        assertTrue(DocumentActions.allows(DocumentActions.Action.SCAN, "security_scanner"));
    }

    /**
     * A scanner report with a mismatched checksum is rejected before recording.
     */
    @Test
    void mismatchedReportChecksumIsRejected() {
        Fixture fixture = new Fixture();
        byte[] payload = "clean-pdf-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(payload);
        MalwareScanner lyingScanner = (content, expectedChecksum) -> new ScanReport(
                "bad", "1", "0".repeat(64), true, NOW, "ok");
        QuarantineScanJob job = new QuarantineScanJob(fixture.quarantine, lyingScanner);

        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> job.scan(fixture.scanner, quarantined, payload, quarantined.version()));

        assertEquals("scan report checksum does not match artifact checksum", error.getMessage());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.QUARANTINED, stored.state());
    }

    /**
     * A scanner from another organization cannot record a verdict for an artifact
     * it does not own (tenant isolation, ARC-06).
     */
    @Test
    void crossTenantScannerIsDenied() {
        Fixture fixture = new Fixture();
        byte[] payload = "clean-pdf-content".getBytes(StandardCharsets.UTF_8);
        Artifact quarantined = fixture.upload(payload);
        fixture.scannerAdapter.allow(quarantined.checksum());
        Actor otherOrgScanner = Actor.staff("99999999-9999-9999-9999-999999999999", "scanner-b", "security_scanner");

        ApiException denied = assertThrows(ApiException.class,
                () -> fixture.job.scan(otherOrgScanner, quarantined, payload, quarantined.version()));

        assertEquals(404, denied.status());
        assertEquals("NOT_FOUND", denied.code());
        Artifact stored = fixture.store.artifact(ORG, quarantined.id()).orElseThrow();
        assertEquals(ArtifactState.QUARANTINED, stored.state());
        assertEquals(ScanVerdict.PENDING, stored.verdict());
        assertFalse(fixture.store.events(ORG).stream()
                .anyMatch(event -> event.eventType() == EventType.SCAN_CLEAN
                        || event.eventType() == EventType.SCAN_FAILED));
    }

    /**
     * Audit detail includes engine provenance and is bounded.
     */
    @Test
    void detailFormatsAndBounds() {
        ScanReport shortReport = new ScanReport("engine", "v1", "abc", true, NOW, "");
        String shortDetail = QuarantineScanJob.detail(shortReport);
        assertTrue(shortDetail.contains("engine=engine"));
        assertTrue(shortDetail.contains("version=v1"));
        assertTrue(shortDetail.contains("checksum=abc"));
        assertFalse(shortDetail.contains("result="));

        ScanReport longReport = new ScanReport("engine", "v1", "abc", false, NOW, "x".repeat(300));
        String longDetail = QuarantineScanJob.detail(longReport);
        assertEquals(200, longDetail.length());
    }

    private static final class Fixture {
        private final InMemoryDocumentStore store = new InMemoryDocumentStore();
        private final DocumentGuard guard = new DocumentGuard(store, CLOCK);
        private final QuarantineService quarantine = new QuarantineService(store, guard, CLOCK);
        private final DeterministicMalwareScanner scannerAdapter = new DeterministicMalwareScanner(CLOCK);
        private final QuarantineScanJob job = new QuarantineScanJob(quarantine, scannerAdapter);
        private final Actor uploader = Actor.patient(ORG, "patient-a", PATIENT);
        private final Actor scanner = Actor.staff(ORG, "scanner-a", "security_scanner");

        private Fixture() {
            store.putAuthorization(new DocumentAuthorization(ORG, CONTEXT, PATIENT, true));
        }

        private Artifact upload(byte[] payload) {
            return quarantine.upload(uploader,
                    new UploadRequest(CONTEXT, "report.pdf", "application/pdf",
                            "25504446", payload.length, ClamAvNetworkScanner.sha256(payload)));
        }
    }
}
