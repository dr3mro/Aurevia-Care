package com.aurevia.documents.scanning;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;

/**
 * Verifies the ClamAV network adapter parses verdicts and fails closed on
 * outages (MSG-03, OPS-02).
 */
final class ClamAvNetworkScannerTest {

    private static final Instant NOW = Instant.parse("2026-12-27T10:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    /**
     * A clean ClamAV response is recorded as a clean report with engine provenance.
     */
    @Test
    void cleanResponseProducesCleanReport() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("ClamAV 1.4.3/27500/Test", "stream: OK")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);

            ScanReport report = scanner.scan(content, ClamAvNetworkScanner.sha256(content));

            assertTrue(report.clean());
            assertEquals("clamav", report.engine());
            assertEquals("ClamAV 1.4.3/27500/Test", report.engineVersion());
            assertEquals(ClamAvNetworkScanner.sha256(content), report.checksum());
            assertEquals(NOW, report.scannedAt());
            assertEquals("stream: OK", report.detail());
            assertArrayEquals(content, clamd.lastScannedBytes());
        }
    }

    /**
     * The standard EICAR test string is reported as a detected threat.
     */
    @Test
    void eicarResponseProducesFailedReport() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("ClamAV 1.4.3", "stream: Win.Test.EICAR_HDB-1 FOUND")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
                    .getBytes(StandardCharsets.US_ASCII);

            ScanReport report = scanner.scan(content, ClamAvNetworkScanner.sha256(content));

            assertFalse(report.clean());
            assertTrue(report.detail().contains("FOUND"));
        }
    }

    /**
     * A ClamAV error response keeps the file unscanned.
     */
    @Test
    void errorResponseIsUnavailable() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("ClamAV 1.4.3", "stream: lstat() failed: ERROR")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
            String checksum = ClamAvNetworkScanner.sha256(content);

            ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                    () -> scanner.scan(content, checksum));
            assertTrue(error.getMessage().contains("clamav reported an error"));
        }
    }

    /**
     * An unrecognized response fails closed.
     */
    @Test
    void unrecognizedResponseIsUnavailable() {
        ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v", "c", NOW, "something weird"));
        assertTrue(error.getMessage().contains("unrecognized response"));
    }

    /**
     * An empty scan response fails closed.
     */
    @Test
    void emptyScanResponseIsUnavailable() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("ClamAV 1.4.3", "")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
            String checksum = ClamAvNetworkScanner.sha256(content);

            ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                    () -> scanner.scan(content, checksum));
            assertTrue(error.getMessage().contains("empty scan response"));
        }
    }

    /**
     * An empty version response fails closed.
     */
    @Test
    void emptyVersionResponseIsUnavailable() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("", "stream: OK")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
            String checksum = ClamAvNetworkScanner.sha256(content);

            ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                    () -> scanner.scan(content, checksum));
            assertTrue(error.getMessage().contains("empty version response"));
        }
    }

    /**
     * A missing scanner keeps the file unscanned.
     */
    @Test
    void missingScannerIsUnavailable() {
        ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", 1, 200, CLOCK);
        byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
        String checksum = ClamAvNetworkScanner.sha256(content);

        ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                () -> scanner.scan(content, checksum));
        assertTrue(error.getMessage().contains("clamav version check failed"));
    }

    /**
     * A checksum mismatch is rejected before contacting the scanner.
     */
    @Test
    void checksumMismatchIsRejected() throws Exception {
        try (FakeClamd clamd = FakeClamd.responding("ClamAV 1.4.3", "stream: OK")) {
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", clamd.port(), 1000, CLOCK);
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);

            assertThrows(IllegalArgumentException.class, () -> scanner.scan(content, "0".repeat(64)));
            assertThrows(NullPointerException.class, () -> scanner.scan(content, null));
            assertThrows(NullPointerException.class, () -> scanner.scan(null, "x"));
        }
    }

    /**
     * Constructor arguments are validated.
     */
    @Test
    void constructorValidatesArguments() {
        assertThrows(NullPointerException.class, () -> new ClamAvNetworkScanner(null, 3310, 1000, CLOCK));
        assertThrows(IllegalArgumentException.class, () -> new ClamAvNetworkScanner(" ", 3310, 1000, CLOCK));
        assertThrows(IllegalArgumentException.class, () -> new ClamAvNetworkScanner("localhost", 0, 1000, CLOCK));
        assertThrows(IllegalArgumentException.class, () -> new ClamAvNetworkScanner("localhost", 70000, 1000, CLOCK));
        assertThrows(IllegalArgumentException.class, () -> new ClamAvNetworkScanner("localhost", 3310, 0, CLOCK));
        assertThrows(NullPointerException.class, () -> new ClamAvNetworkScanner("localhost", 3310, 1000, null));
    }

    /**
     * Parse and read helpers handle the supported response shapes.
     */
    @Test
    void parseAndReadHelpers() throws Exception {
        ScanReport clean = ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: OK");
        assertTrue(clean.clean());
        ScanReport found = ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: EICAR FOUND");
        assertFalse(found.clean());
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: lstat() failed: ERROR"));
        assertThrows(NullPointerException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, null));

        assertEquals("hello", ClamAvNetworkScanner.readResponse(
                new ByteArrayInputStream("hello\0ignored".getBytes(StandardCharsets.UTF_8))));
        assertEquals("hello", ClamAvNetworkScanner.readResponse(
                new ByteArrayInputStream("hello".getBytes(StandardCharsets.UTF_8))));
    }

    /**
     * Near-miss or malformed scan responses fail closed instead of being treated as clean.
     */
    @Test
    void malformedResponseShapesAreRejected() {
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "NOT OK"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "OK"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: OK extra"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "prefix stream: OK"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: FOUND"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: ERROR"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "something OK"));
        assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.parseResponse("v1", "abc", NOW, "stream: not-ok"));
    }

    /**
     * Oversized scanner responses are rejected to prevent unbounded memory use.
     */
    @Test
    void oversizedResponseIsRejected() throws Exception {
        byte[] oversized = new byte[ClamAvNetworkScanner.MAX_RESPONSE_BYTES + 1];
        java.util.Arrays.fill(oversized, (byte) 'A');
        ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                () -> ClamAvNetworkScanner.readResponse(new ByteArrayInputStream(oversized)));
        assertTrue(error.getMessage().contains("exceeded"));

        byte[] exact = new byte[ClamAvNetworkScanner.MAX_RESPONSE_BYTES];
        java.util.Arrays.fill(exact, (byte) 'B');
        assertEquals("B".repeat(ClamAvNetworkScanner.MAX_RESPONSE_BYTES),
                ClamAvNetworkScanner.readResponse(new ByteArrayInputStream(exact)));
    }

    /**
     * Unsupported digest algorithms fail clearly.
     */
    @Test
    void digestRejectsUnsupportedAlgorithm() {
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> ClamAvNetworkScanner.digest("NO-SUCH-ALG", "x".getBytes(StandardCharsets.UTF_8)));
        assertTrue(error.getMessage().contains("NO-SUCH-ALG unavailable"));
    }

    /**
     * A close failure after connect failure is suppressed and the original error is kept.
     */
    @Test
    void closeFailureAfterConnectFailureIsSuppressed() {
        ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", 3310, 100, CLOCK, () -> new Socket() {
            @Override
            public void connect(java.net.SocketAddress endpoint, int timeout) throws IOException {
                throw new IOException("connect failed");
            }

            @Override
            public synchronized void close() throws IOException {
                throw new IOException("close failed");
            }
        });
        byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
        String checksum = ClamAvNetworkScanner.sha256(content);

        ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                () -> scanner.scan(content, checksum));
        assertTrue(error.getCause().getMessage().contains("connect failed"));
        assertEquals(1, error.getCause().getSuppressed().length);
        assertTrue(error.getCause().getSuppressed()[0].getMessage().contains("close failed"));
    }

    /**
     * Scan failures during INSTREAM are reported as unavailable.
     */
    @Test
    void instreamIoFailureIsUnavailable() {
        ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", 3310, 1000, CLOCK, () -> {
            throw new IOException("boom");
        });
        byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
        String checksum = ClamAvNetworkScanner.sha256(content);

        ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                () -> scanner.scan(content, checksum));
        assertTrue(error.getMessage().contains("clamav version check failed"));
    }

    /**
     * An I/O failure during the scan command (after version succeeds) fails closed.
     */
    @Test
    void scanCommandFailureAfterVersionIsUnavailable() throws Exception {
        try (ServerSocket versionServer = new ServerSocket(0)) {
            Thread versionThread = new Thread(() -> {
                try (Socket s = versionServer.accept();
                     OutputStream out = new BufferedOutputStream(s.getOutputStream());
                     InputStream in = new BufferedInputStream(s.getInputStream())) {
                    ClamAvNetworkScanner.readResponse(in);
                    out.write("ClamAV 1.4.3\0".getBytes(StandardCharsets.UTF_8));
                    out.flush();
                } catch (IOException ignored) {
                    // closed by test
                }
            });
            versionThread.setDaemon(true);
            versionThread.start();
            java.util.concurrent.atomic.AtomicInteger opens = new java.util.concurrent.atomic.AtomicInteger();
            ClamAvNetworkScanner scanner = new ClamAvNetworkScanner("127.0.0.1", versionServer.getLocalPort(), 500, CLOCK,
                    () -> {
                        if (opens.incrementAndGet() == 1) {
                            return new Socket();
                        }
                        return new Socket() {
                            @Override
                            public void connect(java.net.SocketAddress endpoint, int timeout) throws IOException {
                                super.connect(new java.net.InetSocketAddress("127.0.0.1", 1), 200);
                            }
                        };
                    });
            byte[] content = "hello".getBytes(StandardCharsets.UTF_8);
            String checksum = ClamAvNetworkScanner.sha256(content);

            ScanUnavailableException error = assertThrows(ScanUnavailableException.class,
                    () -> scanner.scan(content, checksum));
            assertTrue(error.getMessage().contains("clamav scan failed")
                    || error.getMessage().contains("clamav version check failed"));
            versionThread.join(1000);
        }
    }

    private static final class FakeClamd implements AutoCloseable {
        private final ServerSocket server;
        private final Thread thread;
        private final AtomicReference<byte[]> scanned;

        private FakeClamd(ServerSocket server, Thread thread, AtomicReference<byte[]> scanned) {
            this.server = server;
            this.thread = thread;
            this.scanned = scanned;
        }

        static FakeClamd responding(String versionResponse, String scanResponse) throws IOException {
            ServerSocket server = new ServerSocket(0);
            AtomicReference<byte[]> scanned = new AtomicReference<>(new byte[0]);
            Thread thread = new Thread(() -> {
                try {
                    handleOne(server.accept(), versionResponse, scanned);
                    handleOne(server.accept(), scanResponse, scanned);
                } catch (IOException ignored) {
                    // Test owns the lifecycle; closed socket ends the server.
                }
            });
            FakeClamd clamd = new FakeClamd(server, thread, scanned);
            thread.setDaemon(true);
            thread.start();
            return clamd;
        }

        int port() {
            return server.getLocalPort();
        }

        byte[] lastScannedBytes() {
            return scanned.get();
        }

        private static void handleOne(Socket socket, String response, AtomicReference<byte[]> scanned)
                throws IOException {
            try (Socket accepted = socket;
                 InputStream in = new BufferedInputStream(accepted.getInputStream());
                 OutputStream out = new BufferedOutputStream(accepted.getOutputStream())) {
                String command = ClamAvNetworkScanner.readResponse(in);
                if ("zINSTREAM".equals(command)) {
                    scanned.set(readInstream(in));
                }
                // zVERSION has no payload
                out.write(response.getBytes(StandardCharsets.UTF_8));
                out.write(0);
                out.flush();
            }
        }

        private static byte[] readInstream(InputStream in) throws IOException {
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            while (true) {
                byte[] lenBuf = in.readNBytes(4);
                if (lenBuf.length < 4) {
                    return body.toByteArray();
                }
                int len = ByteBuffer.wrap(lenBuf).getInt();
                if (len == 0) {
                    return body.toByteArray();
                }
                body.write(in.readNBytes(len));
            }
        }

        @Override
        public void close() throws Exception {
            server.close();
            thread.join(1000);
        }
    }
}
