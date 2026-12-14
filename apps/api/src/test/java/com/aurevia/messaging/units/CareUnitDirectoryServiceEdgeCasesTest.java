package com.aurevia.messaging.units;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.units.MessagingContract.CareUnit;
import com.aurevia.messaging.units.MessagingContract.ConnectRequest;
import com.aurevia.messaging.units.MessagingContract.ConnectionContext;
import com.aurevia.messaging.units.MessagingContract.ConnectionState;
import com.aurevia.messaging.units.MessagingContract.EligibleRelationship;
import com.aurevia.messaging.units.MessagingContract.PatientUnitConnection;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case acceptance for MSG-01 and ARC-07 on
 * {@link com.aurevia.messaging.units.CareUnitDirectoryService}.
 *
 * <p>These tests pin existing validation, authorization, tenant-concealment and
 * time-boundary behavior without changing production code. Every identifier and
 * text value is synthetic. Cases named in the task that do not map to a real
 * service input (version/precondition, idempotency-key field, facility time
 * zone) are recorded as N/A in the task notes, not fabricated here.</p>
 */
class CareUnitDirectoryServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-user";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String OTHER_PATIENT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String UNIT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String OTHER_UNIT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String REFERENCE = "order-ref-1";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryMessagingStore store;
    private CareUnitDirectoryService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryMessagingStore();
        service = new CareUnitDirectoryService(store, new MessagingActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGING", "corr-1"));
        store.addMember(ORG, SUBJECT, "patient", true);
        store.addPatient(ORG, PATIENT);
        store.addPatient(ORG, OTHER_PATIENT);
        store.linkPatient(ORG, SUBJECT, PATIENT);
        store.addUnit(unit(UNIT, ORG, "Synthetic Laboratory", true, "lab"));
        store.addUnit(unit(OTHER_UNIT, ORG, "Synthetic Radiology", true, "radiology"));
        store.addRelationship(relationship("rel-1", PATIENT, UNIT, ConnectionContext.ORDER, REFERENCE,
                true, null, false));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void connectRejectsNullAndEmptyIdentifiersBeforeStoreAccess() {
        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.connect(request(null, UNIT, "order", REFERENCE)));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_PATIENTID", nullPatient.code());

        ApiException emptyPatient = assertThrows(ApiException.class,
                () -> service.connect(request("", UNIT, "order", REFERENCE)));
        assertEquals(422, emptyPatient.status());
        assertEquals("INVALID_PATIENTID", emptyPatient.code());

        ApiException nullUnit = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, null, "order", REFERENCE)));
        assertEquals(422, nullUnit.status());
        assertEquals("INVALID_UNITID", nullUnit.code());

        ApiException emptyUnit = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, "", "order", REFERENCE)));
        assertEquals(422, emptyUnit.status());
        assertEquals("INVALID_UNITID", emptyUnit.code());

        assertTrue(store.auditEvents(ORG).isEmpty());
    }

    @Test
    void connectRejectsNullAndEmptyContextAndReferenceBeforeStoreAccess() {
        ApiException nullContext = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, UNIT, null, REFERENCE)));
        assertEquals(422, nullContext.status());
        assertEquals("INVALID_CONTEXT", nullContext.code());

        ApiException emptyContext = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, UNIT, "", REFERENCE)));
        assertEquals(422, emptyContext.status());
        assertEquals("INVALID_CONTEXT", emptyContext.code());

        ApiException nullReference = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, UNIT, "order", null)));
        assertEquals(422, nullReference.status());
        assertEquals("INVALID_CONTEXTREFERENCE", nullReference.code());

        ApiException emptyReference = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, UNIT, "order", "")));
        assertEquals(422, emptyReference.status());
        assertEquals("INVALID_CONTEXTREFERENCE", emptyReference.code());

        assertTrue(store.auditEvents(ORG).isEmpty());
    }

    @Test
    void contextReferenceAcceptsMaxLengthAndRejectsOneCharacterOver() {
        String maxLength = "r".repeat(128);
        store.addRelationship(relationship("rel-max", PATIENT, OTHER_UNIT, ConnectionContext.ORDER,
                maxLength, true, null, false));
        PatientUnitConnection accepted = service.connect(request(PATIENT, OTHER_UNIT, "order", maxLength));
        assertEquals(maxLength, accepted.contextReference());
        assertEquals(ConnectionState.ACTIVE, accepted.state());

        String tooLong = "r".repeat(129);
        ApiException rejected = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, OTHER_UNIT, "order", tooLong)));
        assertEquals(422, rejected.status());
        assertEquals("INVALID_CONTEXTREFERENCE", rejected.code());
    }

    @Test
    void contextReferenceAcceptsArabicRightToLeftMarkAndEmoji() {
        String rtlEmojiReference = "مرجع-\u200F🏥-١";
        store.addRelationship(relationship("rel-rtl", PATIENT, OTHER_UNIT, ConnectionContext.ORDER,
                rtlEmojiReference, true, null, false));

        PatientUnitConnection connection = service.connect(
                request(PATIENT, OTHER_UNIT, "order", rtlEmojiReference));

        assertEquals(rtlEmojiReference, connection.contextReference());
        assertEquals(ConnectionState.ACTIVE, connection.state());
        assertEquals(1, store.connectionsFor(ORG, PATIENT).stream()
                .filter(existing -> rtlEmojiReference.equals(existing.contextReference()))
                .count());
    }

    @Test
    void wrongRoleIsDeniedForConnectListRevokeAndConnectionUse() {
        store.addMember(ORG, SUBJECT, "lab_verifier", true);

        assertEquals(403, assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, UNIT, "order", REFERENCE))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.listConnections(PATIENT)).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.requireActiveConnection(PATIENT, UNIT)).status());

        store.addMember(ORG, "owner-subject", "patient", true);
        store.linkPatient(ORG, "owner-subject", PATIENT);
        PatientUnitConnection connection = connectAs("owner-subject",
                request(PATIENT, UNIT, "order", REFERENCE));
        assertEquals(403, assertThrows(ApiException.class, () -> service.revoke(connection.id())).status());
        assertEquals(ConnectionState.ACTIVE,
                store.findConnection(ORG, connection.id()).orElseThrow().state());
    }

    @Test
    void nullAndEmptyIdentifiersAreRejectedForReadAndRevokeOperations() {
        ApiException nullList = assertThrows(ApiException.class, () -> service.listConnections(null));
        assertEquals(422, nullList.status());
        assertEquals("INVALID_PATIENTID", nullList.code());

        ApiException emptyList = assertThrows(ApiException.class, () -> service.listConnections(""));
        assertEquals(422, emptyList.status());
        assertEquals("INVALID_PATIENTID", emptyList.code());

        ApiException nullRevoke = assertThrows(ApiException.class, () -> service.revoke(null));
        assertEquals(422, nullRevoke.status());
        assertEquals("INVALID_CONNECTIONID", nullRevoke.code());

        ApiException emptyRevoke = assertThrows(ApiException.class, () -> service.revoke(""));
        assertEquals(422, emptyRevoke.status());
        assertEquals("INVALID_CONNECTIONID", emptyRevoke.code());

        ApiException nullRequirePatient = assertThrows(ApiException.class,
                () -> service.requireActiveConnectionById(null, "d0000000-0000-0000-0000-000000000001"));
        assertEquals(422, nullRequirePatient.status());
        assertEquals("INVALID_PATIENTID", nullRequirePatient.code());

        ApiException emptyRequirePatient = assertThrows(ApiException.class,
                () -> service.requireActiveConnectionById("", "d0000000-0000-0000-0000-000000000001"));
        assertEquals(422, emptyRequirePatient.status());
        assertEquals("INVALID_PATIENTID", emptyRequirePatient.code());

        ApiException nullRequireConnection = assertThrows(ApiException.class,
                () -> service.requireActiveConnectionById(PATIENT, null));
        assertEquals(422, nullRequireConnection.status());
        assertEquals("INVALID_CONNECTIONID", nullRequireConnection.code());

        ApiException emptyRequireConnection = assertThrows(ApiException.class,
                () -> service.requireActiveConnectionById(PATIENT, ""));
        assertEquals(422, emptyRequireConnection.status());
        assertEquals("INVALID_CONNECTIONID", emptyRequireConnection.code());

        assertTrue(store.auditEvents(ORG).isEmpty());
    }

    @Test
    void nullAndEmptyIdentifiersAreRejectedForConnectionUseChecks() {
        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.requireActiveConnection(null, UNIT));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_PATIENTID", nullPatient.code());

        ApiException emptyUnit = assertThrows(ApiException.class,
                () -> service.requireActiveConnection(PATIENT, ""));
        assertEquals(422, emptyUnit.status());
        assertEquals("INVALID_UNITID", emptyUnit.code());

        ApiException nullUsablePatient = assertThrows(ApiException.class,
                () -> service.requireUsableConnection(null, "d0000000-0000-0000-0000-000000000001"));
        assertEquals(422, nullUsablePatient.status());
        assertEquals("INVALID_PATIENTID", nullUsablePatient.code());

        ApiException emptyUsableConnection = assertThrows(ApiException.class,
                () -> service.requireUsableConnection(PATIENT, ""));
        assertEquals(422, emptyUsableConnection.status());
        assertEquals("INVALID_CONNECTIONID", emptyUsableConnection.code());

        assertTrue(store.auditEvents(ORG).isEmpty());
    }

    @Test
    void crossTenantConnectionIdentifiersAreConcealedAsNotFound() {
        store.addMember(OTHER_ORG, "other-org-subject", "patient", true);
        store.addPatient(OTHER_ORG, PATIENT);
        store.linkPatient(OTHER_ORG, "other-org-subject", PATIENT);
        store.addUnit(unit("f0000000-0000-0000-0000-000000000001", OTHER_ORG, "Foreign Lab", true, "lab"));
        store.addRelationship(new EligibleRelationship("rel-other-org", OTHER_ORG, PATIENT,
                "f0000000-0000-0000-0000-000000000001", ConnectionContext.ORDER, "foreign-ref", true, null,
                false));
        PatientUnitConnection foreign = connectInOrg(OTHER_ORG, "other-org-subject",
                request(PATIENT, "f0000000-0000-0000-0000-000000000001", "order", "foreign-ref"));

        assertEquals(404, assertThrows(ApiException.class,
                () -> service.requireActiveConnectionById(PATIENT, foreign.id())).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.requireUsableConnection(PATIENT, foreign.id())).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.revoke(foreign.id())).status());
    }

    @Test
    void invitationExpiringAtTheCurrentInstantIsNotUsable() {
        store.addRelationship(relationship("rel-exact-expiry", PATIENT, OTHER_UNIT,
                ConnectionContext.INVITATION, "exact-expiry", true, NOW, false));

        ApiException error = assertThrows(ApiException.class,
                () -> service.connect(request(PATIENT, OTHER_UNIT, "invitation", "exact-expiry")));

        assertEquals(422, error.status());
        assertEquals("NO_ELIGIBLE_RELATIONSHIP", error.code());
        assertTrue(store.connectionsFor(ORG, PATIENT).isEmpty());
    }

    @Test
    void invitationExpiringAfterCurrentInstantIsUsableAtMidnightUtcBoundary() {
        InMemoryMessagingStore midnightStore = new InMemoryMessagingStore();
        Instant midnightUtc = Instant.parse("2026-03-29T00:00:00Z");
        CareUnitDirectoryService midnightService = new CareUnitDirectoryService(midnightStore,
                new MessagingActions(), Clock.fixed(midnightUtc, ZoneOffset.UTC));
        midnightStore.addMember(ORG, SUBJECT, "patient", true);
        midnightStore.addPatient(ORG, PATIENT);
        midnightStore.linkPatient(ORG, SUBJECT, PATIENT);
        midnightStore.addUnit(unit(OTHER_UNIT, ORG, "Synthetic Radiology", true, "radiology"));
        midnightStore.addRelationship(new EligibleRelationship("rel-midnight", ORG, PATIENT, OTHER_UNIT,
                ConnectionContext.INVITATION, "midnight-ref", true, midnightUtc.plusSeconds(1), false));

        PatientUnitConnection connection = midnightService.connect(
                request(PATIENT, OTHER_UNIT, "invitation", "midnight-ref"));

        assertEquals(ConnectionState.ACTIVE, connection.state());
        assertEquals(midnightUtc, connection.verifiedAt());
        assertEquals(midnightUtc, connection.createdAt());
    }

    @Test
    void concurrentConnectWithSameReferenceReturnsTheOriginalConnection() throws Exception {
        store.addRelationship(relationship("rel-concurrent", PATIENT, OTHER_UNIT, ConnectionContext.ORDER,
                "concurrent-ref", true, null, false));
        ConnectRequest concurrentRequest = request(PATIENT, OTHER_UNIT, "order", "concurrent-ref");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<PatientUnitConnection> first = pool.submit(() -> connectAsSubject(concurrentRequest));
            Future<PatientUnitConnection> second = pool.submit(() -> connectAsSubject(concurrentRequest));
            PatientUnitConnection firstConnection = first.get(5, TimeUnit.SECONDS);
            PatientUnitConnection secondConnection = second.get(5, TimeUnit.SECONDS);
            assertEquals(firstConnection.id(), secondConnection.id());
            assertEquals(1, store.connectionsFor(ORG, PATIENT).stream()
                    .filter(connection -> "concurrent-ref".equals(connection.contextReference()))
                    .count());
        } finally {
            pool.shutdownNow();
        }
    }

    private PatientUnitConnection connectAsSubject(ConnectRequest request) {
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGING", "corr-1"));
        try {
            return service.connect(request);
        } finally {
            TenantContext.clear();
        }
    }

    private PatientUnitConnection connectInOrg(String organizationId, String subject, ConnectRequest request) {
        TenantContext.set(new TenantContext(organizationId, subject, "PATIENT_MESSAGING", "corr-foreign"));
        try {
            return service.connect(request);
        } finally {
            TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGING", "corr-1"));
        }
    }

    private PatientUnitConnection connectAs(String subject, ConnectRequest request) {
        TenantContext.set(new TenantContext(ORG, subject, "PATIENT_MESSAGING", "corr-1"));
        try {
            return service.connect(request);
        } finally {
            TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGING", "corr-1"));
        }
    }

    private static CareUnit unit(String id, String org, String name, boolean active, String unitKey) {
        return new CareUnit(id, org, "facility-1", name, List.of("collection", "results"), active, unitKey);
    }

    private static EligibleRelationship relationship(String id, String patient, String unit,
                                                     ConnectionContext context, String reference,
                                                     boolean active, Instant expiresAt, boolean consumed) {
        return new EligibleRelationship(id, ORG, patient, unit, context, reference, active, expiresAt, consumed);
    }

    private static ConnectRequest request(String patient, String unit, String context, String reference) {
        return new ConnectRequest(patient, unit, context, reference);
    }
}
