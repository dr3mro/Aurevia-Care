package com.aurevia.api.contract;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.contract.IdempotencyLedger.Decision;
import com.aurevia.api.contract.IdempotencyLedger.Scope;

/**
 * PostgreSQL replay ledger for keyed write commands (ARC-03, ARC-04).
 *
 * <p>V66 owns the tenant-scoped {@code idempotency_record} table. Keys are
 * owned by the active tenant, the authenticated caller and the matched command,
 * so a caller can reuse one key on two routes independently. Every statement
 * names the active organization and runs inside the tenant-guarded transaction
 * that binds {@code app.current_org}, so forced row-level security is the second
 * isolation boundary. A first call claims the key before the handler runs by
 * inserting a short-lived claim row; a concurrent or in-flight duplicate with
 * the same digest conflicts. A successful response completes the claim by
 * replacing it with the frozen response; a failed attempt releases the claim so
 * a corrected retry can proceed. Expired rows (claims or completed responses)
 * are purged on keyed reads and expired claims can be reclaimed. Writes use
 * SELECT/INSERT/DELETE only (V66 revokes UPDATE) and
 * {@code ON CONFLICT DO NOTHING} so a race never overwrites a committed row.
 * Only a SHA-256 request digest and the response of a successful call are
 * stored: no token, header or raw request body is retained, and the value is
 * never written to a log.</p>
 */
@Repository
public class JdbcIdempotencyLedger implements IdempotencyResponseStore {

    /** Bounded retention of a completed replay response; dedup state is not clinical business state. */
    static final Duration TTL = Duration.ofMinutes(30);

    /** Short claim lifetime so an abandoned in-flight claim can be reclaimed after expiry. */
    static final Duration CLAIM_TTL = Duration.ofMinutes(2);

    /**
     * Distinguishes an in-flight claim row from a completed frozen response body.
     *
     * <p>A JSON string (not an object) so the PostgreSQL jsonb text
     * representation is stable across formatting and can be compared by value.</p>
     */
    static final String CLAIM_BODY = "\"__aurevia_idempotency_claim__\"";

    /** Status stored with an in-flight claim row; never exposed as a replayed response. */
    static final int CLAIM_STATUS_CODE = 202;

    private static final String SELECT = """
            SELECT request_hash, status_code, response_body::text AS response_body
            FROM public.idempotency_record
            WHERE organization_id = CAST(:organizationId AS uuid)
              AND subject = :subject AND command = :command AND key = :key
              AND expires_at > CAST(:now AS timestamptz)
            """;

    private static final String PURGE_EXPIRED = """
            DELETE FROM public.idempotency_record
            WHERE organization_id = CAST(:organizationId AS uuid)
              AND expires_at <= CAST(:now AS timestamptz)
            """;

    private static final String DELETE_CLAIM = """
            DELETE FROM public.idempotency_record
            WHERE organization_id = CAST(:organizationId AS uuid)
              AND subject = :subject AND command = :command AND key = :key
              AND request_hash = :requestHash
              AND response_body = CAST(:claimBody AS jsonb)
            """;

    private static final String INSERT = """
            INSERT INTO public.idempotency_record
                (organization_id, subject, command, key, request_hash, status_code,
                 response_body, created_at, expires_at)
            VALUES (CAST(:organizationId AS uuid), :subject, :command, :key, :requestHash, :statusCode,
                    CAST(:body AS jsonb), CAST(:createdAt AS timestamptz), CAST(:expiresAt AS timestamptz))
            ON CONFLICT (organization_id, subject, command, key) DO NOTHING
            """;

    private final LedgerStore collaborators;

    /**
     * Create the JDBC replay ledger.
     *
     * @param jdbc shared named-parameter JDBC template
     * @param transactions tenant-guarded transaction template
     * @param clock source of the bounded expiry instant, fixed in deterministic tests
     */
    public JdbcIdempotencyLedger(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions, Clock clock) {
        this.collaborators = new LedgerStore(jdbc, transactions, clock);
    }

    @Override
    public ResponseResolution evaluate(Scope scope, IdempotencyKey key, RequestDigest digest) {
        return collaborators.transactions.execute(status -> {
            var now = collaborators.clock.instant();
            Timestamp nowTs = Timestamp.from(now);
            // Bounded retention: purge expired rows for this tenant on every
            // keyed read, including keys that were never retried.
            collaborators.jdbc.update(PURGE_EXPIRED, new MapSqlParameterSource()
                    .addValue("organizationId", scope.organizationId())
                    .addValue("now", nowTs));
            List<Row> rows = selectActive(scope, key, nowTs);
            if (rows.isEmpty()) {
                return claim(scope, key, digest, now);
            }
            Row stored = rows.get(0);
            if (!stored.hash().equals(digest.hex())) {
                return new ResponseResolution(Decision.CONFLICT, null);
            }
            if (isClaim(stored)) {
                // An in-flight claim (same digest, not expired) conflicts so a
                // concurrent retry cannot run the handler a second time.
                return new ResponseResolution(Decision.CONFLICT, null);
            }
            return new ResponseResolution(Decision.REPLAY,
                    new StoredResponse(stored.statusCode(), stored.body()));
        });
    }

    @Override
    public void store(Scope scope, IdempotencyKey key, RequestDigest digest, StoredResponse response) {
        collaborators.transactions.execute(status -> {
            var now = collaborators.clock.instant();
            // Complete the claim: remove only this in-progress claim row, then
            // freeze the completed response. DELETE+INSERT keeps the operation
            // compatible with V66 (UPDATE is revoked). ON CONFLICT DO NOTHING
            // means a losing race never overwrites a committed response.
            collaborators.jdbc.update(DELETE_CLAIM, parameters(scope, key)
                    .addValue("requestHash", digest.hex())
                    .addValue("claimBody", CLAIM_BODY));
            collaborators.jdbc.update(INSERT, parameters(scope, key)
                    .addValue("requestHash", digest.hex())
                    .addValue("statusCode", response.statusCode())
                    .addValue("body", response.body())
                    .addValue("createdAt", Timestamp.from(now))
                    .addValue("expiresAt", Timestamp.from(now.plus(TTL))));
            return null;
        });
    }

    @Override
    public void release(Scope scope, IdempotencyKey key, RequestDigest digest) {
        collaborators.transactions.execute(status -> {
            // Release only this in-progress claim so a corrected retry can proceed.
            // A completed response is never deleted because its body is not the claim marker.
            collaborators.jdbc.update(DELETE_CLAIM, parameters(scope, key)
                    .addValue("requestHash", digest.hex())
                    .addValue("claimBody", CLAIM_BODY));
            return null;
        });
    }

    /**
     * Insert an in-flight claim row. When a concurrent insert wins the race, the
     * loser re-selects and resolves the existing row instead of overwriting it.
     *
     * @param scope tenant, caller and command that own the key
     * @param key the validated idempotency key
     * @param digest server-computed digest of the canonical request
     * @param now current instant used for created/expiry timestamps
     * @return PROCEED when the claim was inserted, otherwise the raced row's decision
     */
    private ResponseResolution claim(Scope scope, IdempotencyKey key, RequestDigest digest, java.time.Instant now) {
        int inserted = collaborators.jdbc.update(INSERT, parameters(scope, key)
                .addValue("requestHash", digest.hex())
                .addValue("statusCode", CLAIM_STATUS_CODE)
                .addValue("body", CLAIM_BODY)
                .addValue("createdAt", Timestamp.from(now))
                .addValue("expiresAt", Timestamp.from(now.plus(CLAIM_TTL))));
        if (inserted == 1) {
            return new ResponseResolution(Decision.PROCEED, null);
        }
        return resolveAfterRace(scope, key, digest, now);
    }

    /**
     * Re-select after a lost claim-insert race and decide from the winning row.
     *
     * @param scope tenant, caller and command that own the key
     * @param key the validated idempotency key
     * @param digest server-computed digest of the canonical request
     * @param now current instant used for the active-row filter
     * @return CONFLICT for an in-flight/foreign digest row, REPLAY for a completed same-digest row
     */
    private ResponseResolution resolveAfterRace(Scope scope, IdempotencyKey key, RequestDigest digest,
                                                java.time.Instant now) {
        List<Row> rows = selectActive(scope, key, Timestamp.from(now));
        if (rows.isEmpty()) {
            // The winner released or expired between the lost insert and this read;
            // treat as conflict so the caller retries through the normal path.
            return new ResponseResolution(Decision.CONFLICT, null);
        }
        Row stored = rows.get(0);
        if (!stored.hash().equals(digest.hex())) {
            return new ResponseResolution(Decision.CONFLICT, null);
        }
        if (isClaim(stored)) {
            return new ResponseResolution(Decision.CONFLICT, null);
        }
        return new ResponseResolution(Decision.REPLAY,
                new StoredResponse(stored.statusCode(), stored.body()));
    }

    /**
     * Read the active (not expired) row for a key, if any.
     *
     * @param scope tenant, caller and command that own the key
     * @param key the validated idempotency key
     * @param now lower bound for active rows
     * @return zero or one row; the primary key prevents duplicates
     */
    private List<Row> selectActive(Scope scope, IdempotencyKey key, Timestamp now) {
        return collaborators.jdbc.query(SELECT, parameters(scope, key).addValue("now", now),
                (result, index) -> new Row(result.getString("request_hash"),
                        result.getInt("status_code"), result.getString("response_body")));
    }

    /**
     * Identify an in-flight claim row by its reserved marker body.
     *
     * @param row a row returned by the active-row query
     * @return {@code true} when the row is an uncompleted claim
     */
    private static boolean isClaim(Row row) {
        return CLAIM_BODY.equals(row.body());
    }

    private static MapSqlParameterSource parameters(Scope scope, IdempotencyKey key) {
        return new MapSqlParameterSource()
                .addValue("organizationId", scope.organizationId())
                .addValue("subject", scope.subject())
                .addValue("command", scope.command())
                .addValue("key", key.value());
    }

    /** One stored row mapped from the ledger; only non-sensitive fields are read. */
    record Row(String hash, int statusCode, String body) {
    }

    /** Bundles the framework collaborators behind one immutable dependency. */
    static final class LedgerStore {

        final NamedParameterJdbcTemplate jdbc;
        final TransactionTemplate transactions;
        final Clock clock;

        LedgerStore(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions, Clock clock) {
            this.jdbc = jdbc;
            this.transactions = transactions;
            this.clock = clock;
        }
    }
}
