package com.aurevia.messaging.flows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.flows.PatientFlowContract.AppLocale;
import com.aurevia.messaging.flows.PatientFlowContract.AppPlatform;
import com.aurevia.messaging.flows.PatientFlowContract.FlowAudit;
import com.aurevia.messaging.flows.PatientFlowContract.FlowPresentation;
import com.aurevia.messaging.flows.PatientFlowContract.NoticeKind;
import com.aurevia.messaging.flows.PatientFlowContract.PresentationQuery;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link PatientFlowPresentationService} (MSG-01, ARC-02).
 *
 * <p>These tests lock in the existing fail-closed, tenant-scoped and
 * server-validated behavior. They use only synthetic identifiers and fixed
 * clocks. Cases with no real service input (version precondition, idempotency
 * key, role field, date/time-zone math) are mapped to the nearest real
 * protection and documented in the notes; no fabricated passing test is added
 * for behavior the service does not have.</p>
 */
class PatientFlowPresentationServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-user";
    private static final String OTHER_SUBJECT = "other-user";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");
    private static final String LONG_VALUE = "x".repeat(10000);

    private InMemoryFlowPolicyStore store;
    private PatientFlowPresentationService service;

    /** Seed synthetic tenant policies, memberships and approved notices. */
    @BeforeEach
    void setUp() {
        store = new InMemoryFlowPolicyStore();
        service = new PatientFlowPresentationService(store, Clock.fixed(NOW, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_FLOW_PRESENTATION", "corr-edge"));
        store.addMember(ORG, SUBJECT, true);
        store.addMember(OTHER_ORG, OTHER_SUBJECT, true);
        store.setPolicyVersion(ORG, AppLocale.EN, AppPlatform.ANDROID, 7);
        store.setPolicyVersion(ORG, AppLocale.AR, AppPlatform.IOS, 9);
        store.setPolicyVersion(OTHER_ORG, AppLocale.EN, AppPlatform.ANDROID, 99);
        store.setApprovedNotices(ORG, List.of(NoticeKind.NEW_MESSAGE, NoticeKind.REAUTH_REQUIRED));
        store.setApprovedNotices(OTHER_ORG, List.of(NoticeKind.APPOINTMENT_STATUS));
    }

    /** Clear the thread-bound tenant context after each test. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void presentationRejectsNullEmptyBlankAndMaxLengthLocale() {
        assertInvalidPresentation(new PresentationQuery(null, "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery("", "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery("   ", "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery(LONG_VALUE, "ios", "UTC"));
    }

    @Test
    void presentationRejectsNullEmptyBlankAndMaxLengthPlatform() {
        assertInvalidPresentation(new PresentationQuery("en", null, "UTC"));
        assertInvalidPresentation(new PresentationQuery("en", "", "UTC"));
        assertInvalidPresentation(new PresentationQuery("en", "   ", "UTC"));
        assertInvalidPresentation(new PresentationQuery("en", LONG_VALUE, "UTC"));
    }

    @Test
    void presentationRejectsNullEmptyBlankAndMaxLengthTimeZone() {
        assertInvalidPresentation(new PresentationQuery("en", "ios", null));
        assertInvalidPresentation(new PresentationQuery("en", "ios", ""));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "   "));
        assertInvalidPresentation(new PresentationQuery("en", "ios", LONG_VALUE));
    }

    @Test
    void presentationRejectsArabicRtlMarkAndEmojiInLocale() {
        assertInvalidPresentation(new PresentationQuery("ar\u200F", "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery("العربية", "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery("🙂", "ios", "UTC"));
        assertInvalidPresentation(new PresentationQuery("en\u200F", "ios", "UTC"));
    }

    @Test
    void presentationRejectsArabicRtlMarkAndEmojiInPlatform() {
        assertInvalidPresentation(new PresentationQuery("en", "ios\u200F", "UTC"));
        assertInvalidPresentation(new PresentationQuery("en", "آي‌أو‌إس", "UTC"));
        assertInvalidPresentation(new PresentationQuery("en", "🙂", "UTC"));
    }

    @Test
    void presentationRejectsArabicRtlMarkEmojiAndOffsetLikeTimeZone() {
        assertInvalidPresentation(new PresentationQuery("en", "ios", "منطقة/الرياض"));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "UTC\u200F"));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "🙂"));
        // Offset-like values are not IANA region IDs in ZoneId.getAvailableZoneIds().
        assertInvalidPresentation(new PresentationQuery("en", "ios", "+02:00"));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "UTC+02:00"));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "GMT+02:00"));
        assertInvalidPresentation(new PresentationQuery("en", "ios", "Mars/Phobos"));
    }

    @Test
    void presentationAcceptsValidIanaZonesIncludingDstRegions() {
        FlowPresentation utc = service.presentation(new PresentationQuery("en", "android", "UTC"));
        assertEquals("UTC", utc.timeZoneContext());
        assertEquals(ORG, utc.organizationId());
        assertEquals(7, utc.policyVersion());

        FlowPresentation newYork = service.presentation(new PresentationQuery("en", "android", "America/New_York"));
        assertEquals("America/New_York", newYork.timeZoneContext());

        FlowPresentation auckland = service.presentation(new PresentationQuery("en", "android", "Pacific/Auckland"));
        assertEquals("Pacific/Auckland", auckland.timeZoneContext());

        FlowPresentation riyadh = service.presentation(new PresentationQuery("ar", "ios", "Asia/Riyadh"));
        assertEquals("Asia/Riyadh", riyadh.timeZoneContext());
        assertTrue(riyadh.rtl());

        assertEquals(4, store.auditEvents(ORG).size());
        assertTrue(store.auditEvents(ORG).stream().allMatch(audit -> "SUCCESS".equals(audit.outcome())));
    }

    @Test
    void presentationDeniesSubjectWithNoActiveMembershipInCurrentOrg() {
        store.addMember(ORG, SUBJECT, false);
        ApiException denied = assertThrows(ApiException.class,
                () -> service.presentation(new PresentationQuery("en", "android", "UTC")));
        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());
        assertEquals("FORBIDDEN", store.auditEvents(ORG).get(0).outcome());
        assertEquals("FLOW_PRESENTATION", store.auditEvents(ORG).get(0).action());
    }

    @Test
    void presentationDeniesMemberOfOtherOrgOnlyAndKeepsTenantIsolation() {
        TenantContext.set(new TenantContext(ORG, OTHER_SUBJECT, "PATIENT_FLOW_PRESENTATION", "corr-other"));
        ApiException denied = assertThrows(ApiException.class,
                () -> service.presentation(new PresentationQuery("en", "android", "UTC")));
        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());
        assertEquals("FORBIDDEN", store.auditEvents(ORG).get(0).outcome());
        assertTrue(store.auditEvents(OTHER_ORG).isEmpty());
    }

    @Test
    void presentationResolvesPolicyAndNoticesOnlyForCurrentTenant() {
        FlowPresentation result = service.presentation(new PresentationQuery("en", "android", "UTC"));
        assertEquals(ORG, result.organizationId());
        assertEquals(7, result.policyVersion());
        assertEquals(List.of(NoticeKind.NEW_MESSAGE, NoticeKind.REAUTH_REQUIRED), result.noticeKinds());
        assertFalse(result.noticeKinds().contains(NoticeKind.APPOINTMENT_STATUS));
        assertTrue(store.auditEvents(OTHER_ORG).isEmpty());
    }

    @Test
    void identicalPresentationRequestsReturnEqualServerResolvedResult() {
        PresentationQuery query = new PresentationQuery("en", "android", "UTC");
        FlowPresentation first = service.presentation(query);
        FlowPresentation second = service.presentation(query);
        assertEquals(first, second);
        assertEquals(7, first.policyVersion());
        assertEquals(7, second.policyVersion());
        assertEquals(2, store.auditEvents(ORG).size());
    }

    @Test
    void concurrentPresentationRequestsStayTenantScopedAndDeterministic() throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicReference<FlowPresentation> first = new AtomicReference<>();
        AtomicReference<FlowPresentation> second = new AtomicReference<>();
        AtomicReference<Throwable> failure = new AtomicReference<>();

        Thread t1 = new Thread(() -> runPresentation(ready, start, first, failure));
        Thread t2 = new Thread(() -> runPresentation(ready, start, second, failure));
        t1.start();
        t2.start();
        assertTrue(ready.await(5, TimeUnit.SECONDS));
        start.countDown();
        t1.join(5000);
        t2.join(5000);
        assertFalse(t1.isAlive());
        assertFalse(t2.isAlive());
        if (failure.get() != null) {
            throw new AssertionError("concurrent presentation failed", failure.get());
        }

        assertNotNull(first.get());
        assertEquals(first.get(), second.get());
        assertEquals(ORG, first.get().organizationId());
        assertEquals(7, first.get().policyVersion());
        assertTrue(store.auditEvents(OTHER_ORG).isEmpty());
    }

    @Test
    void notificationTextRejectsNullEmptyBlankMaxLengthEmojiAndRtlLocale() {
        assertInvalidNotificationText("new_message", null);
        assertInvalidNotificationText("new_message", "");
        assertInvalidNotificationText("new_message", "   ");
        assertInvalidNotificationText("new_message", LONG_VALUE);
        assertInvalidNotificationText("new_message", "🙂");
        assertInvalidNotificationText("new_message", "العربية");
        assertInvalidNotificationText("new_message", "en\u200F");
    }

    @Test
    void notificationTextRejectsNullEmptyBlankMaxLengthEmojiAndRtlKind() {
        assertInvalidNotificationText(null, "en");
        assertInvalidNotificationText("", "en");
        assertInvalidNotificationText("   ", "en");
        assertInvalidNotificationText(LONG_VALUE, "en");
        assertInvalidNotificationText("🙂", "en");
        assertInvalidNotificationText("رسالة", "en");
        assertInvalidNotificationText("new_message\u200F", "en");
    }

    @Test
    void notificationTextRejectsUnapprovedAndUnknownKinds() {
        ApiException unapproved = assertThrows(ApiException.class,
                () -> service.notificationText("appointment_status", "en"));
        assertEquals(422, unapproved.status());
        assertEquals("INVALID_INPUT", unapproved.code());
        assertEquals("INVALID_INPUT", store.auditEvents(ORG).get(0).outcome());
        assertEquals("FLOW_NOTICE", store.auditEvents(ORG).get(0).action());

        int beforeUnknown = store.auditEvents(ORG).size();
        ApiException unknown = assertThrows(ApiException.class,
                () -> service.notificationText("diagnosis_result", "en"));
        assertEquals(422, unknown.status());
        assertEquals("INVALID_INPUT", unknown.code());
        List<FlowAudit> audits = store.auditEvents(ORG);
        assertEquals(beforeUnknown + 1, audits.size());
        assertEquals("INVALID_INPUT", audits.get(audits.size() - 1).outcome());
        assertEquals("FLOW_NOTICE", audits.get(audits.size() - 1).action());
    }

    @Test
    void notificationTextDeniesMemberOfOtherOrgOnly() {
        TenantContext.set(new TenantContext(ORG, OTHER_SUBJECT, "PATIENT_FLOW_PRESENTATION", "corr-other"));
        ApiException denied = assertThrows(ApiException.class,
                () -> service.notificationText("new_message", "en"));
        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());
        assertEquals("FORBIDDEN", store.auditEvents(ORG).get(0).outcome());
        assertEquals("FLOW_NOTICE", store.auditEvents(ORG).get(0).action());
        assertTrue(store.auditEvents(OTHER_ORG).isEmpty());
    }

    @Test
    void notificationTextDeniesWithoutMembershipAndWithoutContext() {
        store.addMember(ORG, SUBJECT, false);
        ApiException denied = assertThrows(ApiException.class,
                () -> service.notificationText("new_message", "en"));
        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());

        TenantContext.clear();
        ApiException unauthenticated = assertThrows(ApiException.class,
                () -> service.notificationText("new_message", "en"));
        assertEquals(401, unauthenticated.status());
        assertEquals("UNAUTHENTICATED", unauthenticated.code());
    }

    private void runPresentation(CountDownLatch ready, CountDownLatch start,
            AtomicReference<FlowPresentation> target, AtomicReference<Throwable> failure) {
        try {
            TenantContext.set(new TenantContext(ORG, SUBJECT, "PATIENT_FLOW_PRESENTATION", "corr-concurrent"));
            ready.countDown();
            assertTrue(start.await(5, TimeUnit.SECONDS));
            target.set(service.presentation(new PresentationQuery("en", "android", "UTC")));
        } catch (Throwable throwable) {
            failure.compareAndSet(null, throwable);
        } finally {
            TenantContext.clear();
        }
    }

    private void assertInvalidPresentation(PresentationQuery query) {
        int before = store.auditEvents(ORG).size();
        ApiException exception = assertThrows(ApiException.class, () -> service.presentation(query));
        assertEquals(422, exception.status());
        assertEquals("INVALID_INPUT", exception.code());
        List<FlowAudit> audits = store.auditEvents(ORG);
        assertEquals(before + 1, audits.size());
        assertEquals("INVALID_INPUT", audits.get(audits.size() - 1).outcome());
        assertEquals("FLOW_PRESENTATION", audits.get(audits.size() - 1).action());
    }

    private void assertInvalidNotificationText(String kind, String locale) {
        int before = store.auditEvents(ORG).size();
        ApiException exception = assertThrows(ApiException.class, () -> service.notificationText(kind, locale));
        assertEquals(422, exception.status());
        assertEquals("INVALID_INPUT", exception.code());
        List<FlowAudit> audits = store.auditEvents(ORG);
        assertEquals(before + 1, audits.size());
        assertEquals("INVALID_INPUT", audits.get(audits.size() - 1).outcome());
        assertEquals("FLOW_NOTICE", audits.get(audits.size() - 1).action());
    }
}
