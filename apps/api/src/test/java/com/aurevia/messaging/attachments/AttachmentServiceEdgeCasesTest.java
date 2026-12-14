package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.attachments.AttachmentContract.Actor;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.ConnectionGrant;
import com.aurevia.messaging.attachments.AttachmentContract.FileRequest;
import com.aurevia.messaging.attachments.AttachmentContract.PublishRequest;
import com.aurevia.messaging.attachments.AttachmentContract.RemoveRequest;
import com.aurevia.messaging.attachments.AttachmentContract.ScanRequest;
import com.aurevia.messaging.attachments.AttachmentContract.UploadRequest;

/**
 * Edge-case coverage for {@link AttachmentService} (MSG-01, ARC-02).
 *
 * <p>These tests pin only behavior the service has today: input validation,
 * role/tenant denial, concealment and version checks. Synthetic identifiers and
 * fixed clocks only; no PHI or secrets.</p>
 */
class AttachmentServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String UNIT = "unit-1";
    private static final String PATIENT = "pat-001";
    private static final String CONNECTION = "conv-1";
    private static final String MESSAGE = "msg-1";
    private static final String CHECKSUM = "a".repeat(64);
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private AttachmentStore store;
    private AttachmentService service;

    private final Actor patientA = Actor.patient(ORG_A, "patient-a", PATIENT);
    private final Actor staffA = Actor.staff(ORG_A, "staff-a", UNIT, "reception");
    private final Actor scannerA = Actor.staff(ORG_A, "scanner-a", UNIT, "security_scanner");
    private final Actor clinicianA = Actor.staff(ORG_A, "clinician-a", UNIT, "clinician");
    private final Actor noRoleA = Actor.staff(ORG_A, "no-role-a", UNIT, "unrecognized");
    private final Actor auditorA = Actor.staff(ORG_A, "auditor-a", UNIT, "privacy_auditor");
    private final Actor tenantAdminA = Actor.staff(ORG_A, "admin-a", UNIT, "tenant_admin");
    private final Actor patientB = Actor.patient(ORG_B, "patient-b", PATIENT);
    private final Actor staffB = Actor.staff(ORG_B, "staff-b", UNIT, "reception");
    private final Actor clinicianB = Actor.staff(ORG_B, "clinician-b", UNIT, "clinician");

    @BeforeEach
    void setUp() {
        store = new InMemoryAttachmentStore();
        service = new AttachmentService(store, Clock.fixed(NOW, ZoneOffset.UTC));
        store.putGrant(new ConnectionGrant(ORG_A, CONNECTION, UNIT, PATIENT, true));
        store.putGrant(new ConnectionGrant(ORG_B, CONNECTION, UNIT, PATIENT, true));
    }

    /**
     * Null and blank connection ids are rejected before store lookup.
     */
    @Test
    void uploadRejectsNullAndBlankConnectionId() {
        assertDenied(422, "INVALID_CONNECTION_ID",
                () -> service.upload(patientA, new UploadRequest(null, "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_CONNECTION_ID",
                () -> service.upload(patientA, new UploadRequest("", "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM)));
        assertDenied(422, "INVALID_CONNECTION_ID",
                () -> service.upload(patientA, new UploadRequest("   ", "notes.pdf", "application/pdf", "25504446", 8, CHECKSUM)));
    }

    /**
     * File names accept max length and Unicode (Arabic, RTL mark, emoji) but
     * reject overlong names.
     */
    @Test
    void uploadAcceptsMaxLengthAndUnicodeFileNameAndRejectsOverlong() {
        String maxLengthName = "a".repeat(196) + ".pdf"; // 200 chars total
        assertEquals(200, maxLengthName.length());
        Attachment maxNamed = service.upload(patientA,
                new UploadRequest(CONNECTION, maxLengthName, "application/pdf", "25504446", 8, CHECKSUM));
        assertEquals(maxLengthName, maxNamed.fileName());

        String unicodeName = "تقرير-\u200F-\uD83D\uDCC4.pdf"; // Arabic, RTL mark, emoji
        Attachment unicodeNamed = service.upload(patientA,
                new UploadRequest(CONNECTION, unicodeName, "application/pdf", "25504446", 8, CHECKSUM));
        assertEquals(unicodeName, unicodeNamed.fileName());

        String overlong = "a".repeat(197) + ".pdf"; // 201 chars
        assertEquals(201, overlong.length());
        assertDenied(422, "INVALID_FILE_NAME",
                () -> service.upload(patientA,
                        new UploadRequest(CONNECTION, overlong, "application/pdf", "25504446", 8, CHECKSUM)));
    }

    /**
     * Publish rejects null/blank keys and non-ASCII message ids; recipient unit
     * key validation is enforced the same way.
     */
    @Test
    void publishRejectsNullBlankAndUnicodeMessageAndRecipientKeys() {
        Attachment clean = clean(service.upload(patientA, pdf()));

        assertDenied(422, "INVALID_MESSAGE_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), null, UNIT)));
        assertDenied(422, "INVALID_MESSAGE_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), "", UNIT)));
        assertDenied(422, "INVALID_MESSAGE_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), "   ", UNIT)));
        assertDenied(422, "INVALID_MESSAGE_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), "msg-\u0623", UNIT)));

        assertDenied(422, "INVALID_RECIPIENT_UNIT_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), MESSAGE, null)));
        assertDenied(422, "INVALID_RECIPIENT_UNIT_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), MESSAGE, "")));
        assertDenied(422, "INVALID_RECIPIENT_UNIT_ID",
                () -> service.publish(patientA, new PublishRequest(List.of(clean.id()), MESSAGE, "   ")));
    }

    /**
     * Roles outside the action matrix are denied for scan, remove, publish and
     * chart filing.
     */
    @Test
    void wrongRoleDeniedForScanRemovePublishAndFileIntoChart() {
        Attachment uploaded = service.upload(patientA, pdf());
        Attachment clean = clean(uploaded);

        assertDenied(403, "FORBIDDEN",
                () -> service.scan(noRoleA, clean.id(), new ScanRequest("clean", null), 2));
        assertDenied(403, "FORBIDDEN",
                () -> service.scan(tenantAdminA, clean.id(), new ScanRequest("clean", null), 2));

        assertDenied(403, "FORBIDDEN",
                () -> service.remove(auditorA, clean.id(), new RemoveRequest("cleanup"), 2));
        assertDenied(403, "FORBIDDEN",
                () -> service.remove(noRoleA, clean.id(), new RemoveRequest("cleanup"), 2));
        assertDenied(403, "FORBIDDEN",
                () -> service.remove(tenantAdminA, clean.id(), new RemoveRequest("cleanup"), 2));

        assertDenied(403, "FORBIDDEN",
                () -> service.publish(noRoleA, new PublishRequest(List.of(clean.id()), MESSAGE, UNIT)));
        assertDenied(403, "FORBIDDEN",
                () -> service.publish(tenantAdminA, new PublishRequest(List.of(clean.id()), MESSAGE, UNIT)));

        service.publish(patientA, new PublishRequest(List.of(clean.id()), MESSAGE, UNIT));
        assertDenied(403, "FORBIDDEN",
                () -> service.fileIntoChart(auditorA, clean.id(), new FileRequest("enc-1", null), 3));
        assertDenied(403, "FORBIDDEN",
                () -> service.fileIntoChart(noRoleA, clean.id(), new FileRequest("enc-1", null), 3));
        assertDenied(403, "FORBIDDEN",
                () -> service.fileIntoChart(tenantAdminA, clean.id(), new FileRequest("enc-1", null), 3));
    }

    /**
     * An actor from another tenant must not learn an attachment exists (ARC-02
     * concealment): scan/remove/publish/fileIntoChart look like not found.
     */
    @Test
    void crossTenantAttachmentIdLooksNotFound() {
        Attachment a = clean(service.upload(patientA, pdf()));
        String id = a.id();
        Actor scannerB = Actor.staff(ORG_B, "scanner-b", UNIT, "security_scanner");

        assertDenied(404, "NOT_FOUND",
                () -> service.scan(scannerB, id, new ScanRequest("clean", null), 2));
        assertDenied(404, "NOT_FOUND",
                () -> service.remove(staffB, id, new RemoveRequest("cleanup"), 2));
        assertDenied(404, "NOT_FOUND",
                () -> service.publish(patientB, new PublishRequest(List.of(id), MESSAGE, UNIT)));

        service.publish(patientA, new PublishRequest(List.of(id), MESSAGE, UNIT));
        assertDenied(404, "NOT_FOUND",
                () -> service.fileIntoChart(clinicianB, id, new FileRequest("enc-1", null), 3));
    }

    /**
     * Filing a chart item with a stale version is rejected as a conflict.
     */
    @Test
    void fileIntoChartRejectsStaleVersion() {
        Attachment published = clean(service.upload(patientA, pdf()));
        service.publish(patientA, new PublishRequest(List.of(published.id()), MESSAGE, UNIT));

        assertDenied(409, "STALE_VERSION",
                () -> service.fileIntoChart(clinicianA, published.id(), new FileRequest("enc-1", "reviewed"), 1));
        assertDenied(409, "STALE_VERSION",
                () -> service.fileIntoChart(clinicianA, published.id(), new FileRequest("enc-1", "reviewed"), 99));
    }

    /**
     * Unicode detail text (Arabic, RTL mark, emoji) is accepted by scan and
     * remove detail normalization when within the limit; max-length detail is
     * also accepted.
     */
    @Test
    void unicodeDetailAcceptedOnScanAndRemove() {
        String unicodeDetail = "تفاصيل \u200F\uD83D\uDCC4 ملاحظة";

        Attachment uploaded = service.upload(patientA, pdf());
        Attachment cleaned = service.scan(scannerA, uploaded.id(), new ScanRequest("clean", unicodeDetail), 1);
        assertEquals(AttachmentState.CLEAN, cleaned.state());

        String maxDetail = "d".repeat(200);
        Attachment toRemove = service.upload(patientA, pdf());
        Attachment removed = service.remove(patientA, toRemove.id(), new RemoveRequest(maxDetail), 1);
        assertEquals(AttachmentState.REMOVED, removed.state());
    }

    private Attachment clean(Attachment uploaded) {
        return service.scan(scannerA, uploaded.id(), new ScanRequest("clean", null), uploaded.version());
    }

    private UploadRequest pdf() {
        return new UploadRequest(CONNECTION, "notes.pdf", "application/pdf", "25504446", 128, CHECKSUM);
    }

    private static void assertDenied(int status, String code, org.junit.jupiter.api.function.Executable action) {
        ApiException failure = assertThrows(ApiException.class, action);
        assertEquals(status, failure.status());
        assertEquals(code, failure.code());
    }
}
