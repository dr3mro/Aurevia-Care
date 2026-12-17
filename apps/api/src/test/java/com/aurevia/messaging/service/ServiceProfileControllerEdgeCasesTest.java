package com.aurevia.messaging.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.aurevia.api.ApiException;
import com.aurevia.messaging.service.ServiceProfileContract.LocalizedText;
import com.aurevia.messaging.service.ServiceProfileContract.ProfileStatus;
import com.aurevia.messaging.service.ServiceProfileContract.PublishProfileRequest;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceHours;
import com.aurevia.messaging.service.ServiceProfileContract.ServiceProfile;

/**
 * Edge-case coverage for the thin MSG-06 HTTP adapter.
 *
 * <p>The controller binds path/header fields and maps the version precondition;
 * it never makes tenant, role, idempotency or timezone decisions. These tests
 * pin the real behavior that exists today: If-Match parsing failures, exact
 * propagation of service denials/conflicts/validations, and publish field
 * pass-through with path unit-id override. Synthetic identifiers only.</p>
 */
class ServiceProfileControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String UNIT = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String OTHER_UNIT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    private static final Instant NOW = Instant.parse("2026-11-19T12:00:00Z");

    private ServiceProfileService service;
    private ServiceProfileController controller;

    @BeforeEach
    void setUp() {
        service = mock(ServiceProfileService.class);
        controller = new ServiceProfileController(service);
    }

    /** A missing If-Match is rejected before any service call (ARC-03/ARC-04). */
    @Test
    void approveRejectsMissingIfMatch() {
        ApiException ex = assertThrows(ApiException.class,
                () -> controller.approve("profile-1", null, "note"));
        assertEquals(428, ex.status());
        assertEquals("PRECONDITION_REQUIRED", ex.code());
        verifyNoInteractions(service);
    }

    /** Blank, malformed and non-positive If-Match values are rejected by the adapter. */
    @Test
    void approveRejectsBlankMalformedAndNonPositiveIfMatch() {
        for (String blank : new String[] {"", "   "}) {
            ApiException ex = assertThrows(ApiException.class,
                    () -> controller.approve("profile-1", blank, "note"), "blank: " + blank);
            assertEquals(428, ex.status());
            assertEquals("PRECONDITION_REQUIRED", ex.code());
        }
        for (String bad : new String[] {"abc", "0", "-1", "W/\"0\"", "\"-2\""}) {
            ApiException ex = assertThrows(ApiException.class,
                    () -> controller.approve("profile-1", bad, "note"), "bad: " + bad);
            assertEquals(422, ex.status());
            assertEquals("INVALID_IF_MATCH", ex.code());
        }
        verifyNoInteractions(service);
    }

    /** A stale-version conflict from the service is propagated unchanged. */
    @Test
    void approvePropagatesStaleVersionConflictFromService() {
        ApiException stale = new ApiException(412, "STALE_VERSION", "the profile version changed");
        when(service.approve("profile-1", 1, "note")).thenThrow(stale);

        ApiException ex = assertThrows(ApiException.class,
                () -> controller.approve("profile-1", "\"1\"", "note"));
        assertSame(stale, ex);
        verify(service).approve("profile-1", 1, "note");
    }

    /**
     * Service-emitted denials/conflicts are propagated unchanged; the controller
     * adds no role, tenant-concealment, validation or version logic.
     *
     * <p>Matrix (real service statuses): GET routes propagate 403 wrong-role and
     * 404 cross-tenant/not-found; publish propagates 403, 404, 422 validation and
     * 412 stale-version precondition; approve propagates 403, 404 and 412 stale
     * version. Each assertion checks the exact thrown {@link ApiException} instance.</p>
     */
    @Test
    void routesPropagateServiceDenialsConflictsAndValidation() {
        ApiException forbidden = new ApiException(403, "FORBIDDEN", "missing permission");
        ApiException notFound = new ApiException(404, "NOT_FOUND", "unit not found");
        ApiException invalid = new ApiException(422, "INVALID_QUEUEOWNER", "queueOwner is required");
        ApiException stale = new ApiException(412, "STALE_VERSION", "the profile version changed");

        when(service.viewProfile(UNIT)).thenThrow(forbidden).thenThrow(notFound);
        assertSame(forbidden, assertThrows(ApiException.class, () -> controller.view(UNIT)));
        assertSame(notFound, assertThrows(ApiException.class, () -> controller.view(UNIT)));

        when(service.availability(UNIT)).thenThrow(forbidden).thenThrow(notFound);
        assertSame(forbidden, assertThrows(ApiException.class, () -> controller.availability(UNIT)));
        assertSame(notFound, assertThrows(ApiException.class, () -> controller.availability(UNIT)));

        when(service.history(UNIT)).thenThrow(forbidden).thenThrow(notFound);
        assertSame(forbidden, assertThrows(ApiException.class, () -> controller.history(UNIT)));
        assertSame(notFound, assertThrows(ApiException.class, () -> controller.history(UNIT)));

        when(service.supervisorSnapshot(UNIT)).thenThrow(forbidden).thenThrow(notFound);
        assertSame(forbidden, assertThrows(ApiException.class, () -> controller.supervisor(UNIT)));
        assertSame(notFound, assertThrows(ApiException.class, () -> controller.supervisor(UNIT)));

        when(service.publish(any())).thenThrow(forbidden).thenThrow(notFound).thenThrow(invalid).thenThrow(stale);
        assertSame(forbidden, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "queue", "topic", "2026-11-19T12:00:00Z"))));
        assertSame(notFound, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "queue", "topic", "2026-11-19T12:00:00Z"))));
        assertSame(invalid, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "queue", "topic", "2026-11-19T12:00:00Z"))));
        assertSame(stale, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "queue", "topic", "2026-11-19T12:00:00Z"))));

        when(service.approve(anyString(), anyInt(), anyString())).thenThrow(forbidden).thenThrow(notFound)
                .thenThrow(stale);
        assertSame(forbidden, assertThrows(ApiException.class,
                () -> controller.approve("profile-1", "\"1\"", "note")));
        assertSame(notFound, assertThrows(ApiException.class,
                () -> controller.approve("profile-1", "\"1\"", "note")));
        assertSame(stale, assertThrows(ApiException.class,
                () -> controller.approve("profile-1", "\"1\"", "note")));
    }

    /**
     * Publish overrides the unit id from the path but preserves every other field
     * as supplied, including null/empty, maximum-length and Unicode/RTL/emoji
     * values. Midnight effectiveFrom is passed through unchanged (no timezone
     * logic in the adapter).
     */
    @Test
    void publishOverridesUnitIdAndPassesThroughFields() {
        String maxQueueOwner = "q".repeat(128);
        String maxTopic = "t".repeat(64);
        String unicodeTopic = "موضوع-مختبر\u200F🧪";
        String unicodeOwner = "مالك\u200Fطابور🙂";
        PublishProfileRequest request = new PublishProfileRequest(OTHER_UNIT, "UTC",
                List.of("MONDAY|00:00|06:00"), 30L, unicodeOwner, List.of("backup"),
                "escalation", "urgent", "downtime", List.of(unicodeTopic, maxTopic, "", maxQueueOwner),
                List.of(new LocalizedText("en", "Call \u200F🙂"), new LocalizedText("ar", "اتصل")),
                "2026-11-19T00:00:00Z", 1);
        ServiceProfile draft = profile();
        when(service.publish(any())).thenReturn(draft);

        ResponseEntity<ServiceProfile> response = controller.publish(UNIT, request);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertSame(draft, response.getBody());
        assertEquals("/api/v1/service-profiles/" + draft.id(), response.getHeaders().getLocation().toString());

        PublishProfileRequest expected = new PublishProfileRequest(UNIT, "UTC",
                List.of("MONDAY|00:00|06:00"), 30L, unicodeOwner, List.of("backup"),
                "escalation", "urgent", "downtime", List.of(unicodeTopic, maxTopic, "", maxQueueOwner),
                List.of(new LocalizedText("en", "Call \u200F🙂"), new LocalizedText("ar", "اتصل")),
                "2026-11-19T00:00:00Z", 1);
        verify(service).publish(expected);
    }

    /**
     * Publish also preserves null request fields (no adapter-side validation) and
     * propagates service validation/stale-version rejections unchanged.
     */
    @Test
    void publishPassesThroughNullFieldsAndPropagatesServiceRejections() {
        PublishProfileRequest nullish = new PublishProfileRequest(null, null, List.of(), null,
                null, List.of(), null, null, null, List.of(), List.of(), null, null);
        ServiceProfile draft = profile();
        when(service.publish(any())).thenReturn(draft);

        ResponseEntity<ServiceProfile> response = controller.publish(UNIT, nullish);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        PublishProfileRequest expected = new PublishProfileRequest(UNIT, null, List.of(), null,
                null, List.of(), null, null, null, List.of(), List.of(), null, null);
        verify(service).publish(expected);

        ApiException invalid = new ApiException(422, "INVALID_QUEUEOWNER", "queueOwner is required");
        ApiException stale = new ApiException(412, "STALE_VERSION", "the profile version changed");
        when(service.publish(any())).thenThrow(invalid).thenThrow(stale);

        assertSame(invalid, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "", "", "2026-11-19T00:00:00Z"))));
        assertSame(stale, assertThrows(ApiException.class,
                () -> controller.publish(UNIT, publishRequest(UNIT, "", "", "2026-11-19T00:00:00Z"))));
    }

    private static PublishProfileRequest publishRequest(String unitId, String queueOwner, String topic,
                                                        String effectiveFrom) {
        return new PublishProfileRequest(unitId, "UTC", List.of("FRIDAY|09:00|17:00"), 30L,
                queueOwner, List.of("backup"), "escalation", "urgent", "downtime",
                List.of(topic), List.of(new LocalizedText("en", "Call"), new LocalizedText("ar", "اتصل")),
                effectiveFrom, 1);
    }

    private static ServiceProfile profile() {
        return new ServiceProfile("profile-1", ORG, UNIT, 1, ProfileStatus.APPROVED,
                new ServiceHours(java.time.ZoneId.of("UTC"), List.of()), 30, List.of("collection"),
                List.of(new LocalizedText("en", "call us")), "nurse", List.of("backup"), "escalation",
                "urgent", "downtime", "admin", "admin", NOW, "site-policy", NOW, NOW);
    }
}
