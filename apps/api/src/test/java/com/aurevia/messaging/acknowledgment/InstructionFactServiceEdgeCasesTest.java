package com.aurevia.messaging.acknowledgment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.acknowledgment.InstructionFacts.AcknowledgeCommand;
import com.aurevia.messaging.acknowledgment.InstructionFacts.Acknowledgment;
import com.aurevia.messaging.acknowledgment.InstructionFacts.FollowUp;
import com.aurevia.messaging.acknowledgment.InstructionFacts.FollowUpState;
import com.aurevia.messaging.acknowledgment.InstructionFacts.Publication;
import com.aurevia.messaging.acknowledgment.InstructionFacts.PublishCommand;
import com.aurevia.messaging.acknowledgment.InstructionFacts.ResolveCommand;
import com.aurevia.messaging.acknowledgment.InstructionFacts.RetryCommand;
import com.aurevia.messaging.acknowledgment.InstructionFacts.ViewCommand;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link InstructionFactService} at the domain boundary.
 *
 * <p>Cases map to real service inputs only (UUID identifiers, bounded
 * contentRef/clientId/reason, positive revision, optional ISO-8601
 * acknowledgment due instant). The service has no If-Match version, no
 * facility-timezone field, and no thread-race idempotency path; the "same time"
 * idempotency case is modeled with a deterministic lost-reservation store and
 * timezone/date cases assert {@link Instant#parse(String)} normalization used by
 * the service. All identifiers and text are synthetic (MSG-01, ARC-02).</p>
 */
class InstructionFactServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-user";
    private static final String OTHER_SUBJECT = "other-patient-user";
    private static final String STAFF = "unit-staff-1";
    private static final String OTHER_STAFF = "unit-staff-2";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String OTHER_PATIENT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String UNIT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String OTHER_UNIT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String INSTRUCTION = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    private static final String CORRELATION = "corr-edge-msg05";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private InMemoryInstructionFactStore store;
    private InstructionFactService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryInstructionFactStore();
        service = new InstructionFactService(store, new InstructionFactActions(),
                testTransactions(), Clock.fixed(NOW, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGE", CORRELATION));
        store.addMember(ORG, SUBJECT, "patient", true);
        store.addMember(ORG, OTHER_SUBJECT, "patient", true);
        store.addMember(ORG, STAFF, "lab_collector", true);
        store.addMember(ORG, OTHER_STAFF, "lab_collector", true);
        store.addMember(ORG, "tenant-admin", "tenant_admin", true);
        store.linkPatient(ORG, SUBJECT, PATIENT);
        store.linkPatient(ORG, OTHER_SUBJECT, OTHER_PATIENT);
        store.addConnection(ORG, PATIENT, UNIT, true);
        store.addConnection(ORG, OTHER_PATIENT, OTHER_UNIT, true);
        store.assignStaffUnit(ORG, STAFF, UNIT);
        store.assignStaffUnit(ORG, OTHER_STAFF, OTHER_UNIT);
    }

    private static TransactionTemplate testTransactions() {
        return new TransactionTemplate(new AbstractPlatformTransactionManager() {
            @Override
            protected Object doGetTransaction() {
                return new Object();
            }

            @Override
            protected void doBegin(Object transaction, TransactionDefinition definition) {
                // No-op: the in-memory store is not a transactional resource.
            }

            @Override
            protected void doCommit(DefaultTransactionStatus status) {
                // No-op.
            }

            @Override
            protected void doRollback(DefaultTransactionStatus status) {
                // No-op: tests simulate rollback in the store wrapper when needed.
            }
        });
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void invalidNullEmptyWhitespaceAndOversizeInputsAreRejected() {
        asStaff();
        assertEquals("INVALID_INSTRUCTIONID", assertThrows(ApiException.class,
                () -> service.publish(publish(null, PATIENT, UNIT, 1, "ref", "client-1"))).code());
        assertEquals("INVALID_INSTRUCTIONID", assertThrows(ApiException.class,
                () -> service.publish(publish("not-a-uuid", PATIENT, UNIT, 1, "ref", "client-1"))).code());
        assertEquals("INVALID_PATIENTID", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, " ", UNIT, 1, "ref", "client-1"))).code());
        assertEquals("INVALID_UNITID", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, "", 1, "ref", "client-1"))).code());
        assertEquals("INVALID_CONTENTREF", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, null, "client-1"))).code());
        assertEquals("INVALID_CONTENTREF", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "   ", "client-1"))).code());
        assertEquals("INVALID_CONTENTREF", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "x".repeat(129), "client-1"))).code());
        assertEquals("INVALID_CLIENTID", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "ref", ""))).code());
        assertEquals("INVALID_CLIENTID", assertThrows(ApiException.class,
                () -> service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "ref", "x".repeat(129)))).code());
        assertEquals("INVALID_REVISION", assertThrows(ApiException.class,
                () -> service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 0, "ref", false,
                        null, false, "client-1"))).code());

        service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "ref", "client-ok"));
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.resolveFollowUp(new ResolveCommand(INSTRUCTION, 1, null))).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.resolveFollowUp(new ResolveCommand(INSTRUCTION, 1, "   "))).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.resolveFollowUp(new ResolveCommand(INSTRUCTION, 1, "x".repeat(257)))).code());
        assertTrue(store.auditEvents(ORG).stream().noneMatch(event -> "DENIED".equals(event.outcome())
                && "FOLLOW_UP_RESOLVE".equals(event.action())));
    }

    @Test
    void maxLengthAndUnicodeTextAreAcceptedAndStoredAsIs() {
        asStaff();
        String contentRef = maxBoundaryContentRef();
        String clientId = "id-" + "ب".repeat(125); // 3 + 125 = 128 code units
        assertEquals(128, contentRef.length());
        assertEquals(128, clientId.length());

        Publication publication = service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 1,
                contentRef, false, null, false, clientId));
        assertEquals(contentRef,
                store.instruction(ORG, INSTRUCTION, 1).orElseThrow().contentRef());
        assertEquals(1, publication.revision());

        // A due instant with an explicit offset is normalized by Instant.parse (no facility timezone field exists).
        String dueAtOffset = "2026-03-29T01:30:00+02:00";
        String dueAtMidnight = "2026-11-19T00:00:00Z";
        service.publish(new PublishCommand("11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                contentRef, true, dueAtOffset, false, "client-offset"));
        assertEquals(Instant.parse(dueAtOffset),
                store.instruction(ORG, "11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa", 1).orElseThrow().acknowledgmentDueAt());
        service.publish(new PublishCommand("22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                contentRef, true, dueAtMidnight, false, "client-midnight"));
        assertEquals(Instant.parse(dueAtMidnight),
                store.instruction(ORG, "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa", 1).orElseThrow().acknowledgmentDueAt());

        // Max-length reason (256) with Arabic/RTL/emoji is accepted and stored unchanged.
        service.publish(new PublishCommand("33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                contentRef, true, NOW.minusSeconds(60).toString(), false, "client-resolve"));
        service.overdueFollowUps(UNIT);
        String reason = "تم\u200F😀" + "ر".repeat(251); // 1+1+1+2 + 251 = 256 UTF-16 code units
        assertEquals(256, reason.length());
        FollowUp resolved = service.resolveFollowUp(new ResolveCommand(
                "33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa", 1, reason));
        assertEquals(FollowUpState.RESOLVED, resolved.state());
        assertEquals(reason, resolved.reason());
    }

    @Test
    void emojiLengthUsesUtf16UnitsAndOverMaxIsRejected() {
        asStaff();
        String accepted = "😀".repeat(64); // 128 UTF-16 code units
        assertEquals(128, accepted.length());
        service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, accepted, "client-emoji"));
        assertEquals(accepted, store.instruction(ORG, INSTRUCTION, 1).orElseThrow().contentRef());

        String rejected = "😀".repeat(64) + "x"; // 129 UTF-16 code units
        ApiException error = assertThrows(ApiException.class,
                () -> service.publish(publish("44444444-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                        rejected, "client-emoji-too-long")));
        assertEquals(422, error.status());
        assertEquals("INVALID_CONTENTREF", error.code());
    }

    @Test
    void wrongRoleIsDeniedForPatientAndStaffOnlyActions() {
        asStaff();
        service.publish(publish(INSTRUCTION, PATIENT, UNIT, 1, "ref", "client-1"));

        asPatient();
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.retryDispatch(new RetryCommand(INSTRUCTION, 1, "retry-1"))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.overdueFollowUps(UNIT)).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.publish(publish("55555555-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                        "ref", "client-patient"))).status());

        asStaff();
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.markFirstView(new ViewCommand(INSTRUCTION, 1, "view-1"))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.acknowledge(new AcknowledgeCommand(INSTRUCTION, 1, "ack-1"))).status());

        TenantContext.set(new TenantContext(ORG, "tenant-admin", "PATIENT_MESSAGE", CORRELATION));
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.publish(publish("66666666-aaaa-aaaa-aaaa-aaaaaaaaaaaa", PATIENT, UNIT, 1,
                        "ref", "client-admin"))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.markFirstView(new ViewCommand(INSTRUCTION, 1, "view-admin"))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.acknowledge(new AcknowledgeCommand(INSTRUCTION, 1, "ack-admin"))).status());
    }

    @Test
    void otherTenantIdentifiersAreConcealedAsNotFound() {
        asStaff();
        service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 1, "ref", true,
                NOW.plusSeconds(60).toString(), false, "client-1"));
        store.putFollowUpIfAbsent(ORG, new InstructionFacts.FollowUp(ORG, INSTRUCTION, 1, UNIT,
                NOW, FollowUpState.ROUTED, null, null, null));

        store.addMember(OTHER_ORG, STAFF, "lab_collector", true);
        store.addMember(OTHER_ORG, SUBJECT, "patient", true);
        store.assignStaffUnit(OTHER_ORG, STAFF, UNIT);
        store.linkPatient(OTHER_ORG, SUBJECT, PATIENT);
        store.addConnection(OTHER_ORG, PATIENT, UNIT, true);

        TenantContext.set(new TenantContext(OTHER_ORG, STAFF, "PATIENT_MESSAGE", CORRELATION));
        assertEquals(404, assertThrows(ApiException.class, () -> service.facts(INSTRUCTION)).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.retryDispatch(new RetryCommand(INSTRUCTION, 1, "retry-x"))).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.resolveFollowUp(new ResolveCommand(INSTRUCTION, 1, "cross-tenant"))).status());

        TenantContext.set(new TenantContext(OTHER_ORG, SUBJECT, "PATIENT_MESSAGE", CORRELATION));
        assertEquals(404, assertThrows(ApiException.class, () -> service.facts(INSTRUCTION)).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.markFirstView(new ViewCommand(INSTRUCTION, 1, "view-x"))).status());
        assertEquals(404, assertThrows(ApiException.class,
                () -> service.acknowledge(new AcknowledgeCommand(INSTRUCTION, 1, "ack-x"))).status());

        assertTrue(store.firstViews(OTHER_ORG, INSTRUCTION, 1, SUBJECT).isEmpty());
        assertTrue(store.acknowledgments(OTHER_ORG, INSTRUCTION, 1).isEmpty());
        assertTrue(store.dispatches(OTHER_ORG, INSTRUCTION, 1).isEmpty());
    }

    @Test
    void lostIdempotencyReservationFailsClosedForDispatchAndAcknowledgment() {
        RaceStore raceStore = new RaceStore();
        InstructionFactService raceService = new InstructionFactService(raceStore,
                new InstructionFactActions(), testTransactions(), Clock.fixed(NOW, ZoneOffset.UTC));
        raceStore.addMember(ORG, STAFF, "lab_collector", true);
        raceStore.assignStaffUnit(ORG, STAFF, UNIT);
        raceStore.addMember(ORG, SUBJECT, "patient", true);
        raceStore.linkPatient(ORG, SUBJECT, PATIENT);
        raceStore.addConnection(ORG, PATIENT, UNIT, true);
        raceStore.putInstruction(ORG, new InstructionFacts.Instruction(INSTRUCTION, ORG, PATIENT, UNIT, 1,
                "ref", true, NOW.plusSeconds(60)));
        raceStore.putPublication(ORG, new Publication(ORG, INSTRUCTION, 1, STAFF, NOW));

        TenantContext.set(new TenantContext(ORG, STAFF, "PATIENT_MESSAGE", CORRELATION));
        ApiException dispatchConflict = assertThrows(ApiException.class,
                () -> raceService.retryDispatch(new RetryCommand(INSTRUCTION, 1, "retry-race")));
        assertEquals(409, dispatchConflict.status());
        assertEquals("CONFLICT", dispatchConflict.code());
        assertTrue(raceStore.dispatches(ORG, INSTRUCTION, 1).isEmpty());

        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGE", CORRELATION));
        ApiException ackConflict = assertThrows(ApiException.class,
                () -> raceService.acknowledge(new AcknowledgeCommand(INSTRUCTION, 1, "ack-race")));
        assertEquals(409, ackConflict.status());
        assertEquals("CONFLICT", ackConflict.code());
        assertTrue(raceStore.acknowledgments(ORG, INSTRUCTION, 1).isEmpty());
    }

    private static String maxBoundaryContentRef() {
        // 64 emoji = 128 UTF-16 code units (Java String.length), the real service limit.
        String value = "😀".repeat(64);
        assertEquals(128, value.length());
        return value;
    }

    private static PublishCommand publish(String instructionId, String patientId, String unitId,
                                          int revision, String contentRef, String clientId) {
        return new PublishCommand(instructionId, patientId, unitId, revision, contentRef, false, null,
                false, clientId);
    }

    private void asStaff() {
        TenantContext.set(new TenantContext(ORG, STAFF, "PATIENT_MESSAGE", CORRELATION));
    }

    private void asPatient() {
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_MESSAGE", CORRELATION));
    }

    /** Synthetic store that loses an idempotency reservation race. */
    private static final class RaceStore extends InMemoryInstructionFactStore {
        @Override
        public boolean putClientDigest(String organizationId, String subject, String action,
                                       String clientId, String digest) {
            return false;
        }
    }

    @Test
    void staleRevisionIsRejectedForPublishAndAcknowledgment() {
        asStaff();
        service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 2, "ref-v2", true,
                NOW.plusSeconds(60).toString(), false, "client-v2"));

        ApiException stalePublish = assertThrows(ApiException.class,
                () -> service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 1, "ref-v1", true,
                        NOW.plusSeconds(60).toString(), false, "client-v1")));
        assertEquals(409, stalePublish.status());
        assertEquals("STALE_REVISION", stalePublish.code());
        assertTrue(store.instruction(ORG, INSTRUCTION, 1).isEmpty());
        assertTrue(store.publications(ORG, INSTRUCTION, 1).isEmpty());

        asStaff();
        service.publish(new PublishCommand(INSTRUCTION, PATIENT, UNIT, 3, "ref-v3", true,
                NOW.plusSeconds(60).toString(), false, "client-v3"));
        asPatient();
        ApiException staleAck = assertThrows(ApiException.class,
                () -> service.acknowledge(new AcknowledgeCommand(INSTRUCTION, 2, "ack-stale")));
        assertEquals(409, staleAck.status());
        assertEquals("STALE_REVISION", staleAck.code());
        assertTrue(store.acknowledgments(ORG, INSTRUCTION, 2).isEmpty());
    }

    @Test
    void sameIdempotencyKeyTwiceReturnsOriginalWithoutDuplicatingFacts() {
        asStaff();
        PublishCommand publish = new PublishCommand(INSTRUCTION, PATIENT, UNIT, 1, "ref", true,
                NOW.plusSeconds(60).toString(), true, "client-pub");
        Publication firstPublish = service.publish(publish);
        Publication secondPublish = service.publish(publish);
        assertEquals(firstPublish, secondPublish);
        assertEquals(1, store.publications(ORG, INSTRUCTION, 1).size());
        assertEquals(1, store.dispatches(ORG, INSTRUCTION, 1).size());

        RetryCommand retry = new RetryCommand(INSTRUCTION, 1, "retry-same");
        InstructionFacts.Dispatch firstDispatch = service.retryDispatch(retry);
        InstructionFacts.Dispatch secondDispatch = service.retryDispatch(retry);
        assertEquals(firstDispatch, secondDispatch);
        assertEquals(2, store.dispatches(ORG, INSTRUCTION, 1).size()); // original + one retry

        asPatient();
        AcknowledgeCommand ack = new AcknowledgeCommand(INSTRUCTION, 1, "ack-same");
        Acknowledgment firstAck = service.acknowledge(ack);
        Acknowledgment secondAck = service.acknowledge(ack);
        assertEquals(firstAck, secondAck);
        assertEquals(1, store.acknowledgments(ORG, INSTRUCTION, 1).size());
    }
}
