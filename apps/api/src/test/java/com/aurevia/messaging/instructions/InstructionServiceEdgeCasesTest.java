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

import com.aurevia.api.ApiException;
import com.aurevia.messaging.instructions.InstructionContract.ContextType;
import com.aurevia.messaging.instructions.InstructionContract.Kind;
import com.aurevia.messaging.instructions.InstructionContract.ReplaceRequest;
import com.aurevia.messaging.instructions.InstructionContract.SendRequest;
import com.aurevia.messaging.instructions.InstructionContract.State;
import com.aurevia.messaging.instructions.InstructionContract.WithdrawRequest;
import com.aurevia.messaging.instructions.InstructionStore.InMemory;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case acceptance for MSG-04 instructions (MSG-01, ARC-02). These tests
 * exercise real service behavior only: input bounds, Unicode text, role/tenant
 * denial, stale versions, and time normalization. No idempotency-key input and
 * no facility-timezone field exist on the instruction API, so those cases are
 * mapped to the nearest real behavior and noted as N/A in the task evidence.
 */
class InstructionServiceEdgeCasesTest {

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

    private void fixture() {
        store = new InMemory();
        service = new InstructionService(store, new InstructionActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        bind(ORG_A, "admin-a");
        store.seedMember("admin-a", List.of("tenant_admin"));
        store.seedMember("clinician-a", List.of("clinician"));
        store.seedMember("finance-a", List.of("finance"));
        store.seedUnitStaff("clinician-a", UNIT);
        store.seedConnection(CONNECTION, PATIENT, UNIT);
    }

    private void bind(String org, String subject) {
        TenantContext.set(new TenantContext(org, subject, "MSG04", "corr-1"));
    }

    private SendRequest freeText(String title, String text, String dueAt) {
        return new SendRequest(PATIENT, CONNECTION, UNIT, null, Kind.GENERAL,
                title, text, "en", dueAt, null, null, List.of());
    }

    @Test
    void nullEmptyWhitespaceAndMaxLengthTitleAreValidatedByService() {
        fixture();
        bind(ORG_A, "clinician-a");
        ApiException nullTitle = assertThrows(ApiException.class,
                () -> service.send(freeText(null, "body", null)));
        assertEquals(422, nullTitle.status());
        assertEquals("INVALID_TITLE", nullTitle.code());

        ApiException emptyTitle = assertThrows(ApiException.class,
                () -> service.send(freeText("", "body", null)));
        assertEquals(422, emptyTitle.status());
        assertEquals("INVALID_TITLE", emptyTitle.code());

        ApiException whitespaceTitle = assertThrows(ApiException.class,
                () -> service.send(freeText("   ", "body", null)));
        assertEquals(422, whitespaceTitle.status());
        assertEquals("INVALID_TITLE", whitespaceTitle.code());

        ApiException tooLongTitle = assertThrows(ApiException.class,
                () -> service.send(freeText("t".repeat(121), "body", null)));
        assertEquals(422, tooLongTitle.status());
        assertEquals("INVALID_TITLE", tooLongTitle.code());

        String maxTitle = "t".repeat(120);
        var sent = service.send(freeText(maxTitle, "body", null));
        assertEquals(maxTitle, sent.title());
    }

    @Test
    void nullEmptyWhitespaceAndMaxLengthBodyAreValidatedByService() {
        fixture();
        bind(ORG_A, "clinician-a");
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.send(freeText("title", null, null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.send(freeText("title", "", null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.send(freeText("title", "   ", null))).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.send(freeText("title", "b".repeat(2001), null))).code());

        String maxBody = "b".repeat(2000);
        var sent = service.send(freeText("title", maxBody, null));
        assertEquals(maxBody, sent.text());
    }

    @Test
    void nullEmptyWhitespaceAndMaxLengthReasonAreValidatedOnReplaceAndWithdraw() {
        fixture();
        bind(ORG_A, "clinician-a");
        var sent = service.send(freeText("title", "body", null));

        // Replace validates title/text/reason (all required, bounded).
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest(null, "b", "en", null, List.of(), "reason"), 1)).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest(" ", "b", "en", null, List.of(), "reason"), 1)).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", null, "en", null, List.of(), "reason"), 1)).code());
        assertEquals("INVALID_TEXT", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", " ", "en", null, List.of(), "reason"), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", "b", "en", null, List.of(), null), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", "b", "en", null, List.of(), " "), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", "b", "en", null, List.of(), "r".repeat(501)), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.withdraw(sent.threadId(), new WithdrawRequest(null), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.withdraw(sent.threadId(), new WithdrawRequest(""), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.withdraw(sent.threadId(), new WithdrawRequest("   "), 1)).code());
        assertEquals("INVALID_REASON", assertThrows(ApiException.class,
                () -> service.withdraw(sent.threadId(),
                        new WithdrawRequest("r".repeat(501)), 1)).code());

        String maxReason = "r".repeat(500);
        var replaced = service.replace(sent.threadId(),
                new ReplaceRequest("t2", "b2", "en", null, List.of(), maxReason), 1);
        assertEquals(State.SENT, replaced.state());
        var withdrawn = service.withdraw(sent.threadId(), new WithdrawRequest(maxReason), 2);
        assertEquals(maxReason, withdrawn.withdrawalReason());
    }

    @Test
    void nullEmptyAndWhitespaceIdentifiersAreRejectedByService() {
        fixture();
        bind(ORG_A, "clinician-a");
        assertEquals("INVALID_PATIENTID", assertThrows(ApiException.class,
                () -> service.send(new SendRequest(null, CONNECTION, UNIT, null, Kind.GENERAL,
                        "t", "b", "en", null, null, null, List.of()))).code());
        assertEquals("INVALID_PATIENTID", assertThrows(ApiException.class,
                () -> service.send(new SendRequest("  ", CONNECTION, UNIT, null, Kind.GENERAL,
                        "t", "b", "en", null, null, null, List.of()))).code());
        assertEquals("INVALID_CONNECTIONID", assertThrows(ApiException.class,
                () -> service.send(new SendRequest(PATIENT, "", UNIT, null, Kind.GENERAL,
                        "t", "b", "en", null, null, null, List.of()))).code());
        assertEquals("INVALID_UNITID", assertThrows(ApiException.class,
                () -> service.send(new SendRequest(PATIENT, CONNECTION, "   ", null, Kind.GENERAL,
                        "t", "b", "en", null, null, null, List.of()))).code());
        // A non-null but blank templateId is invalid (null means free text).
        assertEquals("INVALID_TEMPLATEID", assertThrows(ApiException.class,
                () -> service.send(new SendRequest(PATIENT, CONNECTION, UNIT, " ", null,
                        null, null, null, null, null, null, List.of()))).code());
    }

    @Test
    void arabicRtlMarkAndEmojiArePreservedInTextFields() {
        fixture();
        bind(ORG_A, "clinician-a");
        String title = "تعليمات \u200F😀";
        String body = "يرجى الصيام قبل الفحص \u200F🙂";
        String reason = "تحديث \u200F✅";
        var sent = service.send(new SendRequest(PATIENT, CONNECTION, UNIT, null, Kind.GENERAL,
                title, body, "ar", null, null, null, List.of()));
        assertEquals(title, sent.title());
        assertEquals(body, sent.text());
        assertEquals("ar", sent.language());

        var replaced = service.replace(sent.threadId(),
                new ReplaceRequest(title + " 2", body + " 2", "ar", null, List.of(), reason), 1);
        assertEquals(title + " 2", replaced.title());
        assertEquals(body + " 2", replaced.text());
        assertEquals("ar", replaced.language());

        var withdrawn = service.withdraw(sent.threadId(), new WithdrawRequest(reason), 2);
        assertEquals(reason, withdrawn.withdrawalReason());
    }

    @Test
    void financeRoleIsDeniedForDefineSendReplaceWithdrawAndRead() {
        fixture();
        bind(ORG_A, "admin-a");
        service.defineTemplate(new InstructionContract.DefineTemplateRequest(UNIT, "tmpl-1",
                Kind.GENERAL, "Title", "Body", "en", false, null));

        bind(ORG_A, "clinician-a");
        var sent = service.send(freeText("title", "body", null));

        bind(ORG_A, "finance-a");
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(UNIT, "tmpl-2",
                        Kind.GENERAL, "Title", "Body", "en", false, null))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.send(freeText("title", "body", null))).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.replace(sent.threadId(),
                        new ReplaceRequest("t", "b", "en", null, List.of(), "reason"), 1)).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.withdraw(sent.threadId(), new WithdrawRequest("reason"), 1)).status());
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.get(sent.threadId())).status());
        // listForPatient is also a READ action; finance has no READ permission.
        assertEquals(403, assertThrows(ApiException.class,
                () -> service.listForPatient(PATIENT)).status());
    }

    @Test
    void crossTenantReplaceWithdrawAndReadLookLikeNotFound() {
        fixture();
        bind(ORG_A, "clinician-a");
        var sent = service.send(freeText("title", "body", null));

        bind(ORG_B, "clinician-b");
        store.seedMember("clinician-b", List.of("clinician"));
        store.seedUnitStaff("clinician-b", UNIT);
        store.seedConnectionOrg(ORG_B, CONNECTION, PATIENT, UNIT);

        ApiException read = assertThrows(ApiException.class, () -> service.get(sent.threadId()));
        assertEquals(404, read.status());
        assertEquals("NOT_FOUND", read.code());

        ApiException replace = assertThrows(ApiException.class, () -> service.replace(sent.threadId(),
                new ReplaceRequest("t", "b", "en", null, List.of(), "reason"), 1));
        assertEquals(404, replace.status());
        assertEquals("NOT_FOUND", replace.code());

        ApiException withdraw = assertThrows(ApiException.class, () -> service.withdraw(sent.threadId(),
                new WithdrawRequest("reason"), 1));
        assertEquals(404, withdraw.status());
        assertEquals("NOT_FOUND", withdraw.code());

        // Cross-tenant list must not reveal org A threads (tenant-scoped store).
        assertTrue(service.listForPatient(PATIENT).isEmpty());
    }

    @Test
    void replaceWithStaleVersionFailsWithPreconditionError() {
        fixture();
        bind(ORG_A, "clinician-a");
        var sent = service.send(freeText("title", "body", null));

        ApiException stale = assertThrows(ApiException.class, () -> service.replace(sent.threadId(),
                new ReplaceRequest("t2", "b2", "en", null, List.of(), "reason"), 2));
        assertEquals(412, stale.status());
        assertEquals("STALE_VERSION", stale.code());
    }

    @Test
    void repeatedIdenticalSendCreatesDistinctThreadsBecauseNoIdempotencyKeyExists() {
        fixture();
        bind(ORG_A, "clinician-a");
        SendRequest request = freeText("same title", "same body", null);
        var first = service.send(request);
        var second = service.send(request);

        // No idempotency-key input exists on the send request/store API. The real
        // behavior is non-deduped creation with a random thread id per send.
        assertNotEquals(first.threadId(), second.threadId());
        assertEquals(1, first.revision());
        assertEquals(1, second.revision());
        assertEquals(2, service.listForPatient(PATIENT).size());
    }

    @Test
    void actionDueAtAcceptsMidnightUtcAndNormalizesOffsetInstant() {
        fixture();
        bind(ORG_A, "clinician-a");
        var midnight = service.send(freeText("midnight", "body", "2026-11-20T00:00:00Z"));
        assertEquals(Instant.parse("2026-11-20T00:00:00Z"), midnight.actionDueAt());

        // Offset instant normalizes to the same UTC Instant (2026-11-19T23:00:00Z),
        // which is still after NOW (2026-11-19T10:00:00Z). No facility-timezone
        // field exists; Instant.parse is the real normalization boundary.
        var offset = service.send(freeText("offset", "body", "2026-11-20T01:00:00+02:00"));
        assertEquals(Instant.parse("2026-11-19T23:00:00Z"), offset.actionDueAt());
        assertTrue(offset.actionDueAt().isAfter(NOW));
    }

    @Test
    void emptyInvalidPastAndNowActionDueAtAreRejectedButNullIsAllowed() {
        fixture();
        bind(ORG_A, "clinician-a");
        // Null means no due date (optional field) - real behavior.
        var noDue = service.send(freeText("no due", "body", null));
        assertEquals(null, noDue.actionDueAt());

        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> service.send(freeText("t", "b", ""))).code());
        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> service.send(freeText("t", "b", "   "))).code());
        assertEquals("INVALID_ACTIONDUEAT", assertThrows(ApiException.class,
                () -> service.send(freeText("t", "b", "not-an-instant"))).code());
        ApiException past = assertThrows(ApiException.class,
                () -> service.send(freeText("t", "b", "2026-11-18T10:00:00Z")));
        assertEquals(422, past.status());
        assertEquals("INVALID_ACTIONDUEAT", past.code());
        // Equal to NOW is not in the future (dueAt requires due.isAfter(now)).
        ApiException equalToNow = assertThrows(ApiException.class,
                () -> service.send(freeText("t", "b", "2026-11-19T10:00:00Z")));
        assertEquals(422, equalToNow.status());
        assertEquals("INVALID_ACTIONDUEAT", equalToNow.code());
    }

    @Test
    void maxLengthKeysAreAcceptedByService() {
        fixture();
        bind(ORG_A, "admin-a");
        String maxUnit = "u".repeat(64);
        String maxTemplate = "t".repeat(63) + "1";
        // 64-char lowercase keys are within the KEY_PATTERN bound.
        var template = service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                maxUnit, maxTemplate, Kind.GENERAL, "Title", "Body", "en", false, null));
        assertEquals(maxUnit, template.unitId());
        assertEquals(maxTemplate, template.id());
    }

    @Test
    void defineTemplateRejectsNullEmptyAndOverlongInputs() {
        fixture();
        bind(ORG_A, "admin-a");
        assertEquals("INVALID_UNITID", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        null, "tmpl-x", Kind.GENERAL, "Title", "Body", "en", false, null))).code());
        assertEquals("INVALID_TEMPLATEID", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        UNIT, " ", Kind.GENERAL, "Title", "Body", "en", false, null))).code());
        assertEquals("INVALID_TITLE", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        UNIT, "tmpl-x", Kind.GENERAL, "", "Body", "en", false, null))).code());
        assertEquals("INVALID_BODY", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        UNIT, "tmpl-x", Kind.GENERAL, "Title", " ", "en", false, null))).code());
        assertEquals("INVALID_BODY", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        UNIT, "tmpl-x", Kind.GENERAL, "Title", "b".repeat(2001), "en", false, null))).code());
        assertEquals("INVALID_LANGUAGE", assertThrows(ApiException.class,
                () -> service.defineTemplate(new InstructionContract.DefineTemplateRequest(
                        UNIT, "tmpl-x", Kind.GENERAL, "Title", "Body", "english", false, null))).code());
    }
}
