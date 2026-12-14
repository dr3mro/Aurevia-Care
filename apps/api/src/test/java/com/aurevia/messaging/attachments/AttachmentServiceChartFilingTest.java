package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.attachments.AttachmentContract.Actor;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentEvent;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.EventType;
import com.aurevia.messaging.attachments.AttachmentContract.FileRequest;
import com.aurevia.messaging.attachments.AttachmentContract.ScanRequest;
import com.aurevia.messaging.attachments.AttachmentContract.UploadRequest;

class AttachmentServiceChartFilingTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String UNIT = "unit-1";
    private static final String PATIENT = "pat-1";
    private static final String CONNECTION = "conv-1";
    private static final String CHECKSUM = "a".repeat(64);
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryAttachmentStore store;
    private EncounterStore encounters;
    private AttachmentService service;
    private Actor clinician;
    private Actor patient;

    @BeforeEach
    void setUp() {
        store = new InMemoryAttachmentStore();
        encounters = mock(EncounterStore.class);
        service = new AttachmentService(store, encounters, Clock.fixed(NOW, ZoneOffset.UTC));
        store.putGrant(new ConnectionGrant(ORG, CONNECTION, UNIT, PATIENT, true));
        clinician = Actor.staff(ORG, "clinician-a", UNIT, "clinician");
        patient = Actor.patient(ORG, "patient-a", PATIENT);
    }

    private Attachment published() {
        Attachment uploaded = service.upload(patient, new UploadRequest(CONNECTION, "notes.pdf",
                "application/pdf", "25504446", 128, CHECKSUM));
        Attachment clean = service.scan(Actor.staff(ORG, "scanner", UNIT, "security_scanner"),
                uploaded.id(), new ScanRequest("clean", null), uploaded.version());
        return service.publish(patient, new com.aurevia.messaging.attachments.AttachmentContract.PublishRequest(
                List.of(clean.id()), "msg-1", UNIT)).get(0);
    }

    @Test
    void encounterVerifierMatchAppendsFact() {
        Attachment published = published();
        when(encounters.patientId(ORG, "enc-1")).thenReturn(Optional.of(PATIENT));
        Attachment filed = service.fileIntoChart(clinician, published.id(),
                new FileRequest("enc-1", "reviewed"), published.version());
        assertEquals(published, filed);
        long facts = store.events(ORG).stream()
                .filter(e -> e.eventType() == EventType.FILED_TO_CHART).count();
        assertEquals(1L, facts);
    }

    @Test
    void missingEncounterIsRefused() {
        Attachment published = published();
        when(encounters.patientId(ORG, "enc-1")).thenReturn(Optional.empty());
        ApiException failure = assertThrows(ApiException.class,
                () -> service.fileIntoChart(clinician, published.id(),
                        new FileRequest("enc-1", null), published.version()));
        assertEquals(404, failure.status());
    }

    @Test
    void patientMismatchIsRefused() {
        Attachment published = published();
        when(encounters.patientId(ORG, "enc-1")).thenReturn(Optional.of("other-patient"));
        ApiException failure = assertThrows(ApiException.class,
                () -> service.fileIntoChart(clinician, published.id(),
                        new FileRequest("enc-1", null), published.version()));
        assertEquals(404, failure.status());
    }

    @Test
    void duplicateChartFilingAppendsNoSecondFact() {
        Attachment published = published();
        when(encounters.patientId(ORG, "enc-1")).thenReturn(Optional.of(PATIENT));
        service.fileIntoChart(clinician, published.id(), new FileRequest("enc-1", "reviewed"),
                published.version());
        // second call: insert returns false path (store still guards); appendFilingFactIfAbsent guards fact
        service.fileIntoChart(clinician, published.id(), new FileRequest("enc-1", "reviewed"),
                published.version());
        long facts = store.events(ORG).stream()
                .filter(e -> e.eventType() == EventType.FILED_TO_CHART).count();
        assertEquals(1L, facts);
    }

    @Test
    void alternateConstructorOrderSupportsChartFiling() {
        AttachmentService altService = new AttachmentService(store, Clock.fixed(NOW, ZoneOffset.UTC), encounters);
        Attachment published = published();
        when(encounters.patientId(ORG, "enc-1")).thenReturn(Optional.of(PATIENT));
        Attachment filed = altService.fileIntoChart(clinician, published.id(),
                new FileRequest("enc-1", "reviewed"), published.version());
        assertEquals(published, filed);
    }
}
