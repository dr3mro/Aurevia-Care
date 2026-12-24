package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.attachments.AttachmentContract.Actor;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.EventType;
import com.aurevia.messaging.attachments.AttachmentContract.ScanVerdict;
import com.aurevia.messaging.governance.InMemoryMessagingGovernanceStore;
import com.aurevia.messaging.governance.MessagingGovernanceActions;
import com.aurevia.messaging.governance.MessagingGovernanceService;
import com.aurevia.tenant.TenantContext;

/**
 * Service-level guard coverage for mediated attachment download revocation (MSG-07, ARC-02).
 *
 * <p>Pins the production invariant that {@link AttachmentService#download} consults the
 * governance revocation guard before recording a download fact. The guard is exercised with
 * real in-memory stores and a fixed clock; identifiers are synthetic UUIDs so the governance
 * validator accepts them.</p>
 */
class AttachmentServiceDownloadGuardTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String UNIT = "33333333-3333-3333-3333-333333333333";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CONNECTION_REVOKED = "44444444-4444-4444-4444-444444444444";
    private static final String CONNECTION_ACTIVE = "55555555-5555-5555-5555-555555555555";
    private static final String ATTACHMENT_ID = "66666666-6666-6666-6666-666666666666";
    private static final String SUBJECT = "patient-subject";
    private static final Instant NOW = Instant.parse("2026-11-20T10:00:00Z");
    private static final String CHECKSUM = "c".repeat(64);

    private InMemoryAttachmentStore store;
    private InMemoryMessagingGovernanceStore governanceStore;
    private MessagingGovernanceService governance;
    private AttachmentService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryAttachmentStore();
        governanceStore = new InMemoryMessagingGovernanceStore();
        governanceStore.addMember(ORG, SUBJECT, "patient", true);
        governanceStore.addMember(ORG, "clinician-subject", "clinician", true);
        governanceStore.addConnection(ORG, CONNECTION_REVOKED, UNIT, PATIENT, NOW.minusSeconds(60));
        governanceStore.addConnection(ORG, CONNECTION_ACTIVE, UNIT, PATIENT, null);
        governance = new MessagingGovernanceService(governanceStore, new MessagingGovernanceActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        service = new AttachmentService(store, null, Clock.fixed(NOW, ZoneOffset.UTC), governance);
        TenantContext.set(new TenantContext(ORG, SUBJECT, "TEST", "corr-download"));
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    /** Revoked connection blocks download, propagates 403, and records no download fact. */
    @Test
    void revokedConnectionBlocksDownloadWithoutMutation() {
        store.putGrant(new ConnectionGrant(ORG, CONNECTION_REVOKED, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, CONNECTION_REVOKED));
        Actor patient = Actor.patient(ORG, SUBJECT, PATIENT);

        ApiException denied = assertThrows(ApiException.class,
                () -> service.download(patient, ATTACHMENT_ID, 1));

        assertEquals(403, denied.status());
        assertEquals("ATTACHMENT_ACCESS_REVOKED", denied.code());
        assertTrue(store.events(ORG).stream().noneMatch(event -> event.eventType() == EventType.DOWNLOADED),
                "revoked download must not append a DOWNLOADED fact");
    }

    /** Active connection allows download and records the download fact. */
    @Test
    void activeConnectionAllowsDownloadAndRecordsFact() {
        store.putGrant(new ConnectionGrant(ORG, CONNECTION_ACTIVE, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, CONNECTION_ACTIVE));
        Actor patient = Actor.patient(ORG, SUBJECT, PATIENT);

        AttachmentContract.MediatedDownload handle = service.download(patient, ATTACHMENT_ID, 1);

        assertEquals("object-" + ATTACHMENT_ID, handle.objectKey());
        assertEquals(CHECKSUM, handle.checksum());
        assertEquals(1, store.events(ORG).stream()
                .filter(event -> event.eventType() == EventType.DOWNLOADED).count());
    }

    /** Wrong participant is denied by attachment service with no mutation, even with governance present. */
    @Test
    void wrongParticipantDeniedWithNoDownloadFact() {
        store.putGrant(new ConnectionGrant(ORG, CONNECTION_ACTIVE, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, CONNECTION_ACTIVE));
        // Clinician from a different unit than the attachment is bound to.
        Actor wrongUnitClinician = Actor.staff(ORG, "clinician-subject", "other-unit", "clinician");

        ApiException denied = assertThrows(ApiException.class,
                () -> service.download(wrongUnitClinician, ATTACHMENT_ID, 1));

        assertEquals(403, denied.status());
        assertEquals("WRONG_UNIT", denied.code());
        assertTrue(store.events(ORG).stream().noneMatch(event -> event.eventType() == EventType.DOWNLOADED),
                "denied download must not append a DOWNLOADED fact");
    }

    /**
     * An existing-allowed non-clinician staff role can still download on an active connection.
     *
     * <p>Regression guard for the governance role-matrix alignment: reception is allowed by
     * {@link com.aurevia.messaging.attachments.AttachmentActions} and must not be blocked by the
     * governance guard when the connection is active.</p>
     */
    @Test
    void receptionStaffDownloadsActiveConnectionWithoutRegression() {
        store.putGrant(new ConnectionGrant(ORG, CONNECTION_ACTIVE, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, CONNECTION_ACTIVE));
        governanceStore.addMember(ORG, "reception-subject", "reception", true);
        TenantContext.set(new TenantContext(ORG, "reception-subject", "TEST", "corr-download"));
        Actor reception = Actor.staff(ORG, "reception-subject", UNIT, "reception");

        AttachmentContract.MediatedDownload handle = service.download(reception, ATTACHMENT_ID, 1);

        assertEquals("object-" + ATTACHMENT_ID, handle.objectKey());
        assertEquals(1, store.events(ORG).stream()
                .filter(event -> event.eventType() == EventType.DOWNLOADED).count());
    }

    /**
     * Non-UUID connection keys bypass the governance UUID lookup but remain subject to attachment
     * participant and grant checks.
     *
     * <p>This covers the legacy/opaque-key attachment connection shape used by existing attachment
     * integration tests and prevents the governance guard from rejecting them as malformed UUIDs.</p>
     */
    @Test
    void nonUuidConnectionIdSkipsGovernanceLookupAndAllowsDownload() {
        String legacyConnection = "conv-legacy";
        store.putGrant(new ConnectionGrant(ORG, legacyConnection, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, legacyConnection));
        Actor patient = Actor.patient(ORG, SUBJECT, PATIENT);

        AttachmentContract.MediatedDownload handle = service.download(patient, ATTACHMENT_ID, 1);

        assertEquals("object-" + ATTACHMENT_ID, handle.objectKey());
        assertEquals(1, store.events(ORG).stream()
                .filter(event -> event.eventType() == EventType.DOWNLOADED).count());
    }

    /**
     * A null connection id is treated as non-governance-shaped and does not trigger a UUID parse
     * failure in the revocation guard.
     */
    @Test
    void nullConnectionIdSkipsGovernanceLookup() {
        store.putGrant(new ConnectionGrant(ORG, null, UNIT, PATIENT, true));
        store.putAttachment(published(ATTACHMENT_ID, null));
        Actor patient = Actor.patient(ORG, SUBJECT, PATIENT);

        AttachmentContract.MediatedDownload handle = service.download(patient, ATTACHMENT_ID, 1);

        assertEquals("object-" + ATTACHMENT_ID, handle.objectKey());
        assertEquals(1, store.events(ORG).stream()
                .filter(event -> event.eventType() == EventType.DOWNLOADED).count());
    }

    private static Attachment published(String id, String connectionId) {
        return new Attachment(ORG, id, 1, "uploader", connectionId, UNIT, PATIENT,
                "consent.pdf", AttachmentContract.FileType.PDF, 128, CHECKSUM,
                "object-" + id, 1, ScanVerdict.CLEAN, AttachmentState.PUBLISHED,
                "message-1", UNIT, NOW.minusSeconds(10));
    }
}
