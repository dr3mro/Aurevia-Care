package com.aurevia.api.contract;

/**
 * Durable replay cache for protected write endpoints (ARC-03, ARC-04).
 *
 * <p>A key is owned by the active tenant, the authenticated caller and a stable
 * command name. A first call claims the key before execution; an in-flight
 * duplicate with the same digest conflicts and a duplicate with a different
 * digest conflicts. The first successful response is frozen for a bounded
 * window; a retry with the same canonical request replays it without invoking
 * the handler again. A failed attempt releases the claim so a corrected retry
 * can proceed. This is a deduplication cache, not durable clinical business
 * uniqueness.</p>
 */
public interface IdempotencyResponseStore {

    /**
     * Evaluate a keyed request and claim the key when it may proceed.
     *
     * <p>A missing key is claimed before returning {@code PROCEED}; a concurrent
     * or in-flight claim conflicts, a completed same-digest row replays, and a
     * different digest conflicts.</p>
     *
     * @param scope tenant, authenticated caller and command that own the key
     * @param key the validated request key
     * @param digest server-computed digest of the canonical request
     * @return the decision and, for a replay, the frozen response
     */
    ResponseResolution evaluate(IdempotencyLedger.Scope scope, IdempotencyKey key, RequestDigest digest);

    /**
     * Freeze the first successful response under a key. A losing concurrent
     * insert is ignored so the earliest committed response always wins.
     *
     * @param scope tenant, authenticated caller and command that own the key
     * @param key the validated request key
     * @param digest digest of the request that produced the response
     * @param response the captured first response
     */
    void store(IdempotencyLedger.Scope scope, IdempotencyKey key, RequestDigest digest, StoredResponse response);

    /**
     * Release a claimed key when the first attempt did not produce a frozen
     * response, so a corrected retry can proceed. Stores that do not claim in
     * {@link com.aurevia.api.contract.IdempotencyResponseStore#evaluate(IdempotencyLedger.Scope, IdempotencyKey, RequestDigest)}
     * may keep the no-op default.
     *
     * @param scope tenant, authenticated caller and command that own the key
     * @param key the validated request key
     * @param digest digest of the request that claimed the key
     */
    default void release(IdempotencyLedger.Scope scope, IdempotencyKey key, RequestDigest digest) {
        // No-op: a store that does not claim before execution has nothing to release.
    }
}
