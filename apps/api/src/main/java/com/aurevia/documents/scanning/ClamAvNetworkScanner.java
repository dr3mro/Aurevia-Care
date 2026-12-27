package com.aurevia.documents.scanning;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Objects;

/**
 * ClamAV daemon adapter that scans bytes over the INSTREAM network protocol
 * (MSG-03, OPS-02).
 *
 * <p>The adapter sends the quarantined bytes to a ClamAV daemon and reads the
 * engine verdict. It never asks a caller what the verdict is. A connection,
 * timeout or protocol failure becomes {@link com.aurevia.documents.scanning.ScanUnavailableException} so the
 * caller keeps the file in quarantine instead of treating the failure as clean.
 * The checksum is computed from the bytes that were actually sent and is
 * recorded in the {@link com.aurevia.documents.scanning.ScanReport}.</p>
 */
public final class ClamAvNetworkScanner implements MalwareScanner {

    /** Default ClamAV daemon port. */
    public static final int DEFAULT_PORT = 3310;

    private static final String ENGINE = "clamav";
    private static final int MAX_CHUNK = 8192;

    private final String host;
    private final int port;
    private final int timeoutMillis;
    private final Clock clock;
    private final SocketFactory sockets;

    /**
     * Creates a scanner for a ClamAV daemon.
     *
     * @param host          daemon host name or address
     * @param port          daemon TCP port
     * @param timeoutMillis connect/read timeout in milliseconds
     * @param clock         source of scan completion time
     */
    public ClamAvNetworkScanner(String host, int port, int timeoutMillis, Clock clock) {
        this(host, port, timeoutMillis, clock, Socket::new);
    }

    ClamAvNetworkScanner(String host, int port, int timeoutMillis, Clock clock, SocketFactory sockets) {
        this.host = Objects.requireNonNull(host, "host").trim();
        if (this.host.isEmpty()) {
            throw new IllegalArgumentException("host must not be blank");
        }
        if (port < 1 || port > 65535) {
            throw new IllegalArgumentException("port must be between 1 and 65535");
        }
        if (timeoutMillis < 1) {
            throw new IllegalArgumentException("timeoutMillis must be positive");
        }
        this.port = port;
        this.timeoutMillis = timeoutMillis;
        this.clock = Objects.requireNonNull(clock, "clock");
        this.sockets = Objects.requireNonNull(sockets, "sockets");
    }

    /**
     * Scans bytes with ClamAV and returns a report carrying engine provenance.
     *
     * @param content          quarantined payload bytes to examine
     * @param expectedChecksum SHA-256 checksum the caller expects for the bytes
     * @return the scan report
     * @throws ScanUnavailableException when the daemon is missing, times out or returns an invalid response
     * @throws IllegalArgumentException when the bytes do not match the expected checksum
     */
    @Override
    public ScanReport scan(byte[] content, String expectedChecksum) {
        Objects.requireNonNull(content, "content");
        String actualChecksum = sha256(content);
        String normalizedExpected = Objects.requireNonNull(expectedChecksum, "expectedChecksum").trim();
        if (!actualChecksum.equals(normalizedExpected)) {
            throw new IllegalArgumentException("content checksum does not match expectedChecksum");
        }
        String version = readVersion();
        String response = scanInstream(content);
        Instant scannedAt = clock.instant();
        return parseResponse(version, actualChecksum, scannedAt, response);
    }

    private String readVersion() {
        try (Socket socket = openSocket();
             OutputStream out = new BufferedOutputStream(socket.getOutputStream());
             InputStream in = new BufferedInputStream(socket.getInputStream())) {
            out.write("zVERSION\0".getBytes(StandardCharsets.UTF_8));
            out.flush();
            String response = readResponse(in);
            if (response.isEmpty()) {
                throw new ScanUnavailableException("clamav returned an empty version response");
            }
            return response;
        } catch (ScanUnavailableException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new ScanUnavailableException("clamav version check failed: " + e.getClass().getSimpleName(), e);
        }
    }

    private String scanInstream(byte[] content) {
        try (Socket socket = openSocket();
             OutputStream out = new BufferedOutputStream(socket.getOutputStream());
             InputStream in = new BufferedInputStream(socket.getInputStream())) {
            out.write("zINSTREAM\0".getBytes(StandardCharsets.UTF_8));
            int offset = 0;
            while (offset < content.length) {
                int length = Math.min(MAX_CHUNK, content.length - offset);
                out.write(ByteBuffer.allocate(4).putInt(length).array());
                out.write(content, offset, length);
                offset += length;
            }
            out.write(new byte[] {0, 0, 0, 0});
            out.flush();
            String response = readResponse(in);
            if (response.isEmpty()) {
                throw new ScanUnavailableException("clamav returned an empty scan response");
            }
            return response;
        } catch (ScanUnavailableException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new ScanUnavailableException("clamav scan failed: " + e.getClass().getSimpleName(), e);
        }
    }

    private Socket openSocket() throws IOException {
        Socket socket = sockets.open();
        try {
            socket.connect(new InetSocketAddress(host, port), timeoutMillis);
            socket.setSoTimeout(timeoutMillis);
            return socket;
        } catch (IOException | RuntimeException e) {
            try {
                socket.close();
            } catch (IOException suppressed) {
                e.addSuppressed(suppressed);
            }
            throw e;
        }
    }

    static ScanReport parseResponse(String version, String checksum, Instant scannedAt, String response) {
        String normalized = Objects.requireNonNull(response, "response").trim();
        if ("stream: OK".equals(normalized)) {
            return new ScanReport(ENGINE, version, checksum, true, scannedAt, normalized);
        }
        if (normalized.startsWith("stream: ") && normalized.endsWith(" FOUND")
                && normalized.length() > "stream:  FOUND".length()) {
            return new ScanReport(ENGINE, version, checksum, false, scannedAt, normalized);
        }
        if (normalized.startsWith("stream: ") && normalized.endsWith(" ERROR")
                && normalized.length() > "stream:  ERROR".length()) {
            throw new ScanUnavailableException("clamav reported an error: " + normalized);
        }
        throw new ScanUnavailableException("clamav returned an unrecognized response: " + normalized);
    }

    static final int MAX_RESPONSE_BYTES = 4096;

    static String readResponse(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        int value;
        while ((value = in.read()) != -1) {
            if (value == 0) {
                break;
            }
            if (buffer.size() >= MAX_RESPONSE_BYTES) {
                throw new ScanUnavailableException("clamav response exceeded " + MAX_RESPONSE_BYTES + " bytes");
            }
            buffer.write(value);
        }
        if (buffer.size() == 0) {
            return "";
        }
        return buffer.toString(StandardCharsets.UTF_8).trim();
    }

    static String sha256(byte[] content) {
        return digest("SHA-256", content);
    }

    static String digest(String algorithm, byte[] content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance(algorithm).digest(content));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(algorithm + " unavailable", e);
        }
    }

    /**
     * Factory for sockets so tests can supply an in-process server socket.
     */
    @FunctionalInterface
    interface SocketFactory {
        /**
         * Opens an unconnected socket.
         *
         * @return a new socket
         * @throws IOException when the socket cannot be created
         */
        Socket open() throws IOException;
    }
}
