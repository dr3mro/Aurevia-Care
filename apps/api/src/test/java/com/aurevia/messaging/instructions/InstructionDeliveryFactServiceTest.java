package com.aurevia.messaging.instructions;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import com.aurevia.messaging.instructions.InstructionContract.ContextType;
import com.aurevia.messaging.instructions.InstructionContract.Fact;
import com.aurevia.messaging.instructions.InstructionContract.FactType;
import com.aurevia.messaging.instructions.InstructionContract.Kind;
import com.aurevia.messaging.instructions.InstructionContract.ReplaceRequest;
import com.aurevia.messaging.instructions.InstructionContract.Revision;
import com.aurevia.messaging.instructions.InstructionContract.SendRequest;
import com.aurevia.messaging.instructions.InstructionContract.State;
import com.aurevia.messaging.instructions.InstructionContract.WithdrawRequest;
import com.aurevia.messaging.instructions.InstructionNotificationPort.Outcome;
import com.aurevia.messaging.instructions.InstructionStore.InMemory;
import com.aurevia.tenant.TenantContext;

/**
 * MSG-05 acceptance for the delivery outcome fact: dispatch and delivery are separate
 * records. Every command leaves a durable delivery fact, whether the notification port
 * accepts it, refuses it or throws. All fixtures are synthetic and the clock is fixed.
 */
class InstructionDeliveryFactServiceTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CONNECTION = "conn-lab-1";
    private static final String UNIT = "unit-lab";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");

    private InMemory store;
    private InstructionService service;

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    /** Build a service with either the production local adapter or a deterministic fake port. */
    private void fixture(InstructionNotificationPort port) {
        store = new InMemory();
        Clock fixed = Clock.fixed(NOW, ZoneOffset.UTC);
        service = port == null
                ? new InstructionService(store, new InstructionActions(), fixed)
                : new InstructionService(store, new InstructionActions(), port, fixed);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
    }

    private static void bind(String org, String subject) {
        TenantContext.set(new TenantContext(org, subject, "MSG04", "corr-1"));
    }

    private static SendRequest sendRequest() {
        return new SendRequest(PATIENT, CONNECTION, UNIT, null, Kind.COLLECTION,
                "Morning collection", "Please fast before 9am, 5 mL sample.", "en",
                "2026-11-20T09:00:00Z", ContextType.ORDER, "order-1", List.of("doc-a"));
    }

    private static ReplaceRequest replaceRequest() {
        return new ReplaceRequest("Updated collection", "Please fast after midnight instead.",
                "en", null, List.of(), "site rescheduled the collection");
    }

    private List<FactType> types(String threadId) {
        return store.facts(threadId).stream().map(Fact::type).toList();
    }

    /** Test port with a fixed disposition; it never opens a network connection. */
    private static final class RecordingPort implements InstructionNotificationPort {

        private final Outcome outcome;
        private final boolean throwing;
        private final List<InstructionNotice> notices = new ArrayList<>();

        private RecordingPort(Outcome outcome, boolean throwing) {
            this.outcome = outcome;
            this.throwing = throwing;
        }

        @Override
        public Outcome send(InstructionNotice notice) {
            notices.add(notice);
            if (throwing) {
                throw new IllegalStateException("push transport unavailable");
            }
            return outcome;
        }
    }

    @Test
    void defaultAdapterAppendsDeliveredAfterDispatchedOnSend() {
        fixture(null);
        Revision sent = service.send(sendRequest());
        assertEquals(State.SENT, sent.state());
        assertEquals(1, sent.revision());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERED),
                types(sent.threadId()));
        Fact delivered = store.facts(sent.threadId()).get(2);
        assertEquals(1, delivered.revision());
        assertEquals(PATIENT, delivered.recipient());
        assertNull(delivered.note(), "the delivery outcome is the typed fact, not clinical text");
    }

    @Test
    void defaultAdapterAppendsDeliveredAfterDispatchedOnReplace() {
        fixture(null);
        Revision first = service.send(sendRequest());
        Revision second = service.replace(first.threadId(), replaceRequest(), 1);
        assertEquals(2, second.revision());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERED,
                FactType.REPLACED, FactType.SUPERSEDED, FactType.DISPATCHED, FactType.DELIVERED),
                types(first.threadId()));
        Fact delivered = store.facts(first.threadId()).get(6);
        assertEquals(2, delivered.revision());
        assertEquals(PATIENT, delivered.recipient());
    }

    @Test
    void defaultAdapterAppendsDeliveredAfterWithdrawnOnWithdraw() {
        fixture(null);
        Revision sent = service.send(sendRequest());
        Revision withdrawn = service.withdraw(sent.threadId(),
                new WithdrawRequest("ordered in error"), 1);
        assertEquals(State.WITHDRAWN, withdrawn.state());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERED,
                FactType.WITHDRAWN, FactType.DELIVERED), types(sent.threadId()));
        Fact delivery = store.facts(sent.threadId()).get(4);
        assertEquals(1, delivery.revision());
        assertEquals(PATIENT, delivery.recipient());
        assertNull(delivery.note());
    }

    @Test
    void failedPortOnSendRecordsDeliveryFailedWithoutAdvancingRevision() {
        fixture(new RecordingPort(Outcome.FAILED, false));
        Revision sent = service.send(sendRequest());
        assertEquals(State.SENT, sent.state());
        assertEquals(1, sent.revision());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERY_FAILED),
                types(sent.threadId()));
        Fact failed = store.facts(sent.threadId()).get(2);
        assertEquals(1, failed.revision());
        assertEquals(PATIENT, failed.recipient());
        assertNull(failed.note());
    }

    @Test
    void failedPortOnReplaceRecordsDeliveryFailedAtNewRevisionAndSupersedesPrior() {
        fixture(new RecordingPort(Outcome.FAILED, false));
        Revision first = service.send(sendRequest());
        Revision second = service.replace(first.threadId(), replaceRequest(), 1);
        assertEquals(2, second.revision());
        Revision prior = store.history(first.threadId()).get(0);
        assertEquals(State.SUPERSEDED, prior.state());
        assertEquals(Integer.valueOf(2), prior.supersededBy());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERY_FAILED,
                FactType.REPLACED, FactType.SUPERSEDED, FactType.DISPATCHED,
                FactType.DELIVERY_FAILED), types(first.threadId()));
        assertEquals(2, store.facts(first.threadId()).get(6).revision());
    }

    @Test
    void failedPortOnWithdrawRecordsDeliveryFailedWithoutNewRevision() {
        fixture(new RecordingPort(Outcome.FAILED, false));
        Revision sent = service.send(sendRequest());
        Revision withdrawn = service.withdraw(sent.threadId(),
                new WithdrawRequest("ordered in error"), 1);
        assertEquals(State.WITHDRAWN, withdrawn.state());
        assertEquals(1, withdrawn.revision());
        assertEquals(1, store.history(sent.threadId()).size());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERY_FAILED,
                FactType.WITHDRAWN, FactType.DELIVERY_FAILED), types(sent.threadId()));
    }

    @Test
    void portThrowsRecordsDeliveryFailedAndCommandStillSucceeds() {
        RecordingPort port = new RecordingPort(null, true);
        fixture(port);
        Revision sent = assertDoesNotThrow(() -> service.send(sendRequest()));
        assertEquals(State.SENT, sent.state());
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERY_FAILED),
                types(sent.threadId()));
        assertEquals(1, port.notices.size());
        assertNotNull(port.notices.get(0));
        assertTrue(store.facts(sent.threadId()).stream()
                .noneMatch(fact -> fact.note() != null && fact.note().contains("push transport unavailable")));
        assertNull(store.facts(sent.threadId()).get(2).note());
    }

    @Test
    void noticeNeverCarriesPatientOrClinicalDetail() {
        RecordingPort port = new RecordingPort(Outcome.DELIVERED, false);
        fixture(port);
        Revision sent = service.send(sendRequest());
        service.replace(sent.threadId(), replaceRequest(), 1);
        service.withdraw(sent.threadId(), new WithdrawRequest("ordered in error"), 2);
        assertEquals(3, port.notices.size());
        for (InstructionNotice notice : port.notices) {
            assertFalse(notice.reveals(PATIENT));
            assertFalse(notice.reveals("Morning collection"));
            assertFalse(notice.reveals("Please fast before 9am, 5 mL sample."));
            assertFalse(notice.reveals("site rescheduled the collection"));
            assertFalse(notice.reveals("ordered in error"));
        }
    }

    @Test
    void deliveryFactRemainsInTheSendingTenant() {
        fixture(null);
        Revision sent = service.send(sendRequest());
        bind(ORG_B, "clinician-b");
        assertTrue(store.facts(sent.threadId()).isEmpty());
        bind(ORG_A, "clinician-a");
        assertEquals(List.of(FactType.SENT, FactType.DISPATCHED, FactType.DELIVERED),
                types(sent.threadId()));
    }

    @Test
    void localAdapterAndNoticeArePhiFree() {
        LocalInstructionNotificationAdapter adapter = new LocalInstructionNotificationAdapter();
        InstructionNotice notice = InstructionNotice.instructionUpdate();
        assertEquals(Outcome.DELIVERED, adapter.send(notice));
        assertFalse(notice.reveals(null));
        assertFalse(notice.reveals("   "));
        assertFalse(notice.reveals("synthetic-clinical-detail"));
        assertTrue(notice.reveals(InstructionNotice.GENERIC_TITLE));
        assertTrue(notice.reveals(InstructionNotice.GENERIC_BODY));
        assertTrue(notice.reveals(InstructionNotice.GENERIC_LINK));
    }
}
