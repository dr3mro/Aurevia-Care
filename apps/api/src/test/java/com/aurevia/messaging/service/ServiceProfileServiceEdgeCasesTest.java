package com.aurevia.messaging.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.service.ServiceProfileContract.LocalizedText;
import com.aurevia.messaging.service.ServiceProfileContract.ProfileStatus;
import com.aurevia.messaging.service.ServiceProfileContract.PublishProfileRequest;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceAvailability;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceHours;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceProfile;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceWindow;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link ServiceProfileService} (MSG-01/ARC-02).
 *
 * <p>These tests exercise input validation, tenant concealment, role denials and
 * timezone boundaries that the baseline {@link ServiceProfileServiceTest} does
 * not cover. Every fixture is synthetic and every assertion matches behavior the
 * service has today; no production code is changed.</p>
 */
class ServiceProfileServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String UNIT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String OTHER_UNIT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String PATIENT_SUBJECT = "patient-user";
    private static final String ADMIN = "tenant-admin";
    private static final String SUPERVISOR = "unit-supervisor";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");
    private static final String PROFILE_ID = "11111111-2222-3333-4444-555555555555";
    private static final String URGENT_CHANNELS_KEY = "msg06.approved_urgent_channels";
    private static final String DOWNTIME_CHANNELS_KEY = "msg06.approved_downtime_channels";

    private InMemoryServiceProfileStore store;
    private ServiceProfileService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryServiceProfileStore();
        service = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-edge"));
        store.addMember(ORG, PATIENT_SUBJECT, "patient", true);
        store.addMember(ORG, ADMIN, "tenant_admin", true);
        store.addMember(ORG, SUPERVISOR, "unit_supervisor", true);
        store.assignUnit(ORG, SUPERVISOR, UNIT);
        store.addMember(OTHER_ORG, PATIENT_SUBJECT, "patient", true);
        store.addUnit(ORG, UNIT);
        store.addUnit(ORG, OTHER_UNIT);
        store.addUnit(OTHER_ORG, UNIT);
        store.seedApprovedChannels(ORG, URGENT_CHANNELS_KEY, "urgent");
        store.seedApprovedChannels(ORG, DOWNTIME_CHANNELS_KEY, "downtime");
        store.linkPatient(ORG, PATIENT_SUBJECT, PATIENT);
        store.addConnection(ORG, PATIENT, UNIT, true);
        store.addProfile(approvedProfile(PROFILE_ID, 1, ORG, UNIT, ADMIN, NOW.minusSeconds(3600)));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void readMethodsRejectNullBlankAndInvalidUnitId() {
        for (String bad : new String[] {null, "", "   ", "not-a-uuid"}) {
            ApiException view = assertThrows(ApiException.class, () -> service.viewProfile(bad), "view " + bad);
            assertEquals(422, view.status());
            assertEquals("INVALID_UNITID", view.code());

            ApiException availability = assertThrows(ApiException.class, () -> service.availability(bad),
                    "availability " + bad);
            assertEquals(422, availability.status());
            assertEquals("INVALID_UNITID", availability.code());

            ApiException history = assertThrows(ApiException.class, () -> service.history(bad), "history " + bad);
            assertEquals(422, history.status());
            assertEquals("INVALID_UNITID", history.code());

            ApiException snapshot = assertThrows(ApiException.class, () -> service.supervisorSnapshot(bad),
                    "snapshot " + bad);
            assertEquals(422, snapshot.status());
            assertEquals("INVALID_UNITID", snapshot.code());
        }
    }

    @Test
    void publishRejectsInvalidTimezone() {
        asAdmin();
        // Fixed offsets are rejected (ZoneOffset instance); IANA regions are required.
        assertPublish422("INVALID_ZONE", publishRequest("+02:00", List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1));
        assertPublish422("INVALID_ZONE", publishRequest("Z", List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1));
        assertPublish422("INVALID_ZONE", publishRequest("Mars/Olympus", List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1));
        assertPublish422("INVALID_ZONE", publishRequest(null, List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1));
        assertPublish422("INVALID_ZONE", publishRequest("   ", List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1));
    }

    @Test
    void publishRejectsInvalidResponseTargetMinutes() {
        asAdmin();
        for (Long bad : new Long[] {null, 0L, -1L, 1441L}) {
            assertPublish422("INVALID_RESPONSETARGETMINUTES", publishRequest("UTC",
                    List.of("FRIDAY|09:00|17:00"), bad, "nurse", List.of("backup"),
                    List.of("collection"), instructions(), "2026-11-19T12:00:00Z", 1));
        }
    }

    @Test
    void publishRejectsInvalidInstructions() {
        asAdmin();
        // empty list (null list cannot be constructed into the record; service rejects empty).
        assertPublish422("INVALID_URGENTINSTRUCTIONS", publishRequest("UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                List.of("collection"), List.of(), "2026-11-19T12:00:00Z", 1));
        // missing Arabic
        assertPublish422("INVALID_URGENTINSTRUCTIONS", publishRequest("UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                List.of("collection"), List.of(new LocalizedText("en", "Call the unit")),
                "2026-11-19T12:00:00Z", 1));
        // missing English
        assertPublish422("INVALID_URGENTINSTRUCTIONS", publishRequest("UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                List.of("collection"), List.of(new LocalizedText("ar", "اتصل بالوحدة")),
                "2026-11-19T12:00:00Z", 1));
    }

    @Test
    void publishRejectsInvalidQueueOwner() {
        asAdmin();
        String tooLong = "q".repeat(129);
        String phiShaped = "owner-12345678";
        for (String bad : new String[] {null, "", "   ", tooLong, phiShaped}) {
            assertPublish422("INVALID_QUEUEOWNER", publishRequest("UTC",
                    List.of("FRIDAY|09:00|17:00"), 30L, bad, List.of("backup"),
                    List.of("collection"), instructions(), "2026-11-19T12:00:00Z", 1));
        }
    }

    @Test
    void publishRejectsInvalidTopic() {
        asAdmin();
        String tooLong = "t".repeat(65);
        String phiShaped = "topic-12345678";
        // empty topics list (service validation) and invalid elements.
        assertPublish422("INVALID_TOPICS", publishRequest("UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                List.of(), instructions(), "2026-11-19T12:00:00Z", 1));
        for (String bad : new String[] {"", "   ", tooLong, phiShaped}) {
            assertPublish422("INVALID_TOPICS", publishRequest("UTC",
                    List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                    List.of(bad), instructions(), "2026-11-19T12:00:00Z", 1));
        }
    }

    @Test
    void publishRejectsInvalidEffectiveFrom() {
        asAdmin();
        for (String bad : new String[] {null, "", "   ", "not-a-date", "2026-11-19"}) {
            assertPublish422("INVALID_EFFECTIVEFROM", publishRequest("UTC",
                    List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                    List.of("collection"), instructions(), bad, 1));
        }
    }

    @Test
    void publishRejectsNegativeExpectedVersion() {
        asAdmin();
        assertPublish422("INVALID_EXPECTEDVERSION", publishRequest("UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                List.of("collection"), instructions(), "2026-11-19T12:00:00Z", -1));
    }

    @Test
    void publishAcceptsMaxLengthSafeTextAndUnicodeFields() {
        asAdmin();
        String maxQueueOwner = "q".repeat(128);
        String maxTopic = "t".repeat(64);
        PublishProfileRequest request = new PublishProfileRequest(UNIT, "UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, maxQueueOwner, List.of("backup"),
                "escalation", "urgent", "downtime", List.of(maxTopic), instructions(),
                "2026-11-19T12:00:00Z", 1);
        ServiceProfile draft = service.publish(request);
        assertEquals(maxQueueOwner, draft.queueOwner());
        assertEquals(List.of(maxTopic), draft.topics());

        // Unicode / RTL mark / emoji accepted and persisted (no PHI digit run).
        String unicodeOwner = "مالك\u200Fطابور🙂";
        String unicodeTopic = "موضوع-مختبر\u200F🧪";
        PublishProfileRequest unicodeRequest = new PublishProfileRequest(UNIT, "UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, unicodeOwner, List.of("backup"),
                "escalation", "urgent", "downtime", List.of(unicodeTopic), instructions(),
                "2026-11-19T12:00:00Z", 2);
        ServiceProfile unicodeDraft = service.publish(unicodeRequest);
        assertEquals(unicodeOwner, unicodeDraft.queueOwner());
        assertEquals(List.of(unicodeTopic), unicodeDraft.topics());
    }

    @Test
    void approveAcceptsUnicodeApprovalNote() {
        asAdmin();
        ServiceProfile draft = service.publish(publishRequest(1));
        TenantContext.set(new TenantContext(ORG, "second-admin", "ADMIN", "corr-approve-unicode"));
        store.addMember(ORG, "second-admin", "tenant_admin", true);
        String unicodeNote = "موافقة\u200F✅";
        ServiceProfile approved = service.approve(draft.id(), draft.version(), unicodeNote);
        assertEquals(ProfileStatus.APPROVED, approved.status());
        assertEquals(unicodeNote, approved.approvalNote());
    }

    @Test
    void wrongRoleReceptionIsDeniedAndAudited() {
        TenantContext.set(new TenantContext(ORG, "reception-user", "PATIENT_MESSAGING", "corr-reception"));
        store.addMember(ORG, "reception-user", "reception", true);

        ApiException availability = assertThrows(ApiException.class, () -> service.availability(UNIT));
        assertEquals(403, availability.status());
        assertEquals("FORBIDDEN", availability.code());

        ApiException history = assertThrows(ApiException.class, () -> service.history(UNIT));
        assertEquals(403, history.status());

        ApiException snapshot = assertThrows(ApiException.class, () -> service.supervisorSnapshot(UNIT));
        assertEquals(403, snapshot.status());

        ApiException publish = assertThrows(ApiException.class, () -> service.publish(publishRequest(1)));
        assertEquals(403, publish.status());

        assertTrue(store.auditEvents(ORG).stream().anyMatch(audit ->
                "AVAILABILITY_VIEW".equals(audit.action()) && "DENIED".equals(audit.outcome())));
        assertTrue(store.auditEvents(ORG).stream().anyMatch(audit ->
                "PROFILE_HISTORY".equals(audit.action()) && "DENIED".equals(audit.outcome())));
        assertTrue(store.auditEvents(ORG).stream().anyMatch(audit ->
                "SUPERVISOR_VIEW".equals(audit.action()) && "DENIED".equals(audit.outcome())));
        assertTrue(store.auditEvents(ORG).stream().anyMatch(audit ->
                "PROFILE_PUBLISH".equals(audit.action()) && "DENIED".equals(audit.outcome())));
    }

    @Test
    void crossTenantIdentifiersAreConcealedAsNotFound() {
        // Same local unit id exists in both orgs; caller in OTHER_ORG has no connection there.
        TenantContext.set(new TenantContext(OTHER_ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-xt-availability"));
        ApiException availability = assertThrows(ApiException.class, () -> service.availability(UNIT));
        assertEquals(404, availability.status());
        assertEquals("NOT_FOUND", availability.code());

        // History: admin in OTHER_ORG querying a unit that exists only in ORG (absent in caller org) is concealed.
        store.addMember(OTHER_ORG, "other-admin", "tenant_admin", true);
        TenantContext.set(new TenantContext(OTHER_ORG, "other-admin", "ADMIN", "corr-xt-history"));
        ApiException history = assertThrows(ApiException.class, () -> service.history(OTHER_UNIT));
        assertEquals(404, history.status());

        // Supervisor snapshot: supervisor in OTHER_ORG querying a unit absent in caller org is concealed.
        store.addMember(OTHER_ORG, "other-supervisor", "unit_supervisor", true);
        TenantContext.set(new TenantContext(OTHER_ORG, "other-supervisor", "SUPERVISION", "corr-xt-supervisor"));
        ApiException snapshot = assertThrows(ApiException.class, () -> service.supervisorSnapshot(OTHER_UNIT));
        assertEquals(404, snapshot.status());

        // Approve: admin in OTHER_ORG cannot see ORG's profile (same local id space isolation).
        TenantContext.set(new TenantContext(OTHER_ORG, "other-admin", "ADMIN", "corr-xt-approve"));
        ApiException approve = assertThrows(ApiException.class, () -> service.approve(PROFILE_ID, 1, "ok"));
        assertEquals(404, approve.status());

        // Publish to other-tenant/existing-other-org unit is concealed.
        PublishProfileRequest request = new PublishProfileRequest(OTHER_UNIT, "UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                "escalation", "urgent", "downtime", List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", 1);
        ApiException publish = assertThrows(ApiException.class, () -> service.publish(request));
        assertEquals(404, publish.status());
    }

    @Test
    void secondPublishWithSameExpectedVersionIsRejectedAsStale() {
        // No idempotency-key input exists on ServiceProfileService; the real
        // protection against a repeated publish is the version precondition.
        asAdmin();
        ServiceProfile first = service.publish(publishRequest(1));
        assertEquals(2, first.version());

        ApiException stale = assertThrows(ApiException.class, () -> service.publish(publishRequest(1)));
        assertEquals(412, stale.status());
        assertEquals("STALE_VERSION", stale.code());
    }

    @Test
    void availabilityUsesFacilityTimeZoneAcrossMidnightAndDstTransitions() {
        // Midnight boundary (America/New_York, EST): Monday 00:00 local is open.
        ServiceProfile midnight = profileWithHours("11111111-2222-3333-4444-888888888881", 10, ORG, UNIT,
                ZoneId.of("America/New_York"),
                List.of(new ServiceWindow(DayOfWeek.MONDAY, LocalTime.of(0, 0), LocalTime.of(6, 0))),
                Instant.parse("2026-11-01T00:00:00Z"));
        store.addProfile(midnight);
        ServiceProfileService nyService = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(Instant.parse("2026-11-16T05:00:00Z"), ZoneOffset.UTC)); // Mon 00:00 EST
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-midnight"));
        ServiceAvailability atMidnight = nyService.availability(UNIT);
        assertTrue(atMidnight.open());
        assertEquals("America/New_York", atMidnight.timeZone());

        // Spring-forward gap (2026-03-08): 02:30 local does not exist; Java shifts start to 03:30 EDT.
        ServiceProfile spring = profileWithHours("11111111-2222-3333-4444-888888888882", 11, ORG, UNIT,
                ZoneId.of("America/New_York"),
                List.of(new ServiceWindow(DayOfWeek.SUNDAY, LocalTime.of(2, 30), LocalTime.of(5, 0))),
                Instant.parse("2026-03-01T00:00:00Z"));
        store.addProfile(spring);
        ServiceProfileService springService = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(Instant.parse("2026-03-08T07:00:00Z"), ZoneOffset.UTC)); // 03:00 EDT (gap)
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-spring-gap"));
        ServiceAvailability inGap = springService.availability(UNIT);
        assertFalse(inGap.open());
        assertEquals(Instant.parse("2026-03-08T07:30:00Z"), inGap.nextHandlingAt()); // shifted start

        ServiceProfileService springOpen = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(Instant.parse("2026-03-08T08:00:00Z"), ZoneOffset.UTC)); // 04:00 EDT
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-spring-open"));
        assertTrue(springOpen.availability(UNIT).open());

        // Fall-back overlap (2026-11-01): 01:30 local occurs twice; earlier offset (EDT) is used.
        ServiceProfile fall = profileWithHours("11111111-2222-3333-4444-888888888883", 12, ORG, UNIT,
                ZoneId.of("America/New_York"),
                List.of(new ServiceWindow(DayOfWeek.SUNDAY, LocalTime.of(1, 30), LocalTime.of(1, 45))),
                Instant.parse("2026-10-01T00:00:00Z"));
        store.addProfile(fall);
        ServiceProfileService fallFirst = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(Instant.parse("2026-11-01T05:35:00Z"), ZoneOffset.UTC)); // 01:35 EDT (first)
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-fall-first"));
        assertTrue(fallFirst.availability(UNIT).open());

        ServiceProfileService fallSecond = new ServiceProfileService(store, new ServiceProfileActions(),
                Clock.fixed(Instant.parse("2026-11-01T06:35:00Z"), ZoneOffset.UTC)); // 01:35 EST (second)
        TenantContext.set(new TenantContext(ORG, PATIENT_SUBJECT, "PATIENT_MESSAGING", "corr-fall-second"));
        ServiceAvailability second = fallSecond.availability(UNIT);
        assertFalse(second.open());
        assertNotNull(second.nextHandlingAt());
    }

    @Test
    void publishAcceptsMidnightEffectiveFrom() {
        asAdmin();
        PublishProfileRequest request = new PublishProfileRequest(UNIT, "UTC",
                List.of("FRIDAY|09:00|17:00"), 30L, "nurse", List.of("backup"),
                "escalation", "urgent", "downtime", List.of("collection"), instructions(),
                "2026-11-19T00:00:00Z", 1);
        ServiceProfile draft = service.publish(request);
        assertEquals(Instant.parse("2026-11-19T00:00:00Z"), draft.effectiveFrom());
    }

    private void asAdmin() {
        TenantContext.set(new TenantContext(ORG, ADMIN, "ADMIN", "corr-admin-edge"));
    }

    private void assertPublish422(String code, PublishProfileRequest request) {
        ApiException ex = assertThrows(ApiException.class, () -> service.publish(request));
        assertEquals(422, ex.status());
        assertEquals(code, ex.code());
    }

    private static PublishProfileRequest publishRequest(int expectedVersion) {
        return publishRequest("UTC", List.of("FRIDAY|09:00|17:00"), 30L,
                "nurse", List.of("backup"), List.of("collection"), instructions(),
                "2026-11-19T12:00:00Z", expectedVersion);
    }

    private static PublishProfileRequest publishRequest(String timeZone, List<String> windows, Long minutes,
                                                        String queueOwner, List<String> backupCoverage,
                                                        List<String> topics, List<LocalizedText> urgentInstructions,
                                                        String effectiveFrom, int expectedVersion) {
        return new PublishProfileRequest(UNIT, timeZone, windows, minutes, queueOwner, backupCoverage,
                "escalation", "urgent", "downtime", topics, urgentInstructions, effectiveFrom, expectedVersion);
    }

    private static ServiceProfile approvedProfile(String id, int version, String org, String unit,
                                                  String creator, Instant effectiveFrom) {
        return new ServiceProfile(id, org, unit, version, ProfileStatus.APPROVED, hours(), 30,
                List.of("collection"), instructions(), "nurse", List.of("backup"), "escalation",
                "urgent", "downtime", creator, creator, effectiveFrom, "site-policy", effectiveFrom,
                effectiveFrom.minusSeconds(60));
    }

    private static ServiceProfile profileWithHours(String id, int version, String org, String unit,
                                                   ZoneId zone, List<ServiceWindow> windows,
                                                   Instant effectiveFrom) {
        return new ServiceProfile(id, org, unit, version, ProfileStatus.APPROVED,
                new ServiceHours(zone, windows), 30, List.of("collection"), instructions(),
                "nurse", List.of("backup"), "escalation", "urgent", "downtime", ADMIN, ADMIN,
                effectiveFrom, "site-policy", effectiveFrom, effectiveFrom.minusSeconds(60));
    }

    private static ServiceHours hours() {
        return new ServiceHours(ZoneId.of("UTC"),
                List.of(new ServiceWindow(DayOfWeek.FRIDAY, LocalTime.of(9, 0), LocalTime.of(17, 0))));
    }

    private static List<LocalizedText> instructions() {
        return List.of(new LocalizedText("en", "Call the unit"), new LocalizedText("ar", "اتصل بالوحدة"));
    }
}
