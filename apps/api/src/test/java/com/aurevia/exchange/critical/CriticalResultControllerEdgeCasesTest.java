package com.aurevia.exchange.critical;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.exchange.critical.CriticalContract.AcknowledgeRequest;
import com.aurevia.exchange.critical.CriticalContract.AssignRequest;
import com.aurevia.exchange.critical.CriticalContract.EscalateRequest;
import com.aurevia.exchange.critical.CriticalContract.Event;
import com.aurevia.exchange.critical.CriticalContract.FollowUpRequest;
import com.aurevia.exchange.critical.CriticalContract.ReadBackRequest;
import com.aurevia.exchange.critical.CriticalContract.RegisterRequest;
import com.aurevia.exchange.critical.CriticalContract.ReleaseRequest;
import com.aurevia.exchange.critical.CriticalContract.Report;
import com.aurevia.exchange.critical.CriticalContract.Result;
import com.aurevia.exchange.critical.CriticalContract.State;
import com.aurevia.exchange.critical.CriticalContract.VerifyRequest;
import com.aurevia.exchange.critical.CriticalContract.View;

/**
 * Edge-case delegation and precondition coverage for {@link com.aurevia.exchange.critical.CriticalResultController} (XCH-01, ARC-02).
 *
 * <p>The controller is a thin HTTP adapter: it parses {@code If-Match} through
 * {@link com.aurevia.api.IfMatch} and delegates all other input unchanged to
 * {@link com.aurevia.exchange.critical.CriticalResultService}. These tests pin that real pass-through/parse behavior for
 * boundary inputs. Existing coverage not duplicated here: {@code CriticalResultControllerHttpTest}
 * exercises 401/403-no-membership/422-malformed-org/all happy paths and invalid-patient 404 through
 * the real Spring wiring; service tests cover state/role/tenant/stale-version rules (wrong-role
 * acknowledge, cross-tenant not-found via RLS/service, stale-version 412 via
 * {@code requireVersion}).</p>
 *
 * <p>Requested cases that are not inputs of this controller (named as N/A, no fabricated test):
 * wrong-role and cross-tenant-not-found are service/repository/RLS concerns (HTTP test covers
 * no-membership 403 only); stale-version 412 is service {@code requireVersion}; no idempotency-key
 * field exists in any {@link com.aurevia.exchange.critical.CriticalContract} request or controller method (nearest real protection:
 * service/repository duplicate constraints and transactional guards); no facility-timezone field
 * exists (controller passes {@code dueAt} string through unchanged; {@code CriticalInputs.instant}
 * parses ISO-8601 instants only).</p>
 */
class CriticalResultControllerEdgeCasesTest {

    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String MAX_TEXT_500 = "x".repeat(500);
    private static final String MAX_TEXT_128 = "y".repeat(128);
    private static final String MAX_TEXT_64 = "v".repeat(64);
    private static final String MAX_TEXT_32 = "u".repeat(32);
    private static final String ARABIC_RTL_EMOJI = "ملاحظة \u200F\u0627\u0644\u0645\u0631\u064A\u0636-12\u202C 😀";
    private static final String ARABIC_RTL_EMOJI_ID = "مريض-\u200Fid-😀";

    private CriticalResultService service;
    private CriticalResultController controller;
    private Result result;
    private View view;
    private Report report;

    @BeforeEach
    void setUp() {
        service = mock(CriticalResultService.class);
        controller = new CriticalResultController(service);
        result = new Result(ID, 2, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "LAB", "OBS-1",
                "ORD-1", "ACC-1", "synthetic critical finding", "7.2", "mmol/L", true,
                State.AWAITING_ACK, "lab-verifier-1", Instant.parse("2026-11-19T12:00:00Z"),
                "clinician-1", Instant.parse("2026-11-20T12:00:00Z"), "SECURE_MESSAGE",
                "ONCALL_PHONE", "backup-1", Instant.parse("2026-11-19T11:00:00Z"));
        view = new View(result, List.<Event>of());
        report = new Report(List.<Result>of(), List.<Event>of(), List.<Event>of());

        when(service.register(any())).thenReturn(result);
        when(service.report()).thenReturn(report);
        when(service.get(any())).thenReturn(view);
        when(service.verify(anyString(), any(), anyInt())).thenReturn(result);
        when(service.assign(anyString(), any(), anyInt())).thenReturn(result);
        when(service.escalate(anyString(), any(), anyInt())).thenReturn(result);
        when(service.readBack(anyString(), any(), anyInt())).thenReturn(result);
        when(service.acknowledge(anyString(), any(), anyInt())).thenReturn(result);
        when(service.followUp(anyString(), any(), anyInt())).thenReturn(result);
        when(service.release(anyString(), any(), anyInt())).thenReturn(result);
    }

    @Test
    void delegatesReadEndpointsWithNullEmptyMaxLengthAndUnicodeIds() {
        // Controller performs no ID validation; service owns UUID/tenant/not-found checks.
        assertSame(view, controller.get(null));
        assertSame(report, controller.report());
        assertSame(view, controller.get(""));
        assertSame(view, controller.get("i".repeat(500)));
        assertSame(view, controller.get(ARABIC_RTL_EMOJI_ID));

        verify(service).get(null);
        verify(service).get("");
        verify(service).get("i".repeat(500));
        verify(service).get(ARABIC_RTL_EMOJI_ID);
        verify(service).report();
    }

    @Test
    void delegatesRegisterWithNullEmptyMaxLengthAndUnicodeFields() {
        // Controller passes the request object unchanged; field validation is service/CriticalInputs.
        RegisterRequest boundary = new RegisterRequest(null, "", MAX_TEXT_64, MAX_TEXT_128, MAX_TEXT_128,
                MAX_TEXT_500, MAX_TEXT_64, MAX_TEXT_32, null);
        RegisterRequest unicode = new RegisterRequest(ARABIC_RTL_EMOJI_ID, "LAB-\u200F😀",
                "OBS-\u0627\u0644\u0645\u0631\u064A\u0636😀", "ORD\u200F", "ACC😀",
                ARABIC_RTL_EMOJI, "٧٫٢", "mmol/L😀", Boolean.TRUE);

        assertSame(result, controller.register(boundary).getBody());
        assertSame(result, controller.register(unicode).getBody());

        verify(service).register(boundary);
        verify(service).register(unicode);
    }

    @Test
    void delegatesCommandsWithBoundaryAndUnicodeTextFields() {
        // Dates at midnight, DST-offset and facility-like timezone offsets are passed through unchanged
        // as request strings (controller does no date parsing/timezone conversion); CriticalInputs/service
        // owns instant parsing and business rules.
        VerifyRequest verifyRequest = new VerifyRequest(ARABIC_RTL_EMOJI);
        AssignRequest midnightAssign = new AssignRequest(ARABIC_RTL_EMOJI_ID, "2026-03-29T00:00:00Z");
        EscalateRequest escalateRequest = new EscalateRequest("SECURE_MESSAGE", ARABIC_RTL_EMOJI_ID,
                "delivered", MAX_TEXT_500, Boolean.FALSE);
        ReadBackRequest readBackRequest = new ReadBackRequest(MAX_TEXT_64);
        AcknowledgeRequest acknowledgeRequest = new AcknowledgeRequest("");
        FollowUpRequest followUpRequest = new FollowUpRequest(null);
        ReleaseRequest releaseRequest = new ReleaseRequest("release \u200F😀");

        assertSame(result, controller.verify(ID, verifyRequest, "1"));
        assertSame(result, controller.assign(ID, midnightAssign, "1"));
        assertSame(result, controller.escalate(ID, escalateRequest, "1"));
        assertSame(result, controller.readBack(ID, readBackRequest, "1"));
        assertSame(result, controller.acknowledge(ID, acknowledgeRequest, "1"));
        assertSame(result, controller.followUp(ID, followUpRequest, "1"));
        assertSame(result, controller.release(ID, releaseRequest, "1"));

        verify(service).verify(ID, verifyRequest, 1);
        verify(service).assign(ID, midnightAssign, 1);
        verify(service).escalate(ID, escalateRequest, 1);
        verify(service).readBack(ID, readBackRequest, 1);
        verify(service).acknowledge(ID, acknowledgeRequest, 1);
        verify(service).followUp(ID, followUpRequest, 1);
        verify(service).release(ID, releaseRequest, 1);
    }

    @Test
    void delegatesAssignWithDstAndOffsetDateStringsUnchanged() {
        // Controller does not parse/normalize dueAt: DST boundary and explicit offset strings are forwarded.
        AssignRequest dstBoundary = new AssignRequest("clinician-1", "2026-03-29T01:30:00+01:00");
        AssignRequest offsetFacilityZone = new AssignRequest("clinician-1", "2026-11-01T00:00:00+03:00");

        assertSame(result, controller.assign(ID, dstBoundary, "2"));
        assertSame(result, controller.assign(ID, offsetFacilityZone, "2"));

        verify(service).assign(ID, dstBoundary, 2);
        verify(service).assign(ID, offsetFacilityZone, 2);
    }

    @Test
    void rejectsMissingAndBlankIfMatchBeforeService() {
        // Missing/blank is the IfMatch.parse precondition-required branch; controller must fail before delegation.
        ApiException missing = assertThrows(ApiException.class,
                () -> controller.verify(ID, new VerifyRequest("note"), null));
        ApiException empty = assertThrows(ApiException.class,
                () -> controller.acknowledge(ID, new AcknowledgeRequest("note"), ""));
        ApiException blank = assertThrows(ApiException.class,
                () -> controller.followUp(ID, new FollowUpRequest("note"), "   "));

        assertEquals(428, missing.status());
        assertEquals("PRECONDITION_REQUIRED", missing.code());
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());
        assertEquals(428, blank.status());
        assertEquals("PRECONDITION_REQUIRED", blank.code());
        verify(service, never()).verify(anyString(), any(), anyInt());
        verify(service, never()).acknowledge(anyString(), any(), anyInt());
        verify(service, never()).followUp(anyString(), any(), anyInt());
    }

    @Test
    void rejectsMalformedIfMatchBeforeService() {
        // Malformed version is the IfMatch.parse invalid branch; controller must fail before delegation.
        ApiException malformed = assertThrows(ApiException.class,
                () -> controller.release(ID, new ReleaseRequest("note"), "abc"));
        ApiException zero = assertThrows(ApiException.class,
                () -> controller.release(ID, new ReleaseRequest("note"), "0"));

        assertEquals(422, malformed.status());
        assertEquals("INVALID_IF_MATCH", malformed.code());
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());
        verify(service, never()).release(anyString(), any(), anyInt());
    }

    @Test
    void passesParsedPositiveVersionThroughWithoutStalenessCheck() {
        // Controller parses but does not compare versions; staleness (412) is service requireVersion.
        ReleaseRequest request = new ReleaseRequest("note");
        assertSame(result, controller.release(ID, request, "999999"));

        verify(service).release(ID, request, 999999);
    }
}
