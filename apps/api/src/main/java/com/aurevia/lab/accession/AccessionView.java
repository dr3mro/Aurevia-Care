package com.aurevia.lab.accession;

import java.util.List;

/**
 * Current accession together with its immutable history.
 *
 * @param accession current accession projection
 * @param events    immutable append-only history for the accession
 */
public record AccessionView(LabAccession accession, List<AccessionEvent> events) {

    /**
     * Copy the supplied history so the view cannot be mutated through its input.
     *
     * @param accession current accession projection
     * @param events    history events to freeze
     */
    public AccessionView {
        events = List.copyOf(events);
    }

    /**
     * Return an unmodifiable snapshot of the history.
     *
     * @return the immutable event list
     */
    @Override
    public List<AccessionEvent> events() {
        return List.copyOf(events);
    }
}
