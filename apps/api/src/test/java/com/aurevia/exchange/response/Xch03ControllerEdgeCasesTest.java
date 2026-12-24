package com.aurevia.exchange.response;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.exchange.response.ExchangeResponseCommands.AcceptRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.CancellationResponseRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.ChangeResponseRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.ClarifyRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.ExchangeEvent;
import com.aurevia.exchange.response.ExchangeResponseCommands.ExchangeOrder;
import com.aurevia.exchange.response.ExchangeResponseCommands.OrderView;
import com.aurevia.exchange.response.ExchangeResponseCommands.ProposeChangeRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.ReasonRequest;
import com.aurevia.exchange.response.ExchangeResponseCommands.Revision;
import com.aurevia.exchange.response.ExchangeResponseCommands.RevokeRequest;

/**
 * Edge-case delegation and precondition coverage for {@link ExchangeResponseController}.
 *
 * <p>The controller is a thin HTTP adapter: it parses {@code If-Match} and delegates all
 * other input unchanged to {@link ExchangeResponseService}. These tests document that real
 * pass-through/parse behavior for boundary inputs. Role, tenant isolation, stale-version
 * detection, idempotency and date/time handling are service/repository concerns (or absent
 * inputs) and are named as N/A in the task notes, not fabricated here.</p>
 */
class Xch03ControllerEdgeCasesTest {

    private static final String ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String MAX_TEXT_500 = "x".repeat(500);
    private static final String MAX_TEXT_128 = "y".repeat(128);
    private static final String ARABIC_RTL_EMOJI = "سبب \u202B\u0645\u0631\u064A\u0636-12\u202C 😀";

    private ExchangeResponseService service;
    private ExchangeResponseController controller;
    private ExchangeOrder order;

    @BeforeEach
    void setUp() {
        service = mock(ExchangeResponseService.class);
        controller = new ExchangeResponseController(service);
        order = new ExchangeOrder(ID, 2, "LAB-REQ-1", ExchangeState.ACCEPTED, 1, "a".repeat(64),
                null, null, null, null, null, null);
        when(service.get(anyString())).thenReturn(new OrderView(order, List.of(), List.of(),
                List.of(), List.of()));
        when(service.history(anyString())).thenReturn(List.<ExchangeEvent>of());
        when(service.retrieve(anyString())).thenReturn(new Revision("rev", 1, null, "a".repeat(64),
                null, "actor", java.time.Instant.parse("2026-11-19T12:00:00Z")));
        when(service.accept(anyString(), anyInt(), any())).thenReturn(order);
        when(service.reject(anyString(), anyInt(), any())).thenReturn(order);
        when(service.clarify(anyString(), anyInt(), any())).thenReturn(order);
        when(service.proposeChange(anyString(), anyInt(), any())).thenReturn(order);
        when(service.changeResponse(anyString(), anyInt(), any())).thenReturn(order);
        when(service.requestCancellation(anyString(), anyInt(), any())).thenReturn(order);
        when(service.cancellationResponse(anyString(), anyInt(), any())).thenReturn(order);
        when(service.revoke(anyString(), anyInt(), any())).thenReturn(order);
    }

    @Test
    void delegatesReadEndpointsWithBoundaryAndUnicodeIds() {
        // Controller performs no ID validation; service owns UUID/tenant checks.
        String empty = "";
        String maxLength = "i".repeat(500);
        String unicode = "مريض-\u200Fid-😀";

        controller.get(null);
        controller.history(empty);
        controller.retrieve(maxLength);
        controller.get(unicode);

        verify(service).get(null);
        verify(service).history(empty);
        verify(service).retrieve(maxLength);
        verify(service).get(unicode);
    }

    @Test
    void delegatesCommandsWithEmptyNullMaxLengthAndUnicodeTextFields() {
        AcceptRequest accept = new AcceptRequest(null, MAX_TEXT_128, ARABIC_RTL_EMOJI, "");
        ReasonRequest emptyReason = new ReasonRequest("");
        ClarifyRequest unicodeQuestion = new ClarifyRequest(ARABIC_RTL_EMOJI);
        ProposeChangeRequest maxChange = new ProposeChangeRequest(MAX_TEXT_500, MAX_TEXT_500);
        ChangeResponseRequest unicodeDecision = new ChangeResponseRequest(ARABIC_RTL_EMOJI, "رد \u200F😀");
        ReasonRequest nullReason = new ReasonRequest(null);
        CancellationResponseRequest emptyCancel = new CancellationResponseRequest("", null);
        RevokeRequest unicodeRevoke = new RevokeRequest(ARABIC_RTL_EMOJI, "سياسة", "هدف\u200F",
                "قناة😀", "evt-\u0645\u200F😀");

        assertEquals(ID, controller.accept(ID, accept, "1").id());
        assertEquals(ID, controller.reject(ID, emptyReason, "1").id());
        assertEquals(ID, controller.clarify(ID, unicodeQuestion, "1").id());
        assertEquals(ID, controller.proposeChange(ID, maxChange, "1").id());
        assertEquals(ID, controller.changeResponse(ID, unicodeDecision, "1").id());
        assertEquals(ID, controller.requestCancellation(ID, nullReason, "1").id());
        assertEquals(ID, controller.cancellationResponse(ID, emptyCancel, "1").id());
        assertEquals(ID, controller.revoke(ID, unicodeRevoke, "1").id());

        verify(service).accept(ID, 1, accept);
        verify(service).reject(ID, 1, emptyReason);
        verify(service).clarify(ID, 1, unicodeQuestion);
        verify(service).proposeChange(ID, 1, maxChange);
        verify(service).changeResponse(ID, 1, unicodeDecision);
        verify(service).requestCancellation(ID, 1, nullReason);
        verify(service).cancellationResponse(ID, 1, emptyCancel);
        verify(service).revoke(ID, 1, unicodeRevoke);
    }

    @Test
    void rejectsBlankIfMatchAsMissingBeforeTheService() {
        // Existing tests cover null; blank/empty is the same missing-precondition branch.
        ApiException empty = assertThrows(ApiException.class,
                () -> controller.accept(ID, new AcceptRequest(null, null, null, null), ""));
        ApiException blank = assertThrows(ApiException.class,
                () -> controller.reject(ID, new ReasonRequest("why"), "   "));
        assertEquals(428, empty.status());
        assertEquals(428, blank.status());
        verify(service, never()).accept(anyString(), anyInt(), any());
        verify(service, never()).reject(anyString(), anyInt(), any());
    }

    @Test
    void passesParsedPositiveVersionThroughWithoutStalenessCheck() {
        // Controller parses but does not compare versions; staleness (412) is a service concern
        // covered by ExchangeResponseServiceTest.acceptanceStaleVersionAndZeroRowUpdateAreRejected.
        ReasonRequest reason = new ReasonRequest("why");
        assertEquals(ID, controller.requestCancellation(ID, reason, "999999").id());
        verify(service).requestCancellation(ID, 999999, reason);
    }
}
