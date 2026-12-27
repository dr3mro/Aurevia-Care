package com.aurevia.documents.scanning;

import java.util.Objects;
import java.util.Optional;

import com.aurevia.documents.DocumentContract.Actor;
import com.aurevia.documents.DocumentContract.Artifact;
import com.aurevia.documents.DocumentContract.ScanRequest;
import com.aurevia.documents.QuarantineService;

/**
 * Background job that scans quarantined bytes and records the scanner verdict
 * (MSG-03, ARC-06, OPS-02).
 *
 * <p>The job examines the actual quarantined bytes with a {@link com.aurevia.documents.scanning.MalwareScanner}
 * and records the outcome only through a scanner identity. It never accepts a
 * caller-supplied verdict. A missing or timed-out scanner leaves the artifact in
 * quarantine by recording nothing. If the bytes no longer match the artifact
 * checksum, the job refuses to record a verdict so a replaced file cannot be
 * marked clean or failed based on different content.</p>
 */
public final class QuarantineScanJob {

    private final QuarantineService quarantine;
    private final MalwareScanner scanner;

    /**
     * Creates the scan job.
     *
     * @param quarantine quarantine service that enforces scanner authorization and state transitions
     * @param scanner    malware scanner port used to examine bytes
     */
    public QuarantineScanJob(QuarantineService quarantine, MalwareScanner scanner) {
        this.quarantine = Objects.requireNonNull(quarantine, "quarantine");
        this.scanner = Objects.requireNonNull(scanner, "scanner");
    }

    /**
     * Scans quarantined bytes and records the verdict when the scanner is available.
     *
     * <p>On {@link com.aurevia.documents.scanning.ScanUnavailableException} the method returns
     * {@link java.util.Optional#empty()} and records nothing, leaving the artifact in
     * quarantine. When a verdict is produced, the job records it as the supplied
     * scanner identity and includes engine, version, checksum and scan time in the
     * audit detail.</p>
     *
     * @param scannerActor     scanner identity; must carry the {@code security_scanner} role
     * @param artifact         quarantined artifact metadata read by the caller
     * @param quarantinedBytes bytes read from quarantine for that artifact
     * @param expectedVersion  artifact version expected when recording the verdict
     * @return the scan report when a verdict was recorded, or empty when the scanner was unavailable
     * @throws IllegalArgumentException when the bytes do not match the artifact checksum
     * @throws RuntimeException         when verdict recording is rejected by the domain service
     */
    public Optional<ScanReport> scan(Actor scannerActor, Artifact artifact, byte[] quarantinedBytes,
                                     int expectedVersion) {
        Objects.requireNonNull(scannerActor, "scannerActor");
        Objects.requireNonNull(artifact, "artifact");
        Objects.requireNonNull(quarantinedBytes, "quarantinedBytes");
        String actualChecksum = ClamAvNetworkScanner.sha256(quarantinedBytes);
        if (!actualChecksum.equals(artifact.checksum())) {
            throw new IllegalArgumentException("quarantined bytes do not match artifact checksum");
        }
        final ScanReport report;
        try {
            report = scanner.scan(quarantinedBytes, artifact.checksum());
        } catch (ScanUnavailableException e) {
            return Optional.empty();
        }
        if (!report.checksum().equals(artifact.checksum())) {
            throw new IllegalStateException("scan report checksum does not match artifact checksum");
        }
        String verdict = report.clean() ? "clean" : "failed";
        String detail = detail(report);
        quarantine.scan(scannerActor, artifact.id(), new ScanRequest(verdict, detail), expectedVersion);
        return Optional.of(report);
    }

    static String detail(ScanReport report) {
        String value = "engine=" + report.engine()
                + " version=" + report.engineVersion()
                + " checksum=" + report.checksum()
                + " scannedAt=" + report.scannedAt()
                + (report.detail().isEmpty() ? "" : " result=" + report.detail());
        return value.length() > 200 ? value.substring(0, 200) : value;
    }
}
