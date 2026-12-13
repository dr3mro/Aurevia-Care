package com.aurevia.messaging.governance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.governance.MessagingAuditContract.AuditAction;
import com.aurevia.messaging.governance.MessagingAuditContract.CreateExportRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.ExportProvenance;
import com.aurevia.messaging.governance.MessagingAuditContract.LegalHold;
import com.aurevia.messaging.governance.MessagingAuditContract.LinkToChartRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.Outcome;
import com.aurevia.messaging.governance.MessagingAuditContract.PlaceHoldRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.RecordActionRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.RequestCopyRequest;
import com.aurevia.messaging.governance.MessagingAuditContract.RetentionDecision;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link MessagingGovernanceService} (MSG-01, ARC-02).
 *
 * <p>These tests pin current validation, role-matrix, tenant-concealment and
 * clock-boundary behavior without changing production code. Cases that have no
 * backing API (idempotency key, stale version, facility time zone) are recorded
 * as not applicable in the task notes rather than asserted here.</p>
 */
class MessagingGovernanceServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String RESOURCE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String CONNECTION = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    private static final String ACTIVE_CONNECTION = "01234567-89ab-cdef-0123-456789abcdef";
    private static final String UNIT = "12345678-90ab-cdef-1234-567890abcdef";
    private static final String CONV = "c0ffee11-1111-1111-1111-111111111111";
    private static final String MSG = "d0ffee11-1111-1111-1111-111111111111";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");
    private static final ExportProvenance PROVENANCE =
            new ExportProvenance(RESOURCE, "rev-2", "record_access");

    private InMemoryMessagingGovernanceStore store;
    private MessagingGovernanceService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryMessagingGovernanceStore();
        store.addMember(ORG, "patient-user", "patient", true);
        store.addMember(ORG, "clinician", "clinician", true);
        store.addMember(ORG, "admin", "tenant_admin", true);
        store.addMember(ORG, "auditor", "privacy_auditor", true);
        store.addMember(ORG, "inactive", "unit_staff", false);
        store.addMember(OTHER_ORG, "admin", "tenant_admin", true);
        store.addResource(ORG, RESOURCE, "conversation", NOW.minusSeconds(40L * 24 * 3600));
        store.putRetentionPolicy(ORG, "conversation", 30);
        store.addRecordAccessPolicy(ORG, true, "policy-v1");
        store.addConnection(ORG, CONNECTION, UNIT, PATIENT, NOW.minusSeconds(300));
        store.addConnection(ORG, ACTIVE_CONNECTION, UNIT, PATIENT, null);
        service = new MessagingGovernanceService(store, new MessagingGovernanceActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        as("admin", ORG);
    }

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    private void as(String subject, String organizationId) {
        TenantContext.set(new TenantContext(organizationId, subject, "MSG_GOVERNANCE", "corr-1"));
    }

    private MessagingAuditContract.AuditEvent lastAudit() {
        List<MessagingAuditContract.AuditEvent> events = store.auditEvents(ORG);
        return events.get(events.size() - 1);
    }

    @Test
    void emptyAndNullTextInputsAreRejectedWithFieldCodes() {
        as("auditor", ORG);
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(RESOURCE, null))).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(RESOURCE, "   "))).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(RESOURCE, ""))).code());

        LegalHold hold = service.placeHold(new PlaceHoldRequest(RESOURCE, "valid reason"));
        ApiException nullRelease = assertThrows(ApiException.class, () -> service.releaseHold(hold.id(), null));
        assertEquals("INVALID_REASON", nullRelease.code());
        ApiException blankRelease = assertThrows(ApiException.class, () -> service.releaseHold(hold.id(), " "));
        assertEquals("INVALID_REASON", blankRelease.code());

        as("patient-user", ORG);
        ApiException nullPurpose = assertThrows(ApiException.class,
                () -> service.requestCopy(new RequestCopyRequest(RESOURCE, null)));
        assertEquals("INVALID_PURPOSE", nullPurpose.code());
        ApiException blankPurpose = assertThrows(ApiException.class,
                () -> service.requestCopy(new RequestCopyRequest(RESOURCE, "")));
        assertEquals("INVALID_PURPOSE", blankPurpose.code());

        as("auditor", ORG);
        assertEquals("INVALID_SCOPE", assertThrows(ApiException.class,
                () -> service.createExport(new CreateExportRequest(null, 600L, PROVENANCE))).code());
        assertEquals("INVALID_SCOPE", assertThrows(ApiException.class,
                () -> service.createExport(new CreateExportRequest(" ", 600L, PROVENANCE))).code());

        as("clinician", ORG);
        assertEquals("INVALID_SOURCETYPE", assertThrows(ApiException.class,
                () -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                        null, "ref", "rev-1"))).code());
        assertEquals("INVALID_SOURCETYPE", assertThrows(ApiException.class,
                () -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                        " ", "ref", "rev-1"))).code());
        assertEquals("INVALID_SOURCEREFERENCE", assertThrows(ApiException.class,
                () -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                        "message", "", "rev-1"))).code());
        assertEquals("INVALID_REVISION", assertThrows(ApiException.class,
                () -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                        "message", "ref", null))).code());
    }

    @Test
    void nullAndMalformedIdentifiersAreRejected() {
        as("auditor", ORG);
        assertEquals("INVALID_RESOURCEID", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(null, "reason"))).code());
        assertEquals("INVALID_RESOURCEID", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest("not-a-uuid", "reason"))).code());
        assertEquals("INVALID_HOLDID", assertThrows(ApiException.class,
                () -> service.releaseHold(null, "reason")).code());
        assertEquals("INVALID_HOLDID", assertThrows(ApiException.class,
                () -> service.releaseHold("", "reason")).code());
        assertEquals("INVALID_CONNECTIONID", assertThrows(ApiException.class,
                () -> service.recordRevocation(null)).code());
        ApiException badConn = assertThrows(ApiException.class,
                () -> service.requireMessagingAllowed(" ", RESOURCE));
        assertEquals("INVALID_CONNECTIONID", badConn.code());
        ApiException badRes = assertThrows(ApiException.class,
                () -> service.requireAttachmentAccess(ACTIVE_CONNECTION, null));
        assertEquals("INVALID_RESOURCEID", badRes.code());
    }

    @Test
    void maximumLengthTextIsAcceptedAndOverLimitIsRejected() {
        as("auditor", ORG);
        String reason256 = "a".repeat(256);
        String reason257 = "a".repeat(257);
        LegalHold hold = service.placeHold(new PlaceHoldRequest(RESOURCE, reason256));
        assertEquals(reason256, hold.reason());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(RESOURCE, reason257))).code());

        LegalHold released = service.releaseHold(hold.id(), reason256);
        assertEquals(reason256, released.releasedReason());

        as("patient-user", ORG);
        String purpose128 = "b".repeat(128);
        String purpose129 = "b".repeat(129);
        MessagingAuditContract.CopyRequest copy = service.requestCopy(new RequestCopyRequest(RESOURCE, purpose128));
        assertEquals(purpose128, copy.purpose());
        assertEquals("INVALID_PURPOSE", assertThrows(ApiException.class,
                () -> service.requestCopy(new RequestCopyRequest(RESOURCE, purpose129))).code());

        as("auditor", ORG);
        String revision64 = "r".repeat(64);
        String revision65 = "r".repeat(65);
        MessagingAuditContract.ExportRecord export = service.createExport(new CreateExportRequest("conversation", 600L,
                new ExportProvenance(RESOURCE, revision64, "record_access")));
        assertEquals(revision64, export.provenance().sourceRevision());
        assertEquals("INVALID_SOURCEREVISION", assertThrows(ApiException.class,
                () -> service.createExport(new CreateExportRequest("conversation", 600L,
                        new ExportProvenance(RESOURCE, revision65, "record_access")))).code());
    }

    @Test
    void unicodeArabicRtlAndEmojiAreAcceptedInFreeTextFields() {
        String unicodeReason = "\u0633\u0628\u0628 \u200F\u0625\u064A\u0642\u0627\u0641 \uD83D\uDCC4";
        as("auditor", ORG);
        LegalHold hold = service.placeHold(new PlaceHoldRequest(RESOURCE, unicodeReason));
        assertEquals(unicodeReason, hold.reason());

        LegalHold released = service.releaseHold(hold.id(), unicodeReason + " \u2705");
        assertEquals(unicodeReason, released.reason());
        assertEquals(unicodeReason + " \u2705", released.releasedReason());

        as("patient-user", ORG);
        String unicodePurpose = "\u0637\u0644\u0628 \u0646\u0633\u062E\u0629 \u200F\uD83D\uDE42";
        MessagingAuditContract.CopyRequest copy = service.requestCopy(new RequestCopyRequest(RESOURCE, unicodePurpose));
        assertEquals(unicodePurpose, copy.purpose());
    }

    @Test
    void wrongRolesAreDeniedAndAudited() {
        as("clinician", ORG);
        assertForbidden(() -> service.placeHold(new PlaceHoldRequest(RESOURCE, "reason")), AuditAction.HOLD_PLACE);
        assertForbidden(() -> service.createExport(new CreateExportRequest("conversation", 600L, PROVENANCE)),
                AuditAction.EXPORT);
        assertForbidden(() -> service.auditTrail(null), AuditAction.AUDIT_READ);
        assertForbidden(() -> service.applyRetention(NOW), AuditAction.RETENTION_APPLY);
        assertForbidden(() -> service.deletionEvidence(null, null), AuditAction.AUDIT_READ);
        assertForbidden(() -> service.recordRevocation(CONNECTION), AuditAction.RESTRICT);

        as("auditor", ORG);
        LegalHold hold = service.placeHold(new PlaceHoldRequest(RESOURCE, "reason"));
        as("clinician", ORG);
        assertForbidden(() -> service.releaseHold(hold.id(), "release"), AuditAction.HOLD_RELEASE);

        as("auditor", ORG);
        ApiException sendDenied = assertThrows(ApiException.class,
                () -> service.recordAction(new RecordActionRequest("send", RESOURCE, UNIT)));
        assertEquals(403, sendDenied.status());
        assertEquals("FORBIDDEN", sendDenied.code());
        assertEquals(Outcome.DENIED, lastAudit().outcome());
        assertEquals(AuditAction.SEND, lastAudit().action());

        ApiException viewDenied = assertThrows(ApiException.class,
                () -> service.recordAction(new RecordActionRequest("view", RESOURCE, UNIT)));
        assertEquals(403, viewDenied.status());
        assertEquals(AuditAction.VIEW, lastAudit().action());

        assertForbidden(() -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                "message", "ref", "rev-1")), AuditAction.CHART_LINK);

        as("admin", ORG);
        assertForbidden(() -> service.linkToChart(new LinkToChartRequest(CONV, MSG, PATIENT, RESOURCE,
                "message", "ref", "rev-1")), AuditAction.CHART_LINK);

        as("patient-user", ORG);
        assertForbidden(() -> service.auditTrail(null), AuditAction.AUDIT_READ);
        assertForbidden(() -> service.applyRetention(NOW), AuditAction.RETENTION_APPLY);
        assertForbidden(() -> service.deletionEvidence(null, null), AuditAction.AUDIT_READ);
        assertForbidden(() -> service.recordRevocation(CONNECTION), AuditAction.RESTRICT);
    }

    @Test
    void crossTenantIdentifiersAreConcealedAsNotFound() {
        store.addResource(OTHER_ORG, "99999999-9999-9999-9999-999999999999", "conversation",
                NOW.minusSeconds(40L * 24 * 3600));
        store.putRetentionPolicy(OTHER_ORG, "conversation", 30);
        store.addConnection(OTHER_ORG, "88888888-8888-8888-8888-888888888888", UNIT, PATIENT,
                NOW.minusSeconds(300));

        as("admin", OTHER_ORG);
        ApiException place = assertThrows(ApiException.class,
                () -> service.placeHold(new PlaceHoldRequest(RESOURCE, "reason")));
        assertEquals(404, place.status());
        assertEquals("NOT_FOUND", place.code());
        List<MessagingAuditContract.AuditEvent> otherEvents = store.auditEvents(OTHER_ORG);
        assertEquals(Outcome.NOT_FOUND, otherEvents.get(otherEvents.size() - 1).outcome());

        ApiException export = assertThrows(ApiException.class,
                () -> service.createExport(new CreateExportRequest("conversation", 600L,
                        new ExportProvenance(RESOURCE, "rev-1", "record_access"))));
        assertEquals(404, export.status());
        assertEquals("NOT_FOUND", export.code());

        store.addMember(OTHER_ORG, "clinician", "clinician", true);
        as("clinician", OTHER_ORG);
        ApiException msg = assertThrows(ApiException.class,
                () -> service.requireMessagingAllowed(ACTIVE_CONNECTION, RESOURCE));
        assertEquals(404, msg.status());
        assertEquals("NOT_FOUND", msg.code());

        ApiException dl = assertThrows(ApiException.class,
                () -> service.requireAttachmentAccess(ACTIVE_CONNECTION, RESOURCE));
        assertEquals(404, dl.status());
        assertEquals("NOT_FOUND", dl.code());
    }

    @Test
    void midnightAndDstBoundaryInstantsAreHandledDeterministically() {
        Instant midnightUtc = Instant.parse("2026-03-29T00:00:00Z");
        InMemoryMessagingGovernanceStore dstStore = new InMemoryMessagingGovernanceStore();
        dstStore.addMember(ORG, "auditor", "privacy_auditor", true);
        dstStore.putRetentionPolicy(ORG, "conversation", 30);
        dstStore.addResource(ORG, RESOURCE, "conversation", midnightUtc.minusSeconds(30L * 24 * 3600));
        dstStore.addResource(ORG, "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeef", "conversation",
                midnightUtc.minusSeconds(30L * 24 * 3600 - 1));
        MessagingGovernanceService dstService = new MessagingGovernanceService(dstStore,
                new MessagingGovernanceActions(), Clock.fixed(midnightUtc, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, "auditor", "MSG_GOVERNANCE", "corr-1"));

        RetentionDecision eligible = dstService.retentionDecision(RESOURCE);
        assertEquals(true, eligible.eligible());
        assertEquals("ELIGIBLE", eligible.reason());

        RetentionDecision inWindow = dstService.retentionDecision("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeef");
        assertEquals(false, inWindow.eligible());
        assertEquals("RETENTION_WINDOW", inWindow.reason());

        Instant dstSpringForward = Instant.parse("2026-03-29T01:00:00Z");
        List<String> expiredAtSpring = dstService.applyRetention(dstSpringForward);
        assertEquals(List.of(RESOURCE, "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeef"), expiredAtSpring);

        Instant dstFallBack = Instant.parse("2026-10-25T01:00:00Z");
        InMemoryMessagingGovernanceStore fallStore = new InMemoryMessagingGovernanceStore();
        fallStore.addMember(ORG, "auditor", "privacy_auditor", true);
        fallStore.putRetentionPolicy(ORG, "conversation", 30);
        fallStore.addResource(ORG, RESOURCE, "conversation", dstFallBack.minusSeconds(30L * 24 * 3600));
        MessagingGovernanceService fallService = new MessagingGovernanceService(fallStore,
                new MessagingGovernanceActions(), Clock.fixed(dstFallBack, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, "auditor", "MSG_GOVERNANCE", "corr-1"));
        assertEquals(List.of(RESOURCE), fallService.applyRetention(dstFallBack));
        assertEquals(true, fallService.retentionDecision(RESOURCE).eligible());
    }

    private void assertForbidden(org.junit.jupiter.api.function.Executable action, AuditAction expectedAction) {
        ApiException error = assertThrows(ApiException.class, action);
        assertEquals(403, error.status());
        assertEquals("FORBIDDEN", error.code());
        assertEquals(Outcome.DENIED, lastAudit().outcome());
        assertEquals(expectedAction, lastAudit().action());
    }
}
