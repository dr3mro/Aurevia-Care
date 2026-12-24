package com.aurevia.scheduling.followup;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link FollowUpService} (CLN-01, ARC-02). Exercises
 * boundary inputs, Unicode text, role denial, and facility time-zone civil-date
 * arithmetic using the same mock/fake style as
 * {@code com.aurevia.it.schedulingfollowup.FollowUpServiceTest}. No production
 * code is changed; only behavior the service already provides is asserted.
 */
class FollowUpServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String SUBJECT = "clinician-a";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String FACILITY = "CLINIC_A";
    private static final String VISIT = "FOLLOWUP";
    private static final Instant ENCOUNTER = Instant.parse("2026-03-02T09:00:00Z");
    private static final LocalDate ENCOUNTER_DATE = LocalDate.of(2026, 3, 2);
    private static final Clock CLOCK =
            Clock.fixed(Instant.parse("2026-03-02T10:00:00Z"), ZoneOffset.UTC);

    private FollowUpConfig config;
    private FollowUpAuth auth;
    private FollowUpBooking booking;
    private AuditAppender audit;
    private MemoryStore store;
    private FollowUpService service;

    @BeforeEach
    void setUp() {
        config = mock(FollowUpConfig.class);
        auth = mock(FollowUpAuth.class);
        booking = mock(FollowUpBooking.class);
        audit = mock(AuditAppender.class);
        store = new MemoryStore();
        service = new FollowUpService(config, store, auth, booking, audit, new ActionPolicy(), CLOCK);
        TenantContext.set(new TenantContext(ORG_A, SUBJECT, FollowUpService.PURPOSE, "corr-1"));
        when(config.facilityZone(FACILITY)).thenReturn(ZoneId.of("UTC"));
        when(booking.book(any())).thenReturn("booking-1");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(auth.hasActiveMembership(SUBJECT)).thenReturn(true);
        when(auth.activeRoles(SUBJECT)).thenReturn(List.of(roles));
    }

    private FollowUpSuggestion suggested() {
        authorized("reception");
        when(config.applicablePriorFollowUp(PATIENT, VISIT, ENCOUNTER)).thenReturn(Optional.empty());
        when(config.setting(FollowUpRule.configKey(VISIT))).thenReturn(Optional.of("14"));
        return service.suggest(PATIENT, FACILITY, VISIT, ENCOUNTER.toString());
    }

    private static ApiException failure(int status, Runnable action) {
        return assertThrows(ApiException.class, action::run);
    }

    private static String randomId() {
        return UUID.randomUUID().toString();
    }

    @Test
    void suggestRejectsEmptyStringsForRequiredInputs() {
        assertEquals("INVALID_PATIENT_ID",
                failure(422, () -> service.suggest("", FACILITY, VISIT, ENCOUNTER.toString())).code());
        assertEquals("INVALID_FACILITY_CODE",
                failure(422, () -> service.suggest(PATIENT, "", VISIT, ENCOUNTER.toString())).code());
        assertEquals("INVALID_VISIT_TYPE",
                failure(422, () -> service.suggest(PATIENT, FACILITY, "", ENCOUNTER.toString())).code());
        assertEquals("INVALID_ENCOUNTER_AT",
                failure(422, () -> service.suggest(PATIENT, FACILITY, VISIT, "")).code());
        verify(booking, never()).book(any());
    }

    @Test
    void commandsRejectNullIdentifiers() {
        assertEquals("INVALID_SUGGESTION_ID",
                failure(422, () -> service.override(null, ENCOUNTER_DATE.toString(), "reason")).code());
        assertEquals("INVALID_SUGGESTION_ID",
                failure(422, () -> service.confirm(null, 1)).code());
        assertEquals("INVALID_FOLLOW_UP_ID",
                failure(422, () -> service.createTask(null, "nurse", ENCOUNTER_DATE.toString(), "do it"))
                        .code());
        assertEquals("INVALID_TASK_ID",
                failure(422, () -> service.completeTask(null, "done")).code());
        assertEquals("INVALID_FOLLOW_UP_ID",
                failure(422, () -> service.tasks(null)).code());
    }

    @Test
    void suggestAcceptsMaxLengthVisitTypeAndUsesRuleLookup() {
        String maxVisit = "A".repeat(32);
        authorized("reception");
        when(config.facilityZone(FACILITY)).thenReturn(ZoneId.of("UTC"));
        when(config.applicablePriorFollowUp(PATIENT, maxVisit, ENCOUNTER)).thenReturn(Optional.empty());
        when(config.setting(FollowUpRule.configKey(maxVisit))).thenReturn(Optional.empty());
        ApiException error = failure(422,
                () -> service.suggest(PATIENT, FACILITY, maxVisit, ENCOUNTER.toString()));
        assertEquals("NO_FOLLOW_UP_RULE", error.code());
    }

    @Test
    void suggestUsesMidnightUtcEncounterCivilDate() {
        authorized("reception");
        Instant midnight = Instant.parse("2026-03-02T00:00:00Z");
        when(config.facilityZone(FACILITY)).thenReturn(ZoneId.of("UTC"));
        when(config.applicablePriorFollowUp(PATIENT, VISIT, midnight)).thenReturn(Optional.empty());
        when(config.setting(FollowUpRule.configKey(VISIT))).thenReturn(Optional.of("14"));
        FollowUpSuggestion suggestion = service.suggest(PATIENT, FACILITY, VISIT, midnight.toString());
        assertEquals(LocalDate.of(2026, 3, 16), suggestion.suggestedDate());
        assertEquals("UTC", suggestion.timeZone());
        assertEquals(Integer.valueOf(14), suggestion.intervalDays());
    }

    @Test
    void suggestUsesCivilDateAcrossDaylightSavingFallBack() {
        authorized("reception");
        ZoneId newYork = ZoneId.of("America/New_York");
        // 2026-11-01 01:30 EDT (before the fall-back) is 05:30:00Z.
        Instant beforeFallBack = Instant.parse("2026-11-01T05:30:00Z");
        when(config.facilityZone(FACILITY)).thenReturn(newYork);
        when(config.applicablePriorFollowUp(PATIENT, VISIT, beforeFallBack))
                .thenReturn(Optional.empty());
        when(config.setting(FollowUpRule.configKey(VISIT))).thenReturn(Optional.of("7"));
        FollowUpSuggestion suggestion = service.suggest(PATIENT, FACILITY, VISIT,
                beforeFallBack.toString());
        assertEquals(LocalDate.of(2026, 11, 8), suggestion.suggestedDate());
        assertEquals("America/New_York", suggestion.timeZone());
    }

    @Test
    void suggestUsesDifferentFacilityZoneForCivilDate() {
        authorized("reception");
        ZoneId auckland = ZoneId.of("Pacific/Auckland");
        // 2026-03-02T11:00:00Z is 2026-03-03 00:00:00 NZDT in Auckland.
        Instant encounter = Instant.parse("2026-03-02T11:00:00Z");
        when(config.facilityZone(FACILITY)).thenReturn(auckland);
        when(config.applicablePriorFollowUp(PATIENT, VISIT, encounter)).thenReturn(Optional.empty());
        when(config.setting(FollowUpRule.configKey(VISIT))).thenReturn(Optional.of("14"));
        FollowUpSuggestion suggestion = service.suggest(PATIENT, FACILITY, VISIT, encounter.toString());
        assertEquals(LocalDate.of(2026, 3, 17), suggestion.suggestedDate());
        assertEquals("Pacific/Auckland", suggestion.timeZone());
    }

    @Test
    void overrideAcceptsUnicodeReasonAndMaxLength() {
        FollowUpSuggestion original = suggested();
        String reason = "مراجعة\u200F🙂 reason";
        FollowUpSuggestion updated = service.override(original.id(),
                ENCOUNTER_DATE.plusDays(30).toString(), reason);
        assertEquals(reason, updated.override().reason());
        assertEquals(2, updated.version());

        FollowUpSuggestion fresh = suggested();
        String maxReason = "x".repeat(200);
        FollowUpSuggestion maxUpdated = service.override(fresh.id(),
                ENCOUNTER_DATE.plusDays(10).toString(), maxReason);
        assertEquals(maxReason, maxUpdated.override().reason());
    }

    @Test
    void overrideRejectsEmptyStrings() {
        assertEquals("INVALID_SUGGESTION_ID",
                failure(422, () -> service.override("", ENCOUNTER_DATE.toString(), "reason")).code());
        assertEquals("INVALID_REQUESTED_DATE",
                failure(422, () -> service.override(randomId(), "", "reason")).code());
        assertEquals("INVALID_REASON",
                failure(422, () -> service.override(randomId(), ENCOUNTER_DATE.toString(), "")).code());
    }

    @Test
    void createTaskAcceptsUnicodeFieldsAndMaxLengths() {
        FollowUpSuggestion original = suggested();
        String owner = "ممرضة\u200F-A🙂";
        String instruction = "اتصل بالمريض\u200F🙂 before visit";
        CareTeamTask task = service.createTask(original.id(), owner,
                ENCOUNTER_DATE.plusDays(3).toString(), instruction);
        assertEquals(owner, task.owner());
        assertEquals(instruction, task.instruction());

        String maxOwner = "o".repeat(64);
        String maxInstruction = "i".repeat(500);
        CareTeamTask maxTask = service.createTask(original.id(), maxOwner,
                ENCOUNTER_DATE.plusDays(4).toString(), maxInstruction);
        assertEquals(maxOwner, maxTask.owner());
        assertEquals(maxInstruction, maxTask.instruction());
    }

    @Test
    void createTaskRejectsEmptyStrings() {
        assertEquals("INVALID_FOLLOW_UP_ID",
                failure(422, () -> service.createTask("", "nurse", ENCOUNTER_DATE.toString(), "do it"))
                        .code());
        assertEquals("INVALID_OWNER",
                failure(422, () -> service.createTask(randomId(), "", ENCOUNTER_DATE.toString(), "do it"))
                        .code());
        assertEquals("INVALID_DUE_DATE",
                failure(422, () -> service.createTask(randomId(), "nurse", "", "do it")).code());
        assertEquals("INVALID_INSTRUCTION",
                failure(422, () -> service.createTask(randomId(), "nurse", ENCOUNTER_DATE.toString(), ""))
                        .code());
    }

    @Test
    void completeTaskAcceptsUnicodeOutcomeAndMaxLength() {
        FollowUpSuggestion original = suggested();
        CareTeamTask task = service.createTask(original.id(), "nurse", ENCOUNTER_DATE.toString(),
                "do it");
        authorized("clinician");
        String outcome = "تم الاتصال\u200F🙂 confirmed";
        CareTeamTask completed = service.completeTask(task.id(), outcome);
        assertEquals(outcome, completed.outcome());

        authorized("reception");
        CareTeamTask second = service.createTask(original.id(), "nurse", ENCOUNTER_DATE.toString(),
                "do it again");
        authorized("clinician");
        String maxOutcome = "z".repeat(200);
        CareTeamTask completedMax = service.completeTask(second.id(), maxOutcome);
        assertEquals(maxOutcome, completedMax.outcome());
    }

    @Test
    void completeTaskRejectsEmptyStrings() {
        assertEquals("INVALID_TASK_ID",
                failure(422, () -> service.completeTask("", "done")).code());
        assertEquals("INVALID_OUTCOME",
                failure(422, () -> service.completeTask(randomId(), "")).code());
    }

    @Test
    void confirmRejectsEmptySuggestionId() {
        assertEquals("INVALID_SUGGESTION_ID", failure(422, () -> service.confirm("", 1)).code());
    }

    @Test
    void tasksDeniesWrongRoleAndAudits() {
        FollowUpSuggestion original = suggested();
        authorized("privacy_auditor");
        ApiException error = failure(403, () -> service.tasks(original.id()));
        assertEquals("FORBIDDEN", error.code());
        verify(audit).append(eq(TenantContext.current()), eq(FollowUpService.PURPOSE),
                eq("FOLLOWUP_TASK_READ"), eq("CARE_TEAM_TASK"), eq("CLINIC"),
                eq(original.id()), eq("DENIED"));
        verify(audit, never()).append(eq(TenantContext.current()), anyString(),
                eq("FOLLOWUP_TASK_READ"), anyString(), anyString(), anyString(), eq("SUCCESS"));
    }

    @Test
    void tasksRejectsEmptyFollowUpId() {
        assertEquals("INVALID_FOLLOW_UP_ID", failure(422, () -> service.tasks("")).code());
    }

    /** In-memory tenant-scoped store used as a fake for the persistence port. */
    private static final class MemoryStore implements FollowUpStore {
        private final Map<String, FollowUpSuggestion> suggestions = new HashMap<>();
        private final Map<String, CareTeamTask> tasks = new HashMap<>();

        private static String key(String organizationId, String id) {
            return organizationId + "/" + id;
        }

        @Override
        public void saveSuggestion(FollowUpSuggestion suggestion) {
            suggestions.put(key(suggestion.organizationId(), suggestion.id()), suggestion);
        }

        @Override
        public Optional<FollowUpSuggestion> findSuggestion(String organizationId, String id) {
            return Optional.ofNullable(suggestions.get(key(organizationId, id)));
        }

        @Override
        public void saveTask(CareTeamTask task) {
            tasks.put(key(task.organizationId(), task.id()), task);
        }

        @Override
        public Optional<CareTeamTask> findTask(String organizationId, String id) {
            return Optional.ofNullable(tasks.get(key(organizationId, id)));
        }

        @Override
        public List<CareTeamTask> tasksFor(String organizationId, String followUpId) {
            List<CareTeamTask> result = new ArrayList<>();
            for (CareTeamTask task : tasks.values()) {
                if (organizationId.equals(task.organizationId())
                        && followUpId.equals(task.followUpId())) {
                    result.add(task);
                }
            }
            return result;
        }
    }
}
