package com.aurevia.messaging.instructions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.instructions.InstructionContract.ContextType;
import com.aurevia.messaging.instructions.InstructionContract.DefineTemplateRequest;
import com.aurevia.messaging.instructions.InstructionContract.Kind;
import com.aurevia.messaging.instructions.InstructionContract.ReplaceRequest;
import com.aurevia.messaging.instructions.InstructionContract.SendRequest;
import com.aurevia.messaging.instructions.InstructionContract.State;
import com.aurevia.messaging.instructions.InstructionContract.WithdrawRequest;
import com.aurevia.messaging.instructions.InstructionStore.InMemory;
import com.aurevia.tenant.TenantContext;

/**
 * Controller-level edge cases for MSG-04 typed patient instructions (MSG-01,
 * ARC-02). These tests exercise real behavior through
 * {@link InstructionController} routes with synthetic tenant context: input
 * validation (422), wrong-role denial (403), cross-tenant concealment (404 /
 * empty list), stale-version precondition (412), Unicode preservation, and
 * time normalization. No idempotency-key field and no facility-time-zone field
 * exist on the instruction API; those required cases are mapped to the nearest
 * real behavior and documented as N/A in task notes.
 */
class InstructionControllerEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String CONNECTION = "conn-lab-1";
    private static final String UNIT = "unit-lab";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");

    @AfterEach
    void clear() {
        TenantContext.clear();
    }

    private InstructionController controller(InMemory store) {
        return new InstructionController(new InstructionService(store, new InstructionActions(),
                Clock.fixed(NOW, ZoneOffset.UTC)));
    }

    private void bind(String org, String subject) {
        TenantContext.set(new TenantContext(org, subject, "MSG04", "corr-1"));
    }

    private SendRequest freeText(String patientId, String connectionId, String unitId,
                                 String title, String text, String dueAt) {
        return new SendRequest(patientId, connectionId, unitId, null, Kind.GENERAL,
                title, text, "en", dueAt, null, null, List.of());
    }

    private String sendThread(InstructionController controller) {
        return controller.send(freeText(PATIENT, CONNECTION, UNIT, "Title", "Body", null))
                .getBody().threadId();
    }

    @Test
    void defineTemplateRejectsNullEmptyWhitespaceAndOverlongInputs() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "admin-a");
        store.seedMember("admin-a", List.of("tenant_admin"));

        assertEquals("INVALID_UNITID", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(null, "tmpl-1",
                        Kind.GENERAL, "Title", "Body", "en", false, null))).code());
        assertEquals("INVALID_TEMPLATEID", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, " ",
                        Kind.GENERAL, "Title", "Body", "en", false, null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                        Kind.GENERAL, "", "Body", "en", false, null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                        Kind.GENERAL, "t".repeat(121), "Body", "en", false, null))).code());
        assertEquals("INVALID_BODY", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                        Kind.GENERAL, "Title", "   ", "en", false, null))).code());
        assertEquals("INVALID_BODY", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                        Kind.GENERAL, "Title", "b".repeat(2001), "en", false, null))).code());
        assertEquals("INVALID_LANGUAGE", assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                        Kind.GENERAL, "Title", "Body", "english", false, null))).code());
    }

    @Test
    void defineTemplateAcceptsMaxLengthKeysAndText() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "admin-a");
        store.seedMember("admin-a", List.of("tenant_admin"));

        String maxUnit = "u".repeat(64);
        String maxTemplate = "t".repeat(63) + "1";
        String maxTitle = "a".repeat(120);
        String maxBody = "b".repeat(2000);
        var response = controller.defineTemplate(new DefineTemplateRequest(maxUnit, maxTemplate,
                Kind.GENERAL, maxTitle, maxBody, "en", false, null));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(maxUnit, response.getBody().unitId());
        assertEquals(maxTemplate, response.getBody().id());
        assertEquals(maxTitle, response.getBody().title());
        assertEquals(maxBody, response.getBody().body());
    }

    @Test
    void sendRejectsNullEmptyWhitespaceAndOverlongTextAndIds() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        assertEquals("INVALID_PATIENTID", assertThrows(ApiException.class,
                () -> controller.send(freeText(null, CONNECTION, UNIT, "t", "b", null))).code());
        assertEquals("INVALID_PATIENTID", assertThrows(ApiException.class,
                () -> controller.send(freeText("  ", CONNECTION, UNIT, "t", "b", null))).code());
        assertEquals("INVALID_CONNECTIONID", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, "", UNIT, "t", "b", null))).code());
        assertEquals("INVALID_UNITID", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, "   ", "t", "b", null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, null, "b", null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "", "b", null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "   ", "b", null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t".repeat(121), "b", null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", null, null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "", null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "   ", null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b".repeat(2001), null))).code());
        // Null templateId means free text; a blank/non-null templateId is invalid.
        assertEquals("INVALID_TEMPLATEID", assertThrows(ApiException.class,
                () -> controller.send(new SendRequest(PATIENT, CONNECTION, UNIT, " ", null,
                        null, null, null, null, null, null, List.of()))).code());
    }

    @Test
    void sendAcceptsMaxLengthText() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        String maxTitle = "t".repeat(120);
        String maxBody = "b".repeat(2000);
        var response = controller.send(freeText(PATIENT, CONNECTION, UNIT, maxTitle, maxBody, null));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(maxTitle, response.getBody().title());
        assertEquals(maxBody, response.getBody().text());
    }

    @Test
    void replaceRejectsNullEmptyWhitespaceAndOverlongInputs() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
        String threadId = sendThread(controller);

        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest(null, "b", "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest(" ", "b", "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t".repeat(121), "b", "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", null, "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "   ", "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b".repeat(2001), "en", null, List.of(), "reason"), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b", "en", null, List.of(), null), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b", "en", null, List.of(), " "), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b", "en", null, List.of(), "r".repeat(501)), "\"1\"")).code());
    }

    @Test
    void withdrawRejectsNullEmptyWhitespaceAndOverlongReason() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
        String threadId = sendThread(controller);

        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest(null), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest(""), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest("   "), "\"1\"")).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest("r".repeat(501)), "\"1\"")).code());
    }

    @Test
    void replaceAndWithdrawAcceptMaxLengthReason() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
        String threadId = sendThread(controller);

        String maxReason = "r".repeat(500);
        String maxTitle = "t".repeat(120);
        String maxBody = "b".repeat(2000);
        var replaced = controller.replace(threadId,
                new ReplaceRequest(maxTitle, maxBody, "en", null, List.of(), maxReason), "\"1\"");
        assertEquals(2, replaced.revision());
        assertEquals(maxTitle, replaced.title());
        assertEquals(maxBody, replaced.text());

        var withdrawn = controller.withdraw(threadId, new WithdrawRequest(maxReason), "\"2\"");
        assertEquals(State.WITHDRAWN, withdrawn.state());
        assertEquals(maxReason, withdrawn.withdrawalReason());
    }

    @Test
    void arabicRtlMarkAndEmojiArePreservedThroughControllerRoutes() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "admin-a");
        store.seedMember("admin-a", List.of("tenant_admin"));
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        String title = "تعليمات \u200F😀";
        String body = "يرجى الصيام قبل الفحص \u200F🙂";
        String reason = "تحديث \u200F✅";

        var template = controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-rtl",
                Kind.GENERAL, title, body, "ar", false, null)).getBody();
        assertEquals(title, template.title());
        assertEquals(body, template.body());
        assertEquals("ar", template.language());

        bind(ORG_A, "clinician-a");
        var sent = controller.send(new SendRequest(PATIENT, CONNECTION, UNIT, null, Kind.GENERAL,
                title, body, "ar", null, null, null, List.of())).getBody();
        assertEquals(title, sent.title());
        assertEquals(body, sent.text());
        assertEquals("ar", sent.language());

        var replaced = controller.replace(sent.threadId(),
                new ReplaceRequest(title + " 2", body + " 2", "ar", null, List.of(), reason), "\"1\"");
        assertEquals(title + " 2", replaced.title());
        assertEquals(body + " 2", replaced.text());
        assertEquals("ar", replaced.language());
        assertEquals(reason, store.facts(sent.threadId()).stream()
                .filter(f -> f.type() == InstructionContract.FactType.REPLACED)
                .findFirst().orElseThrow().note());

        var withdrawn = controller.withdraw(sent.threadId(), new WithdrawRequest(reason), "\"2\"");
        assertEquals(State.WITHDRAWN, withdrawn.state());
        assertEquals(reason, withdrawn.withdrawalReason());
    }

    @Test
    void financeRoleIsDeniedOnEveryControllerRoute() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "admin-a");
        store.seedMember("admin-a", List.of("tenant_admin"));
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedMember("finance-a", List.of("finance"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-1",
                Kind.GENERAL, "Title", "Body", "en", false, null));

        bind(ORG_A, "clinician-a");
        String threadId = sendThread(controller);

        bind(ORG_A, "finance-a");
        ApiException defineDenied = assertThrows(ApiException.class,
                () -> controller.defineTemplate(new DefineTemplateRequest(UNIT, "tmpl-2",
                        Kind.GENERAL, "Title", "Body", "en", false, null)));
        assertEquals(403, defineDenied.status());
        assertEquals("FORBIDDEN", defineDenied.code());

        ApiException sendDenied = assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", null)));
        assertEquals(403, sendDenied.status());
        assertEquals("FORBIDDEN", sendDenied.code());

        ApiException replaceDenied = assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b", "en", null, List.of(), "reason"), "\"1\""));
        assertEquals(403, replaceDenied.status());
        assertEquals("FORBIDDEN", replaceDenied.code());

        ApiException withdrawDenied = assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest("reason"), "\"1\""));
        assertEquals(403, withdrawDenied.status());
        assertEquals("FORBIDDEN", withdrawDenied.code());

        ApiException getDenied = assertThrows(ApiException.class, () -> controller.get(threadId));
        assertEquals(403, getDenied.status());
        assertEquals("FORBIDDEN", getDenied.code());

        ApiException listDenied = assertThrows(ApiException.class,
                () -> controller.listForPatient(PATIENT));
        assertEquals(403, listDenied.status());
        assertEquals("FORBIDDEN", listDenied.code());
    }

    @Test
    void crossTenantIdentifierLooksLikeNotFoundOrEmptyList() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
        String threadId = sendThread(controller);

        // Org B caller has READ/WITHDRAW permission and active membership, but the
        // thread belongs to org A. Tenant-scoped lookup must conceal existence (404).
        bind(ORG_B, "clinician-b");
        store.seedMember("clinician-b", List.of("clinician"));
        store.seedUnitStaff("clinician-b", UNIT);
        store.seedConnectionOrg(ORG_B, CONNECTION, PATIENT, UNIT);

        ApiException get = assertThrows(ApiException.class, () -> controller.get(threadId));
        assertEquals(404, get.status());
        assertEquals("NOT_FOUND", get.code());

        ApiException replace = assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t", "b", "en", null, List.of(), "reason"), "\"1\""));
        assertEquals(404, replace.status());
        assertEquals("NOT_FOUND", replace.code());

        ApiException withdraw = assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest("reason"), "\"1\""));
        assertEquals(404, withdraw.status());
        assertEquals("NOT_FOUND", withdraw.code());

        // Cross-tenant list uses tenant-scoped store and must not reveal org A threads.
        assertTrue(controller.listForPatient(PATIENT).isEmpty());
    }

    @Test
    void staleVersionIsRejectedOnReplaceAndWithdraw() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
        String threadId = sendThread(controller);

        ApiException staleReplace = assertThrows(ApiException.class,
                () -> controller.replace(threadId,
                        new ReplaceRequest("t2", "b2", "en", null, List.of(), "reason"), "\"2\""));
        assertEquals(412, staleReplace.status());
        assertEquals("STALE_VERSION", staleReplace.code());

        ApiException staleWithdraw = assertThrows(ApiException.class,
                () -> controller.withdraw(threadId, new WithdrawRequest("reason"), "\"2\""));
        assertEquals(412, staleWithdraw.status());
        assertEquals("STALE_VERSION", staleWithdraw.code());
    }

    @Test
    void repeatedIdenticalSendCreatesDistinctThreadsNoIdempotencyKey() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        // No idempotency-key field exists on SendRequest/store API. Nearest real
        // behavior: two identical sequential sends create distinct threads.
        SendRequest request = freeText(PATIENT, CONNECTION, UNIT, "same title", "same body", null);
        var first = controller.send(request).getBody();
        var second = controller.send(request).getBody();

        assertNotEquals(first.threadId(), second.threadId());
        assertEquals(1, first.revision());
        assertEquals(1, second.revision());
        assertEquals(2, controller.listForPatient(PATIENT).size());
    }

    @Test
    void actionDueAtMidnightUtcAcceptedAndOffsetNormalizesToUtc() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        var midnight = controller.send(freeText(PATIENT, CONNECTION, UNIT, "midnight", "body",
                "2026-11-20T00:00:00Z")).getBody();
        assertEquals(Instant.parse("2026-11-20T00:00:00Z"), midnight.actionDueAt());

        // Offset instant normalizes to UTC Instant (real Instant.parse behavior).
        // No facility-timezone field exists; DST/local facility timezone is N/A.
        var offset = controller.send(freeText(PATIENT, CONNECTION, UNIT, "offset", "body",
                "2026-11-20T01:00:00+02:00")).getBody();
        assertEquals(Instant.parse("2026-11-19T23:00:00Z"), offset.actionDueAt());
        assertTrue(offset.actionDueAt().isAfter(NOW));
    }

    @Test
    void actionDueAtNullAllowedButInvalidPastAndNowRejected() {
        InMemory store = new InMemory();
        InstructionController controller = controller(store);
        bind(ORG_A, "clinician-a");
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);

        var noDue = controller.send(freeText(PATIENT, CONNECTION, UNIT, "no due", "body", null)).getBody();
        assertEquals(null, noDue.actionDueAt());

        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", ""))).code());
        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", "   "))).code());
        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", "not-an-instant"))).code());

        ApiException past = assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", "2026-11-18T10:00:00Z")));
        assertEquals(422, past.status());
        assertEquals("INVALID_ACTIONDUEAT", past.code());

        // Equal to NOW is not in the future (dueAt requires due.isAfter(now)).
        ApiException equalToNow = assertThrows(ApiException.class,
                () -> controller.send(freeText(PATIENT, CONNECTION, UNIT, "t", "b", "2026-11-19T10:00:00Z")));
        assertEquals(422, equalToNow.status());
        assertEquals("INVALID_ACTIONDUEAT", equalToNow.code());
    }
}
