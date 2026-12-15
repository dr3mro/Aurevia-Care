package com.aurevia.chart.record;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case unit tests for {@link ChartService} (CLN-07, ARC-02).
 *
 * <p>These tests cover boundary inputs, Unicode pass-through, role/tenant
 * concealment, stale-version conflicts, the no-idempotency-key/no-dedup
 * behavior, and timestamp pass-through that the existing HTTP-level and
 * repository tests do not exercise. They use only synthetic identifiers and
 * content and assert behavior the code has today; no production code is
 * changed.</p>
 */
class ChartServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "clinician-a";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String ENTRY = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final Instant NOW = Instant.parse("2026-11-19T10:00:00Z");

    private ChartRepository repository;
    private AuditAppender audit;
    private TransactionTemplate transactions;
    private ChartService service;

    @BeforeEach
    void setUp() {
        repository = mock(ChartRepository.class);
        audit = mock(AuditAppender.class);
        transactions = mock(TransactionTemplate.class);
        service = new ChartService(repository, new ChartActionPolicy(), transactions, audit,
                Clock.fixed(NOW, ZoneOffset.UTC));
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, TenantContext.PURPOSE, "corr-chart-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(roles.length == 0
                ? new String[] {"clinician"} : roles));
    }

    private static RecordEntryCommand command(String patientId, EntryType type, String text,
                                              String originalCode, String codeSystem,
                                              EntrySource source, PresenceState presence,
                                              String unknownReason, Instant effectiveFrom,
                                              Instant effectiveTo, Instant measuredAt,
                                              String value, String unit, String author) {
        return new RecordEntryCommand(patientId, null, type, text, originalCode, codeSystem,
                source, presence, unknownReason, effectiveFrom, effectiveTo, measuredAt,
                value, unit, author);
    }

    private static RecordEntryCommand baseCommand() {
        return command(PATIENT, EntryType.PROBLEM, "Headache", null, null,
                EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null,
                NOW, null, null, null, null, null);
    }

    private static ChartEntry existing(int version, VerificationState state) {
        return new ChartEntry(ENTRY, PATIENT, "enc-1", EntryType.PROBLEM, "Headache", "R51",
                "diagnosis", null, null, null, EntrySource.CLINICIAN_OBSERVED,
                PresenceState.PRESENT, null, state,
                state == VerificationState.VERIFIED ? "verifier" : null,
                state == VerificationState.VERIFIED ? NOW : null,
                NOW, null, null, null, null, ACTOR, ACTOR, version, NOW);
    }

    /**
     * Null command and malformed/missing identifiers are rejected with 422
     * before any transaction or write.
     */
    @Test
    void nullCommandAndMalformedIdentifiersRejected() {
        ApiException nullCommand = assertThrows(ApiException.class, () -> service.record(null));
        assertEquals(422, nullCommand.status());
        assertEquals("INVALID_COMMAND", nullCommand.code());

        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.record(command(null, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_PATIENT_ID", nullPatient.code());

        ApiException blankPatient = assertThrows(ApiException.class,
                () -> service.record(command("   ", EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_PATIENT_ID", blankPatient.code());

        ApiException badPatient = assertThrows(ApiException.class,
                () -> service.record(command("not-a-uuid", EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_PATIENT_ID", badPatient.code());

        ApiException nullEntryId = assertThrows(ApiException.class, () -> service.get(null));
        assertEquals("INVALID_ENTRY_ID", nullEntryId.code());
        ApiException blankEntryId = assertThrows(ApiException.class, () -> service.get("  "));
        assertEquals("INVALID_ENTRY_ID", blankEntryId.code());
        ApiException badEntryId = assertThrows(ApiException.class, () -> service.get("nope"));
        assertEquals("INVALID_ENTRY_ID", badEntryId.code());

        ApiException nullVerifyId = assertThrows(ApiException.class, () -> service.verify(null, 1));
        assertEquals("INVALID_ENTRY_ID", nullVerifyId.code());
        ApiException badVerifyId = assertThrows(ApiException.class, () -> service.verify("nope", 1));
        assertEquals("INVALID_ENTRY_ID", badVerifyId.code());

        ApiException nullListId = assertThrows(ApiException.class, () -> service.listForPatient(null));
        assertEquals("INVALID_PATIENT_ID", nullListId.code());
        ApiException badListId = assertThrows(ApiException.class,
                () -> service.listForPatient("nope"));
        assertEquals("INVALID_PATIENT_ID", badListId.code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insert(any());
        verify(repository, never()).verify(anyString(), any(Integer.class), anyString(), any());
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), any());
    }

    /**
     * Missing/blank/oversized required fields and oversized optional fields are
     * rejected with stable 422 codes. No write occurs.
     */
    @Test
    void invalidFieldsRejectedWithStableCodes() {
        ApiException missingType = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, null, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_TYPE", missingType.code());

        ApiException nullText = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, null, null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_TEXT", nullText.code());

        ApiException blankText = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "   ", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_TEXT", blankText.code());

        ApiException longText = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "x".repeat(2001), null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null)));
        assertEquals("INVALID_TEXT", longText.code());

        ApiException missingSource = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        null, PresenceState.PRESENT, null, null, null, null, null, null, null)));
        assertEquals("INVALID_SOURCE", missingSource.code());

        ApiException missingPresence = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, null, null, null, null, null, null, null, null)));
        assertEquals("INVALID_PRESENCE", missingPresence.code());

        // Oversized optional trust-boundary fields.
        assertEquals("INVALID_ENCOUNTER_ID", assertThrows(ApiException.class,
                () -> service.record(new RecordEntryCommand(PATIENT, "e".repeat(121), EntryType.PROBLEM,
                        "text", null, null, EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT,
                        null, null, null, null, null, null, null))).code());
        assertEquals("INVALID_CODE", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", "c".repeat(121), "dx",
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null))).code());
        assertEquals("INVALID_CODE", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", "R51", "s".repeat(121),
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null))).code());
        assertEquals("INVALID_UNKNOWN_REASON", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.UNKNOWN, "r".repeat(501),
                        null, null, null, null, null, null))).code());
        assertEquals("INVALID_VALUE", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "text", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, "v".repeat(501), "kg", null))).code());
        assertEquals("INVALID_UNIT", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "text", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, "1", "u".repeat(121), null))).code());
        assertEquals("INVALID_CLINICAL_AUTHOR", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, "a".repeat(121)))).code());
        assertEquals("INVALID_CLINICAL_AUTHOR", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, "   "))).code());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insert(any());
    }

    /**
     * Semantic validation rules reject unpaired codes, invalid unknown-reason
     * combinations, inverted effective periods, incomplete vitals and a
     * clinical author that does not match the recorder.
     */
    @Test
    void semanticValidationRejected() {
        // Code/codeSystem must be paired.
        assertEquals("INVALID_CODE", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", "R51", null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null))).code());
        assertEquals("INVALID_CODE", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, "diagnosis",
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, null))).code());

        // UNKNOWN requires a reason; blank reason is normalized to absent.
        assertEquals("INVALID_UNKNOWN_REASON", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.ALLERGY, "penicillin", null, null,
                        EntrySource.PATIENT_REPORTED, PresenceState.UNKNOWN, null,
                        null, null, null, null, null, null))).code());
        assertEquals("INVALID_UNKNOWN_REASON", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.ALLERGY, "penicillin", null, null,
                        EntrySource.PATIENT_REPORTED, PresenceState.UNKNOWN, "   ",
                        null, null, null, null, null, null))).code());
        // Reason on a non-UNKNOWN assertion is rejected.
        assertEquals("INVALID_UNKNOWN_REASON", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.ALLERGY, "penicillin", null, null,
                        EntrySource.PATIENT_REPORTED, PresenceState.PRESENT, "not-asked",
                        null, null, null, null, null, null))).code());
        assertEquals("INVALID_UNKNOWN_REASON", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.ALLERGY, "penicillin", null, null,
                        EntrySource.PATIENT_REPORTED, PresenceState.ABSENT, "not-asked",
                        null, null, null, null, null, null))).code());

        // Effective end must not precede start.
        assertEquals("INVALID_EFFECTIVE_PERIOD", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null,
                        Instant.parse("2026-11-20T00:00:00Z"), Instant.parse("2026-11-19T00:00:00Z"),
                        null, null, null, null))).code());

        // VITAL requires value, unit and measuredAt.
        assertEquals("INVALID_VITAL", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "weight", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        null, "70", "kg", null))).code());
        assertEquals("INVALID_VITAL", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "weight", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, null, "kg", null))).code());
        assertEquals("INVALID_VITAL", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "weight", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, "70", null, null))).code());
        assertEquals("INVALID_VITAL", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "weight", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, "  ", "kg", null))).code());
        assertEquals("INVALID_VITAL", assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.VITAL, "weight", null, null,
                        EntrySource.DEVICE, PresenceState.PRESENT, null, null, null,
                        NOW, "70", "  ", null))).code());

        // Clinical author may only be the recorder.
        ApiException wrongAuthor = assertThrows(ApiException.class,
                () -> service.record(command(PATIENT, EntryType.PROBLEM, "text", null, null,
                        EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                        null, null, null, "someone-else")));
        assertEquals("INVALID_CLINICAL_AUTHOR", wrongAuthor.code());
        assertEquals("an entry may only attribute clinical authorship to its recorder",
                wrongAuthor.getMessage());

        verify(transactions, never()).execute(any());
        verify(repository, never()).insert(any());
    }

    /**
     * Arabic text, RTL marks and emoji are accepted and preserved on record,
     * including optional fields. Instants at midnight, a DST spring-forward
     * moment and an instant that corresponds to a facility-local offset
     * (+03:00) are passed through unchanged as the same {@link Instant} values
     * (the service has no timezone field/parser; it stores Instants only).
     * Max-length text/author are accepted. Clinical author may be null or the
     * recorder's own subject.
     */
    @Test
    void unicodeMaxLengthAndInstantPassThroughOnRecord() {
        String rtl = "\u200F";
        String text = "صداع مزمن " + rtl + "🩺 headache";
        String encounter = "enc-عيادة-" + rtl + "1";
        String reason = "غير معروف " + rtl + "❓";
        String value = "٣٧.٥ " + rtl + "🌡";
        String unit = "°C/درجة";
        String author = ACTOR; // equal to subject is allowed
        Instant midnightUtc = Instant.parse("2026-03-29T00:00:00Z");
        Instant dstSpringForward = Instant.parse("2026-03-29T01:00:00Z"); // EU DST jump moment

        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        ArgumentCaptor<ChartEntry> inserted = ArgumentCaptor.forClass(ChartEntry.class);

        // Record an UNKNOWN allergy with Arabic/RTL/emoji reason and max-length text.
        // effectiveFrom is midnight UTC; effectiveTo is a later instant (same moment as
        // 2026-04-01T03:00:00+03:00) passed through unchanged as an Instant.
        // clinicalAuthor equal to the recorder subject is accepted.
        String maxText = "ن".repeat(2000);
        Instant facilityOffsetMoment = Instant.parse("2026-04-01T00:00:00Z"); // 2026-04-01T03:00:00+03:00
        service.record(new RecordEntryCommand(PATIENT, encounter, EntryType.ALLERGY, maxText,
                null, null, EntrySource.PATIENT_REPORTED, PresenceState.UNKNOWN, reason,
                midnightUtc, facilityOffsetMoment, null, null, null, author));

        // Record a VITAL with Unicode value/unit and DST/offset instants; clinical author null.
        service.record(new RecordEntryCommand(PATIENT, encounter, EntryType.VITAL, text,
                null, null, EntrySource.DEVICE, PresenceState.PRESENT, null,
                dstSpringForward, null, facilityOffsetMoment, value, unit, null));

        verify(repository, times(2)).insert(inserted.capture());
        ChartEntry first = inserted.getAllValues().get(0);
        assertEquals(maxText, first.originalText());
        assertEquals(encounter, first.encounterId());
        assertEquals(reason, first.unknownReason());
        assertEquals(author, first.clinicalAuthor());
        assertEquals(midnightUtc, first.effectiveFrom());
        assertEquals(facilityOffsetMoment, first.effectiveTo());
        assertEquals(NOW, first.recordedAt());
        assertEquals(VerificationState.UNVERIFIED, first.verification());
        assertEquals(ACTOR, first.dataEntryActor());
        assertEquals(1, first.version());
        assertNotNull(first.id());

        ChartEntry vital = inserted.getAllValues().get(1);
        assertEquals(text, vital.originalText());
        assertEquals(value, vital.value());
        assertEquals(unit, vital.unit());
        assertEquals(dstSpringForward, vital.effectiveFrom());
        assertEquals(facilityOffsetMoment, vital.measuredAt());
        assertEquals(null, vital.clinicalAuthor());
        assertEquals(ACTOR, vital.dataEntryActor());
    }

    /**
     * A PROBLEM with a paired code/codeSystem snapshots a catalog mapping when
     * present, and keeps mapping fields null when no effective catalog entry
     * exists. Original code/text are preserved verbatim.
     */
    @Test
    void problemCatalogMappingIsSnapshottedWhenPresent() {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        ArgumentCaptor<ChartEntry> inserted = ArgumentCaptor.forClass(ChartEntry.class);

        when(repository.lookupCatalog("diagnosis", "R51")).thenReturn(
                Optional.of(new ChartRepository.CatalogHit("R51", "Headache", 7)));
        service.record(command(PATIENT, EntryType.PROBLEM, "صداع", "R51", "diagnosis",
                EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                null, null, null, null));

        when(repository.lookupCatalog("diagnosis", "Z99")).thenReturn(Optional.empty());
        service.record(command(PATIENT, EntryType.PROBLEM, "Unknown code", "Z99", "diagnosis",
                EntrySource.CLINICIAN_OBSERVED, PresenceState.PRESENT, null, null, null,
                null, null, null, null));

        verify(repository, times(2)).insert(inserted.capture());
        ChartEntry mapped = inserted.getAllValues().get(0);
        assertEquals("R51", mapped.originalCode());
        assertEquals("diagnosis", mapped.codeSystem());
        assertEquals("R51", mapped.mappedCode());
        assertEquals("Headache", mapped.mappedText());
        assertEquals(Integer.valueOf(7), mapped.catalogVersion());
        assertEquals("صداع", mapped.originalText());

        ChartEntry unmapped = inserted.getAllValues().get(1);
        assertEquals("Z99", unmapped.originalCode());
        assertEquals(null, unmapped.mappedCode());
        assertEquals(null, unmapped.mappedText());
        assertEquals(null, unmapped.catalogVersion());
    }

    /**
     * An active member with a role that is not permitted is denied (403) and the
     * denial is audited; no data read/write occurs. Assistant may read/create
     * but cannot verify.
     */
    @Test
    void wrongRoleDeniedWithAuditAndNoWrite() {
        // Reception cannot record/read/list/verify.
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("reception"));

        ApiException recordDenied = assertThrows(ApiException.class,
                () -> service.record(baseCommand()));
        assertEquals(403, recordDenied.status());
        assertEquals("FORBIDDEN", recordDenied.code());
        verify(audit).append(any(TenantContext.class), eq("CHART_RECORD"), eq("CHART_RECORD"),
                eq("CHART_ENTRY"), eq("CHART"), eq(PATIENT), eq("DENIED"));
        verify(repository, never()).patientExists(anyString());
        verify(repository, never()).lookupCatalog(anyString(), anyString());
        verify(repository, never()).insert(any());

        ApiException getDenied = assertThrows(ApiException.class, () -> service.get(ENTRY));
        assertEquals(403, getDenied.status());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("DENIED"));
        verify(repository, never()).find(anyString());

        ApiException listDenied = assertThrows(ApiException.class,
                () -> service.listForPatient(PATIENT));
        assertEquals(403, listDenied.status());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(PATIENT), eq("DENIED"));
        verify(repository, never()).chart(anyString());

        ApiException verifyDenied = assertThrows(ApiException.class, () -> service.verify(ENTRY, 1));
        assertEquals(403, verifyDenied.status());
        verify(audit).append(any(TenantContext.class), eq("CHART_VERIFY"), eq("CHART_VERIFY"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("DENIED"));
        verify(repository, never()).find(anyString());
        verify(repository, never()).verify(anyString(), any(Integer.class), anyString(), any());

        // Clinical assistant can be authorized for read/create but not verify.
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("clinical_assistant"));
        ApiException assistantVerify = assertThrows(ApiException.class, () -> service.verify(ENTRY, 1));
        assertEquals(403, assistantVerify.status());
        assertEquals("FORBIDDEN", assistantVerify.code());
        verify(audit, times(2)).append(any(TenantContext.class), eq("CHART_VERIFY"), eq("CHART_VERIFY"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("DENIED"));
        verify(repository, never()).find(anyString());
        verify(repository, never()).verify(anyString(), any(Integer.class), anyString(), any());
    }

    /**
     * No active membership is denied (fail-closed) with a DENIED audit.
     */
    @Test
    void noActiveMembershipDenied() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(false);
        ApiException denied = assertThrows(ApiException.class, () -> service.get(ENTRY));
        assertEquals(403, denied.status());
        assertEquals("FORBIDDEN", denied.code());
        assertEquals("no active membership", denied.getMessage());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("DENIED"));
        verify(repository, never()).activeRoles(anyString());
    }

    /**
     * Missing/cross-tenant identifiers are concealed as 404 NOT_FOUND (record/get/verify)
     * with NOT_FOUND audit. listForPatient returns an empty ChartView (not 404) when the
     * repository returns no visible rows, which is the service's current concealment behavior.
     */
    @Test
    void missingOrOtherTenantResourceConcealed() {
        authorized();

        // Record against a patient not visible in this tenant.
        when(repository.patientExists(PATIENT)).thenReturn(false);
        ApiException missingPatient = assertThrows(ApiException.class,
                () -> service.record(baseCommand()));
        assertEquals(404, missingPatient.status());
        assertEquals("NOT_FOUND", missingPatient.code());
        assertEquals("patient not found", missingPatient.getMessage());
        verify(audit).append(any(TenantContext.class), eq("CHART_RECORD"), eq("CHART_RECORD"),
                eq("CHART_ENTRY"), eq("CHART"), eq(PATIENT), eq("NOT_FOUND"));
        verify(repository, never()).insert(any());

        // Get missing/cross-tenant entry.
        when(repository.find(ENTRY)).thenReturn(Optional.empty());
        ApiException missingEntry = assertThrows(ApiException.class, () -> service.get(ENTRY));
        assertEquals(404, missingEntry.status());
        assertEquals("NOT_FOUND", missingEntry.code());
        assertEquals("chart entry not found", missingEntry.getMessage());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("NOT_FOUND"));

        // Verify missing/cross-tenant entry.
        ApiException missingVerify = assertThrows(ApiException.class, () -> service.verify(ENTRY, 1));
        assertEquals(404, missingVerify.status());
        assertEquals("NOT_FOUND", missingVerify.code());
        assertEquals("chart entry not found", missingVerify.getMessage());
        verify(audit).append(any(TenantContext.class), eq("CHART_VERIFY"), eq("CHART_VERIFY"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("NOT_FOUND"));
        verify(repository, never()).verify(anyString(), any(Integer.class), anyString(), any());

        // listForPatient: no visible rows -> empty view (not 404), SUCCESS audit.
        when(repository.chart(PATIENT)).thenReturn(List.of());
        ChartView view = service.listForPatient(PATIENT);
        assertEquals(List.of(), view.entries());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(PATIENT), eq("SUCCESS"));
    }

    /**
     * Stale version is rejected before lifecycle state (412 STALE_VERSION). A
     * CAS miss after a matching version also yields 412. An already-verified
     * entry at the expected version yields 409 ALREADY_VERIFIED.
     */
    @Test
    void staleVersionAndAlreadyVerifiedConflicts() {
        authorized();
        ChartEntry unverified = existing(2, VerificationState.UNVERIFIED);

        // Version mismatch (stale) -> 412, no CAS attempt.
        when(repository.find(ENTRY)).thenReturn(Optional.of(unverified));
        ApiException stale = assertThrows(ApiException.class, () -> service.verify(ENTRY, 1));
        assertEquals(412, stale.status());
        assertEquals("STALE_VERSION", stale.code());
        verify(repository, never()).verify(anyString(), any(Integer.class), anyString(), any());

        // CAS returns false (concurrent winner) -> 412.
        when(repository.find(ENTRY)).thenReturn(Optional.of(unverified));
        when(repository.verify(eq(ENTRY), eq(2), eq(ACTOR), eq(NOW))).thenReturn(false);
        ApiException casLost = assertThrows(ApiException.class, () -> service.verify(ENTRY, 2));
        assertEquals(412, casLost.status());
        assertEquals("STALE_VERSION", casLost.code());
        verify(repository).verify(eq(ENTRY), eq(2), eq(ACTOR), eq(NOW));

        // Already verified at expected version -> 409.
        ChartEntry verified = existing(3, VerificationState.VERIFIED);
        when(repository.find(ENTRY)).thenReturn(Optional.of(verified));
        ApiException already = assertThrows(ApiException.class, () -> service.verify(ENTRY, 3));
        assertEquals(409, already.status());
        assertEquals("ALREADY_VERIFIED", already.code());
        assertEquals("entry is already verified", already.getMessage());

        // Stale version takes precedence over already-verified state.
        when(repository.find(ENTRY)).thenReturn(Optional.of(verified));
        ApiException staleWins = assertThrows(ApiException.class, () -> service.verify(ENTRY, 2));
        assertEquals(412, staleWins.status());
        assertEquals("STALE_VERSION", staleWins.code());

        verify(audit, times(4)).append(any(TenantContext.class), eq("CHART_VERIFY"), eq("CHART_VERIFY"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("CONFLICT"));
    }

    /**
     * No tenant context (unauthenticated) is rejected with 401. Valid UUIDs and
     * a valid command are used so each call reaches the context() check (get/verify/list
     * validate UUID before context; record checks context before validation).
     */
    @Test
    void unauthenticatedContextRejected() {
        TenantContext.clear();

        ApiException record = assertThrows(ApiException.class,
                () -> service.record(baseCommand()));
        assertEquals(401, record.status());
        assertEquals("UNAUTHENTICATED", record.code());

        ApiException get = assertThrows(ApiException.class, () -> service.get(ENTRY));
        assertEquals(401, get.status());
        assertEquals("UNAUTHENTICATED", get.code());

        ApiException verifyErr = assertThrows(ApiException.class, () -> service.verify(ENTRY, 1));
        assertEquals(401, verifyErr.status());
        assertEquals("UNAUTHENTICATED", verifyErr.code());

        ApiException list = assertThrows(ApiException.class, () -> service.listForPatient(PATIENT));
        assertEquals(401, list.status());
        assertEquals("UNAUTHENTICATED", list.code());

        verify(transactions, never()).execute(any());
        verify(audit, never()).append(any(), any(), any(), any(), any(), any(), any());
    }

    /**
     * Not applicable: {@code ChartService.record} takes no idempotency key (HTTP
     * idempotency is owned by the idempotency interceptor). Current behavior is
     * no deduplication: two sequential identical record() calls insert two rows
     * with distinct generated IDs, and two concurrent identical record() calls
     * also both insert. This characterizes the "same idempotency key twice/concurrently"
     * request against the real service inputs.
     */
    @Test
    void noIdempotencyKeySequentialAndConcurrentRecordBothInsert() throws Exception {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        ArgumentCaptor<ChartEntry> inserted = ArgumentCaptor.forClass(ChartEntry.class);

        RecordEntryCommand cmd = baseCommand();
        ChartEntry first = service.record(cmd);
        ChartEntry second = service.record(cmd);

        verify(repository, times(2)).insert(inserted.capture());
        String firstId = inserted.getAllValues().get(0).id();
        String secondId = inserted.getAllValues().get(1).id();
        assertNotNull(firstId);
        assertNotNull(secondId);
        assertNotEquals(firstId, secondId);
        assertNotEquals(first.id(), second.id());

        // Concurrent identical calls: both insert (no dedup). TenantContext is
        // thread-local, so propagate it per worker; do not block inside insert.
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicReference<Throwable> error = new AtomicReference<>();
        AtomicReference<ChartEntry> r1 = new AtomicReference<>();
        AtomicReference<ChartEntry> r2 = new AtomicReference<>();

        Runnable worker = () -> {
            TenantContext.set(new TenantContext(ORG, ACTOR, TenantContext.PURPOSE, "corr-chart-concurrent"));
            try {
                ready.countDown();
                if (!start.await(5, TimeUnit.SECONDS)) {
                    throw new AssertionError("start latch timed out");
                }
                ChartEntry result = service.record(cmd);
                if (r1.compareAndSet(null, result)) {
                    return;
                }
                r2.set(result);
            } catch (Throwable t) {
                error.compareAndSet(null, t);
            } finally {
                TenantContext.clear();
            }
        };

        Thread t1 = new Thread(worker, "chart-record-1");
        Thread t2 = new Thread(worker, "chart-record-2");
        t1.start();
        t2.start();
        assertTrue(ready.await(5, TimeUnit.SECONDS), "workers did not become ready");
        start.countDown();
        t1.join(5000);
        t2.join(5000);
        if (error.get() != null) {
            throw new AssertionError("concurrent record failed", error.get());
        }
        assertTrue(!t1.isAlive() && !t2.isAlive(), "workers did not finish");

        verify(repository, times(4)).insert(any(ChartEntry.class));
        assertNotNull(r1.get());
        assertNotNull(r2.get());
        assertNotEquals(r1.get().id(), r2.get().id());
    }

    /**
     * A PROBLEM with no original code records successfully without catalog lookup.
     * Covers the catalog-lookup guard false side for PROBLEM+null code.
     */
    @Test
    void problemWithoutCodeRecordsWithoutCatalogLookup() {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);
        ArgumentCaptor<ChartEntry> inserted = ArgumentCaptor.forClass(ChartEntry.class);

        ChartEntry created = service.record(baseCommand()); // PROBLEM, no code/codeSystem
        verify(repository, never()).lookupCatalog(anyString(), anyString());
        verify(repository).insert(inserted.capture());
        ChartEntry entry = inserted.getValue();
        assertEquals(EntryType.PROBLEM, entry.type());
        assertEquals(null, entry.originalCode());
        assertEquals(null, entry.codeSystem());
        assertEquals(null, entry.mappedCode());
        assertEquals(null, entry.mappedText());
        assertEquals(null, entry.catalogVersion());
        assertEquals(VerificationState.UNVERIFIED, entry.verification());
        assertEquals(1, entry.version());
        assertEquals(created.id(), entry.id());
        verify(audit).append(any(TenantContext.class), eq("CHART_RECORD"), eq("CHART_RECORD"),
                eq("CHART_ENTRY"), eq("CHART"), eq(entry.id()), eq("SUCCESS"));
    }

    /**
     * Data-integrity conflicts on insert are translated and audited (NOT_FOUND for
     * SQLState 23503, CONFLICT otherwise). No SUCCESS audit is emitted.
     */
    @Test
    void recordInsertDataIntegrityViolationTranslatedAndAudited() {
        authorized();
        when(repository.patientExists(PATIENT)).thenReturn(true);

        // FK-style violation (23503) -> 404 NOT_FOUND per SqlFailureTranslator.
        doAnswer(invocation -> { throw new DataIntegrityViolationException("fk",
                new java.sql.SQLException("fk", "23503")); })
                .when(repository).insert(any(ChartEntry.class));
        ApiException notFound = assertThrows(ApiException.class,
                () -> service.record(baseCommand()));
        assertEquals(404, notFound.status());
        assertEquals("NOT_FOUND", notFound.code());

        // Non-23503 violation -> 409 CONFLICT.
        doAnswer(invocation -> { throw new DataIntegrityViolationException("duplicate"); })
                .when(repository).insert(any(ChartEntry.class));
        ApiException conflict = assertThrows(ApiException.class,
                () -> service.record(baseCommand()));
        assertEquals(409, conflict.status());
        assertEquals("CONFLICT", conflict.code());

        ArgumentCaptor<String> outcome = ArgumentCaptor.forClass(String.class);
        verify(audit, times(2)).append(any(TenantContext.class), eq("CHART_RECORD"), eq("CHART_RECORD"),
                eq("CHART_ENTRY"), eq("CHART"), anyString(), outcome.capture());
        assertEquals("NOT_FOUND", outcome.getAllValues().get(0));
        assertEquals("CONFLICT", outcome.getAllValues().get(1));
    }

    /**
     * Successful verification promotes the entry, applies clinical-author coalesce
     * (null author becomes verifier, existing author preserved), and audits SUCCESS.
     */
    @Test
    void verifySuccessCoalescesClinicalAuthorAndAudits() {
        authorized();

        ChartEntry unverifiedNullAuthor = new ChartEntry(ENTRY, PATIENT, "enc-1", EntryType.PROBLEM,
                "Headache", "R51", "diagnosis", null, null, null, EntrySource.CLINICIAN_OBSERVED,
                PresenceState.PRESENT, null, VerificationState.UNVERIFIED, null, null,
                NOW, null, null, null, null, null, ACTOR, 2, NOW);
        when(repository.find(ENTRY)).thenReturn(Optional.of(unverifiedNullAuthor));
        when(repository.verify(eq(ENTRY), eq(2), eq(ACTOR), eq(NOW))).thenReturn(true);

        ChartEntry verified = service.verify(ENTRY, 2);
        assertEquals(VerificationState.VERIFIED, verified.verification());
        assertEquals(ACTOR, verified.verifiedBy());
        assertEquals(NOW, verified.verifiedAt());
        assertEquals(3, verified.version());
        // Null clinical author is coalesced to verifier.
        assertEquals(ACTOR, verified.clinicalAuthor());
        assertEquals(ACTOR, verified.dataEntryActor());
        verify(audit).append(any(TenantContext.class), eq("CHART_VERIFY"), eq("CHART_VERIFY"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("SUCCESS"));

        // Existing clinical author is preserved.
        ChartEntry unverifiedWithAuthor = new ChartEntry(ENTRY, PATIENT, "enc-1", EntryType.PROBLEM,
                "Headache", "R51", "diagnosis", null, null, null, EntrySource.CLINICIAN_OBSERVED,
                PresenceState.PRESENT, null, VerificationState.UNVERIFIED, null, null,
                NOW, null, null, null, null, "original-author", ACTOR, 1, NOW);
        when(repository.find(ENTRY)).thenReturn(Optional.of(unverifiedWithAuthor));
        when(repository.verify(eq(ENTRY), eq(1), eq(ACTOR), eq(NOW))).thenReturn(true);

        ChartEntry verifiedPreserved = service.verify(ENTRY, 1);
        assertEquals("original-author", verifiedPreserved.clinicalAuthor());
        assertEquals(ACTOR, verifiedPreserved.verifiedBy());
        assertEquals(2, verifiedPreserved.version());
    }

    /**
     * Successful read paths return visible entries and audit SUCCESS.
     */
    @Test
    void getAndListReturnVisibleEntries() {
        authorized();
        ChartEntry entry = existing(1, VerificationState.UNVERIFIED);
        when(repository.find(ENTRY)).thenReturn(Optional.of(entry));
        ChartEntry found = service.get(ENTRY);
        assertEquals(entry, found);
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(ENTRY), eq("SUCCESS"));

        when(repository.chart(PATIENT)).thenReturn(List.of(entry));
        ChartView view = service.listForPatient(PATIENT);
        assertEquals(List.of(entry), view.entries());
        verify(audit).append(any(TenantContext.class), eq("CHART_READ"), eq("CHART_READ"),
                eq("CHART_ENTRY"), eq("CHART"), eq(PATIENT), eq("SUCCESS"));
    }
}
