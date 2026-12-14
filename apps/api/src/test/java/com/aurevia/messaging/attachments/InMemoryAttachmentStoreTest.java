package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.aurevia.messaging.attachments.AttachmentContract.AttachmentEvent;
import com.aurevia.messaging.attachments.AttachmentContract.ChartFiling;
import com.aurevia.messaging.attachments.AttachmentContract.EventType;

class InMemoryAttachmentStoreTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String FILE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final Instant NOW = Instant.parse("2026-11-21T12:00:00Z");

    @Test
    void insertChartFilingIfAbsentIsIdempotent() {
        InMemoryAttachmentStore store = new InMemoryAttachmentStore();
        ChartFiling filing = new ChartFiling(ORG, "id-1", FILE, "enc-1", "pat-1",
                "note", "a".repeat(64), "notes.pdf", "clinician", NOW);
        assertTrue(store.insertChartFilingIfAbsent(filing));
        assertFalse(store.insertChartFilingIfAbsent(filing));
    }

    @Test
    void appendFilingFactIfAbsentRejectsNonFiledEvents() {
        InMemoryAttachmentStore store = new InMemoryAttachmentStore();
        AttachmentEvent nonFiled = new AttachmentEvent("id-2", ORG, FILE, EventType.UPLOADED,
                "actor", "success", null, NOW);
        assertFalse(store.appendFilingFactIfAbsent(nonFiled));
        assertTrue(store.events(ORG).isEmpty());
    }

    @Test
    void appendFilingFactIfAbsentIsIdempotent() {
        InMemoryAttachmentStore store = new InMemoryAttachmentStore();
        AttachmentEvent fact = new AttachmentEvent("id-3", ORG, FILE, EventType.FILED_TO_CHART,
                "actor", "success", null, NOW);
        assertTrue(store.appendFilingFactIfAbsent(fact));
        assertFalse(store.appendFilingFactIfAbsent(fact));
        org.junit.jupiter.api.Assertions.assertEquals(1, store.events(ORG).size());
    }
}
