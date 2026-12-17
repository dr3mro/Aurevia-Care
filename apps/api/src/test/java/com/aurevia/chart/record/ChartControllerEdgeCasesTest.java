package com.aurevia.chart.record;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.ResponseEntity;

import com.aurevia.api.ApiException;

/**
 * Edge-case coverage for {@link ChartController} that pins real HTTP-adapter behavior.
 *
 * <p>The controller is a thin adapter: it parses {@code If-Match} for verify and delegates
 * all validation, authorization, tenant scoping, idempotency and state decisions to
 * {@link ChartService}. These tests assert only behavior the controller has today
 * (If-Match parsing outcomes, delegation, response shaping and exception pass-through).
 * They do not fabricate service-owned rules.</p>
 *
 * <p>Not applicable at this controller boundary (no such input/behavior exists here):
 * wrong-role and cross-tenant decisions (service/DB-owned; ChartNegativePathsTest covers
 * the HTTP path), idempotency-key replay or concurrent duplicate submission (no
 * Idempotency-Key input on this controller and the standalone chart route has no
 * idempotency filter), and facility-time-zone conversion (no timezone field; only
 * {@link Instant} values are passed through).</p>
 */
class ChartControllerEdgeCasesTest {

    private static final String ENTRY_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String PATIENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final Instant MIDNIGHT_UTC = Instant.parse("2026-03-29T00:00:00Z");
    private static final Instant DST_SPRING_FORWARD_UTC = Instant.parse("2026-03-29T01:00:00Z");
    private static final Instant OFFSET_EQUIVALENT_INSTANT = Instant.parse("2026-10-26T01:30:00+02:00");

    private ChartService service;
    private ChartController controller;

    @BeforeEach
    void setUp() {
        service = mock(ChartService.class);
        controller = new ChartController(service);
    }

    private static ChartEntry entry(String text, Instant effectiveFrom, Instant recordedAt) {
        return new ChartEntry(ENTRY_ID, PATIENT_ID, "enc-1", EntryType.PROBLEM, text, "R51",
                "diagnosis", null, null, null, EntrySource.CLINICIAN_OBSERVED,
                PresenceState.PRESENT, null, VerificationState.UNVERIFIED, null, null,
                effectiveFrom, null, null, null, null, "clinician-a", "clinician-a", 1, recordedAt);
    }

    @Test
    void verifyRejectsMissingAndMalformedIfMatchWithoutCallingService() {
        // Missing precondition: null/empty/whitespace -> 428.
        ApiException nullHeader = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, null));
        assertEquals(428, nullHeader.status());
        assertEquals("PRECONDITION_REQUIRED", nullHeader.code());

        ApiException empty = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, ""));
        assertEquals(428, empty.status());
        assertEquals("PRECONDITION_REQUIRED", empty.code());

        ApiException whitespace = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "   "));
        assertEquals(428, whitespace.status());
        assertEquals("PRECONDITION_REQUIRED", whitespace.code());

        // Malformed version: zero/negative/non-numeric/decimal -> 422.
        ApiException zero = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "0"));
        assertEquals(422, zero.status());
        assertEquals("INVALID_IF_MATCH", zero.code());

        ApiException negative = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "-1"));
        assertEquals(422, negative.status());
        assertEquals("INVALID_IF_MATCH", negative.code());

        ApiException nonNumeric = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "abc"));
        assertEquals(422, nonNumeric.status());
        assertEquals("INVALID_IF_MATCH", nonNumeric.code());

        ApiException decimal = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "1.2"));
        assertEquals(422, decimal.status());
        assertEquals("INVALID_IF_MATCH", decimal.code());

        verifyNoInteractions(service);
    }

    @Test
    void verifyAcceptsQuotedAndWeakIfMatchAndDelegatesParsedVersion() {
        ChartEntry verified = entry("Headache", MIDNIGHT_UTC, MIDNIGHT_UTC);
        when(service.verify(ENTRY_ID, 2)).thenReturn(verified);
        when(service.verify(ENTRY_ID, 3)).thenReturn(verified);

        assertSame(verified, controller.verify(ENTRY_ID, "W/\"2\""));
        verify(service).verify(ENTRY_ID, 2);

        assertSame(verified, controller.verify(ENTRY_ID, "\"3\""));
        verify(service).verify(ENTRY_ID, 3);
    }

    @Test
    void recordDelegatesCommandUnchangedAndReturnsCreatedResponse() {
        // Controller has no input validation/normalization: null, empty, max-length-ish,
        // Arabic/RTL/emoji and midnight/DST-offset instants are delegated as-is.
        String longUnicode = "صداع مزمن \u200F🏥".repeat(120); // representative long Unicode value
        RecordEntryCommand command = new RecordEntryCommand(
                PATIENT_ID, "", EntryType.PROBLEM, longUnicode, null, null,
                EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null,
                MIDNIGHT_UTC, DST_SPRING_FORWARD_UTC, OFFSET_EQUIVALENT_INSTANT,
                "", null, "د. أحمد \u200F");
        ChartEntry created = new ChartEntry(ENTRY_ID, PATIENT_ID, "", EntryType.PROBLEM, longUnicode,
                null, null, null, null, null, EntrySource.CLINICIAN_OBSERVED,
                PresenceState.PRESENT, null, VerificationState.UNVERIFIED, null, null,
                MIDNIGHT_UTC, DST_SPRING_FORWARD_UTC, OFFSET_EQUIVALENT_INSTANT,
                "", null, "د. أحمد \u200F", "clinician-a", 1, MIDNIGHT_UTC);
        when(service.record(command)).thenReturn(created);

        ResponseEntity<ChartEntry> response = controller.record(command);

        assertEquals(201, response.getStatusCode().value());
        assertEquals("/api/v1/chart/records/entries/" + ENTRY_ID, response.getHeaders().getLocation().toString());
        assertSame(created, response.getBody());

        ArgumentCaptor<RecordEntryCommand> captor = ArgumentCaptor.forClass(RecordEntryCommand.class);
        verify(service).record(captor.capture());
        RecordEntryCommand delegated = captor.getValue();
        assertSame(command, delegated);
        assertEquals(longUnicode, delegated.originalText());
        assertEquals("", delegated.encounterId());
        assertEquals("", delegated.value());
        assertEquals("د. أحمد \u200F", delegated.clinicalAuthor());
        assertEquals(MIDNIGHT_UTC, delegated.effectiveFrom());
        assertEquals(DST_SPRING_FORWARD_UTC, delegated.effectiveTo());
        assertEquals(OFFSET_EQUIVALENT_INSTANT, delegated.measuredAt());
    }

    @Test
    void getAndChartDelegateAndPreservePayload() {
        // Controller is pass-through: it returns service objects unchanged, including
        // Arabic/RTL/emoji text and midnight/DST-offset instants.
        String unicodeText = "حساسية قلم 🖊️\u200F";
        ChartEntry found = new ChartEntry(ENTRY_ID, PATIENT_ID, "enc-rtl", EntryType.ALLERGY,
                unicodeText, "ALG-1", "local", null, null, null,
                EntrySource.PATIENT_REPORTED, PresenceState.PRESENT, null,
                VerificationState.UNVERIFIED, null, null,
                MIDNIGHT_UTC, null, OFFSET_EQUIVALENT_INSTANT, "قيمة 🧪", "mg", "ممرضة \u200F",
                "assistant-a", 1, DST_SPRING_FORWARD_UTC);
        when(service.get(ENTRY_ID)).thenReturn(found);

        ChartEntry got = controller.get(ENTRY_ID);

        assertSame(found, got);
        assertEquals(unicodeText, got.originalText());
        assertEquals(MIDNIGHT_UTC, got.effectiveFrom());
        assertEquals(OFFSET_EQUIVALENT_INSTANT, got.measuredAt());
        assertEquals(DST_SPRING_FORWARD_UTC, got.recordedAt());
        verify(service).get(ENTRY_ID);

        ChartView view = new ChartView(List.of(found));
        when(service.listForPatient(PATIENT_ID)).thenReturn(view);

        ChartView listed = controller.chart(PATIENT_ID);

        assertSame(view, listed);
        assertSame(found, listed.entries().get(0));
        assertEquals(unicodeText, listed.entries().get(0).originalText());
        verify(service).listForPatient(PATIENT_ID);
    }

    @Test
    void serviceExceptionsPropagateUnchanged() {
        // Wrong-role/cross-tenant/stale/already-verified decisions are service-owned;
        // the controller must propagate them unchanged (no masking/remapping).
        // Method/exception pairs use real service outcomes: get -> 403/404,
        // chart(listForPatient) -> 403 (missing/cross-tenant returns empty view, not 404),
        // verify -> 403/404/412/409, record -> 404 (unknown patient / FK translation).
        ApiException forbidden = new ApiException(403, "FORBIDDEN", "chart role is not permitted");
        ApiException notFound = new ApiException(404, "NOT_FOUND", "chart entry not found");
        ApiException stale = new ApiException(412, "STALE_VERSION", "entry version has changed");
        ApiException conflict = new ApiException(409, "ALREADY_VERIFIED", "entry is already verified");

        when(service.get(ENTRY_ID)).thenThrow(forbidden);
        ApiException gotForbidden = assertThrows(ApiException.class, () -> controller.get(ENTRY_ID));
        assertSame(forbidden, gotForbidden);
        verify(service).get(ENTRY_ID);

        when(service.listForPatient(PATIENT_ID)).thenThrow(forbidden);
        ApiException chartForbidden = assertThrows(ApiException.class, () -> controller.chart(PATIENT_ID));
        assertSame(forbidden, chartForbidden);
        verify(service).listForPatient(PATIENT_ID);

        when(service.verify(ENTRY_ID, 1)).thenThrow(stale);
        ApiException gotStale = assertThrows(ApiException.class, () -> controller.verify(ENTRY_ID, "\"1\""));
        assertSame(stale, gotStale);
        verify(service).verify(ENTRY_ID, 1);

        when(service.verify(ENTRY_ID, 2)).thenThrow(conflict);
        ApiException gotConflict = assertThrows(ApiException.class, () -> controller.verify(ENTRY_ID, "\"2\""));
        assertSame(conflict, gotConflict);
        verify(service).verify(ENTRY_ID, 2);

        when(service.verify(ENTRY_ID, 3)).thenThrow(notFound);
        ApiException verifyNotFound = assertThrows(ApiException.class,
                () -> controller.verify(ENTRY_ID, "\"3\""));
        assertSame(notFound, verifyNotFound);
        verify(service).verify(ENTRY_ID, 3);

        when(service.record(org.mockito.ArgumentMatchers.any())).thenThrow(notFound);
        RecordEntryCommand command = new RecordEntryCommand(PATIENT_ID, null, EntryType.PROBLEM,
                "text", null, null, EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT,
                null, null, null, null, null, null, null);
        ApiException recordNotFound = assertThrows(ApiException.class, () -> controller.record(command));
        assertSame(notFound, recordNotFound);
        verify(service).record(command);
    }
}
