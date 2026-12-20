package com.aurevia.configuration;

import java.util.List;

/**
 * Immutable version history of one configuration key in the active organization.
 *
 * <p>The history preserves the append-only version trail as visible to the active tenant so
 * callers can review drafts and approvals without mutating stored state.</p>
 *
 * @param key     tenant-local configuration key whose versions are returned
 * @param entries versions in ascending version order with their approval facts
 */
public record ConfigHistory(String key, List<ConfigEntry> entries) {

    /**
     * Freeze the history list so callers cannot mutate an append-only trail in memory.
     *
     * @param key     tenant-local configuration key whose versions are returned
     * @param entries versions to freeze
     * @throws NullPointerException when {@code entries} is null or contains a null element
     */
    public ConfigHistory {
        entries = List.copyOf(entries);
    }

    /**
     * Return the immutable version list.
     *
     * @return unmodifiable list of versions in ascending version order
     */
    @Override
    public List<ConfigEntry> entries() {
        return List.copyOf(entries);
    }
}
