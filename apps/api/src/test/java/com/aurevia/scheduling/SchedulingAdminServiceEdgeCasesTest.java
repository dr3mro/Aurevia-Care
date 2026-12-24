package com.aurevia.scheduling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link com.aurevia.scheduling.SchedulingAdminService} input validation, role and
 * membership enforcement, and tenant-visible lookup behavior (CLN-01, ARC-02). Cases
 * assert current behavior only; no production code changes. Mocked empty lookups prove
 * the service concealment mapping, not PostgreSQL FORCE RLS isolation. The service has no
 * version precondition, no idempotency-key input, and no timezone/date field, so
 * stale-version, idempotency replay/concurrency, and DST/facility-timezone cases are not
 * applicable (recorded in task notes).
 */
class SchedulingAdminServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";

    private SchedulingRepository scheduling;
    private SchedulingAdminService service;

    @BeforeEach
    void setUp() {
        scheduling = mock(SchedulingRepository.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        service = new SchedulingAdminService(scheduling, new ActionPolicy(), transactions,
                mock(AuditAppender.class));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, "SCHEDULING", "corr-1"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized() {
        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(true);
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of("tenant_admin"));
    }

    @Test
    void rejectsEmptyNullAndTooLongCodes() {
        ApiException nullVisitType = assertThrows(ApiException.class,
                () -> service.createVisitType(null, 30));
        assertEquals(422, nullVisitType.status());
        assertEquals("INVALID_CODE", nullVisitType.code());

        ApiException blankVisitType = assertThrows(ApiException.class,
                () -> service.createVisitType("   ", 30));
        assertEquals(422, blankVisitType.status());
        assertEquals("INVALID_CODE", blankVisitType.code());

        ApiException longVisitType = assertThrows(ApiException.class,
                () -> service.createVisitType("A".repeat(33), 30));
        assertEquals(422, longVisitType.status());
        assertEquals("INVALID_CODE", longVisitType.code());

        ApiException nullFacility = assertThrows(ApiException.class,
                () -> service.createResource(null, "clinician", "DR-1", "Dr One"));
        assertEquals(422, nullFacility.status());
        assertEquals("INVALID_FACILITYCODE", nullFacility.code());

        ApiException blankResourceCode = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "", "Dr One"));
        assertEquals(422, blankResourceCode.status());
        assertEquals("INVALID_CODE", blankResourceCode.code());

        ApiException longResourceCode = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "A".repeat(33), "Dr One"));
        assertEquals(422, longResourceCode.status());
        assertEquals("INVALID_CODE", longResourceCode.code());

        ApiException nullResourceLookup = assertThrows(ApiException.class,
                () -> service.addAvailability(null, 1, "08:00", "12:00"));
        assertEquals(422, nullResourceLookup.status());
        assertEquals("INVALID_RESOURCECODE", nullResourceLookup.code());

        ApiException blankResourceLookup = assertThrows(ApiException.class,
                () -> service.addAvailability("   ", 1, "08:00", "12:00"));
        assertEquals(422, blankResourceLookup.status());
        assertEquals("INVALID_RESOURCECODE", blankResourceLookup.code());

        ApiException longResourceLookup = assertThrows(ApiException.class,
                () -> service.addAvailability("A".repeat(33), 1, "08:00", "12:00"));
        assertEquals(422, longResourceLookup.status());
        assertEquals("INVALID_RESOURCECODE", longResourceLookup.code());

        ApiException nullResources = assertThrows(ApiException.class, () -> service.resources(null));
        assertEquals(422, nullResources.status());
        assertEquals("INVALID_FACILITYCODE", nullResources.code());

        ApiException blankResources = assertThrows(ApiException.class, () -> service.resources("  "));
        assertEquals(422, blankResources.status());
        assertEquals("INVALID_FACILITYCODE", blankResources.code());
    }

    @Test
    void acceptsMaxLengthCodesAndBoundaryDurations() {
        authorized();
        VisitTypeView minDuration = service.createVisitType("A".repeat(32), 5);
        assertEquals("A".repeat(32), minDuration.code());
        assertEquals(5, minDuration.durationMinutes());
        verify(scheduling).insertVisitType("A".repeat(32), 5);

        VisitTypeView maxDuration = service.createVisitType("B".repeat(32), 480);
        assertEquals(480, maxDuration.durationMinutes());
        verify(scheduling).insertVisitType("B".repeat(32), 480);

        when(scheduling.facility("C".repeat(32))).thenReturn(Optional.empty());
        ApiException acceptedFacilityFormat = assertThrows(ApiException.class,
                () -> service.createResource("C".repeat(32), "clinician", "DR-1", "Dr One"));
        assertEquals(404, acceptedFacilityFormat.status());
        assertEquals("NOT_FOUND", acceptedFacilityFormat.code());
    }

    @Test
    void rejectsNullAndBoundaryDurations() {
        ApiException nullDuration = assertThrows(ApiException.class,
                () -> service.createVisitType("NEW", null));
        assertEquals(422, nullDuration.status());
        assertEquals("INVALID_DURATION", nullDuration.code());

        ApiException zeroDuration = assertThrows(ApiException.class,
                () -> service.createVisitType("NEW", 0));
        assertEquals(422, zeroDuration.status());
        assertEquals("INVALID_DURATION", zeroDuration.code());

        ApiException lowDuration = assertThrows(ApiException.class,
                () -> service.createVisitType("NEW", 4));
        assertEquals(422, lowDuration.status());
        assertEquals("INVALID_DURATION", lowDuration.code());

        ApiException highDuration = assertThrows(ApiException.class,
                () -> service.createVisitType("NEW", 481));
        assertEquals(422, highDuration.status());
        assertEquals("INVALID_DURATION", highDuration.code());
    }

    @Test
    void rejectsInvalidTextAndWeekdayAndLocalTimeInputs() {
        ApiException nullName = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "DR-1", null));
        assertEquals(422, nullName.status());
        assertEquals("INVALID_DISPLAYNAME", nullName.code());

        ApiException blankName = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "DR-1", "   "));
        assertEquals(422, blankName.status());
        assertEquals("INVALID_DISPLAYNAME", blankName.code());

        ApiException longName = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "DR-1", "x".repeat(201)));
        assertEquals(422, longName.status());
        assertEquals("INVALID_DISPLAYNAME", longName.code());

        ApiException nullWeekday = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", null, "08:00", "12:00"));
        assertEquals(422, nullWeekday.status());
        assertEquals("INVALID_WEEKDAY", nullWeekday.code());

        ApiException lowWeekday = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 0, "08:00", "12:00"));
        assertEquals(422, lowWeekday.status());
        assertEquals("INVALID_WEEKDAY", lowWeekday.code());

        ApiException highWeekday = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 8, "08:00", "12:00"));
        assertEquals(422, highWeekday.status());
        assertEquals("INVALID_WEEKDAY", highWeekday.code());

        ApiException nullStart = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 1, null, "12:00"));
        assertEquals(422, nullStart.status());
        assertEquals("INVALID_STARTLOCAL", nullStart.code());

        ApiException blankStart = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 1, " ", "12:00"));
        assertEquals(422, blankStart.status());
        assertEquals("INVALID_STARTLOCAL", blankStart.code());

        ApiException invalidStart = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 1, "25:00", "12:00"));
        assertEquals(422, invalidStart.status());
        assertEquals("INVALID_STARTLOCAL", invalidStart.code());

        ApiException nullEnd = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 1, "08:00", null));
        assertEquals(422, nullEnd.status());
        assertEquals("INVALID_ENDLOCAL", nullEnd.code());

        ApiException invalidEnd = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-1", 1, "08:00", "noon"));
        assertEquals(422, invalidEnd.status());
        assertEquals("INVALID_ENDLOCAL", invalidEnd.code());
    }

    @Test
    void acceptsUnicodeDisplayNameAndRejectsNonAsciiCodes() {
        authorized();
        String unicodeName = "عيادة \u200F🙂";
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "UTC")));

        ResourceView created = service.createResource("MAIN", "room", "ROOM-U", unicodeName);

        assertEquals(unicodeName, created.displayName());
        verify(scheduling).insertResource(anyString(), eq("f1"), eq("room"), eq("ROOM-U"), eq(unicodeName));

        String maxName = "A".repeat(200);
        when(scheduling.facility("MAIN")).thenReturn(Optional.of(new FacilityInfo("f1", "MAIN", "UTC")));
        ResourceView maxNameCreated = service.createResource("MAIN", "clinician", "DR-MAX", maxName);
        assertEquals(maxName, maxNameCreated.displayName());

        ApiException nonAsciiVisitType = assertThrows(ApiException.class,
                () -> service.createVisitType("رمز", 30));
        assertEquals(422, nonAsciiVisitType.status());
        assertEquals("INVALID_CODE", nonAsciiVisitType.code());

        ApiException nonAsciiFacility = assertThrows(ApiException.class,
                () -> service.createResource("رمز", "clinician", "DR-1", "Dr One"));
        assertEquals(422, nonAsciiFacility.status());
        assertEquals("INVALID_FACILITYCODE", nonAsciiFacility.code());

        ApiException nonAsciiResourceCode = assertThrows(ApiException.class,
                () -> service.addAvailability("رمز", 1, "08:00", "12:00"));
        assertEquals(422, nonAsciiResourceCode.status());
        assertEquals("INVALID_RESOURCECODE", nonAsciiResourceCode.code());
    }

    @Test
    void deniesWrongRoleAndMissingMembership() {
        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(true);
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException wrongRoleCreate = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "DR-NEW", "Dr New"));
        assertEquals(403, wrongRoleCreate.status());
        assertEquals("FORBIDDEN", wrongRoleCreate.code());
        assertEquals("missing scheduling administration permission", wrongRoleCreate.getMessage());
        verify(scheduling, never()).facility(anyString());
        verify(scheduling, never()).insertResource(anyString(), anyString(), anyString(), anyString(),
                anyString());

        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException noMembershipCreate = assertThrows(ApiException.class,
                () -> service.createResource("MAIN", "clinician", "DR-NEW", "Dr New"));
        assertEquals(403, noMembershipCreate.status());
        assertEquals("no active membership", noMembershipCreate.getMessage());

        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(true);
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        ApiException wrongRoleAvailability = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-NEW", 2, "08:00", "12:00"));
        assertEquals(403, wrongRoleAvailability.status());
        assertEquals("missing scheduling administration permission", wrongRoleAvailability.getMessage());
        verify(scheduling, never()).resourceByCode(anyString());
        verify(scheduling, never()).insertAvailability(anyString(), anyInt(), anyString(), anyString());

        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException noMembershipAvailability = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-NEW", 2, "08:00", "12:00"));
        assertEquals(403, noMembershipAvailability.status());
        assertEquals("no active membership", noMembershipAvailability.getMessage());

        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(true);
        when(scheduling.activeRoles(ACTOR)).thenReturn(List.of("clinician"));
        ApiException wrongRoleResources = assertThrows(ApiException.class,
                () -> service.resources("MAIN"));
        assertEquals(403, wrongRoleResources.status());
        assertEquals("missing scheduling administration permission", wrongRoleResources.getMessage());
        verify(scheduling, never()).resources(anyString());

        when(scheduling.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException noMembershipResources = assertThrows(ApiException.class,
                () -> service.resources("MAIN"));
        assertEquals(403, noMembershipResources.status());
        assertEquals("no active membership", noMembershipResources.getMessage());
    }

    @Test
    void treatsOtherTenantIdentifiersAsNotFoundOrEmpty() {
        authorized();
        when(scheduling.facility("OTHER")).thenReturn(Optional.empty());
        ApiException missingFacility = assertThrows(ApiException.class,
                () -> service.createResource("OTHER", "clinician", "DR-NEW", "Dr New"));
        assertEquals(404, missingFacility.status());
        assertEquals("NOT_FOUND", missingFacility.code());
        verify(scheduling, never()).insertResource(anyString(), anyString(), anyString(), anyString(),
                anyString());

        when(scheduling.resourceByCode("DR-OTHER")).thenReturn(Optional.empty());
        ApiException missingResource = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-OTHER", 2, "08:00", "12:00"));
        assertEquals(404, missingResource.status());
        assertEquals("NOT_FOUND", missingResource.code());
        verify(scheduling, never()).insertAvailability(anyString(), anyInt(), anyString(), anyString());

        when(scheduling.resources("OTHER")).thenReturn(List.of());
        assertEquals(List.of(), service.resources("OTHER"));
        verify(scheduling).resources("OTHER");
    }

    @Test
    void acceptsMidnightBoundaryAndRejectsNonPositiveWindow() {
        authorized();
        when(scheduling.resourceByCode("DR-NEW")).thenReturn(Optional.of(
                new ResourceView("r-1", "MAIN", "clinician", "DR-NEW", "Dr New")));

        AvailabilityView midnightStart = service.addAvailability("DR-NEW", 1, "00:00", "00:30");
        assertEquals(new AvailabilityView("MAIN", "DR-NEW", 1, "00:00", "00:30"), midnightStart);
        verify(scheduling).insertAvailability("r-1", 1, "00:00", "00:30");

        ApiException zeroWindow = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-NEW", 1, "00:00", "00:00"));
        assertEquals(422, zeroWindow.status());
        assertEquals("INVALID_WINDOW", zeroWindow.code());

        ApiException invalidFormat = assertThrows(ApiException.class,
                () -> service.addAvailability("DR-NEW", 1, "24:00", "00:30"));
        assertEquals(422, invalidFormat.status());
        assertEquals("INVALID_STARTLOCAL", invalidFormat.code());
    }
}
