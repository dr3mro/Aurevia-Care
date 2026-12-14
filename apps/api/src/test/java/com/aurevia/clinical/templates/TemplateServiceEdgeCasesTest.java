package com.aurevia.clinical.templates;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;

/**
 * Edge-case coverage for {@link TemplateService} (CLN-04, ARC-02) with synthetic
 * data only. Each case pins current service behavior: validation, authorization,
 * tenant isolation, and conflict/atomic protections. Inputs that the service does
 * not have (idempotency key, stale-version token, time-zone/Instant field) are not
 * fabricated; the nearest real protection is asserted instead and named in the
 * task notes.
 */
class TemplateServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";

    private final TemplateActor adminA = TemplateActor.of(ORG_A, "admin-a", TemplateService.TENANT_ADMIN);
    private final TemplateActor governorA = TemplateActor.of(ORG_A, "gov-a", TemplateService.CLINICAL_GOVERNANCE);
    private final TemplateActor clinicianA = TemplateActor.of(ORG_A, "clin-a", TemplateService.CLINICIAN);
    private final TemplateActor auditorA = TemplateActor.of(ORG_A, "aud-a", TemplateService.PRIVACY_AUDITOR);

    private InMemoryTemplateStore store;
    private TemplateService service;

    @BeforeEach
    void setUp() {
        store = new InMemoryTemplateStore();
        service = new TemplateService(store);
    }

    private void defineAndApproveObstetricDictionary(String orgId, String suffix, List<String> entries) {
        TemplateActor admin = TemplateActor.of(orgId, "admin-" + suffix, TemplateService.TENANT_ADMIN);
        TemplateActor governor = TemplateActor.of(orgId, "gov-" + suffix, TemplateService.CLINICAL_GOVERNANCE);
        service.defineDictionary(admin, "obstetric_history", entries);
        service.approveDictionary(governor, "obstetric_history");
    }

    private static TemplateNoteRevision obstetricNote(String lmp, String history) {
        return new TemplateNoteRevision(TemplateKind.OBGYN, 1, "PAT-001", "clin-a",
                List.of(new FieldValue("lmp", lmp, null),
                        new FieldValue("obstetricHistory", history, null)));
    }

    private static TemplateNoteRevision soapNote(String chiefConcern) {
        return new TemplateNoteRevision(TemplateKind.SOAP, 1, "PAT-001", "clin-a",
                List.of(new FieldValue("chiefConcern", chiefConcern, "en"),
                        new FieldValue("history", "h", "en"),
                        new FieldValue("exam", "e", "en"),
                        new FieldValue("assessment", "a", "en"),
                        new FieldValue("plan", "p", "en")));
    }

    private static int status(ThrowingRunnable action) {
        ApiException exception = assertThrows(ApiException.class, action::run);
        assertNotNull(exception.code());
        return exception.status();
    }

    private static String code(ThrowingRunnable action) {
        ApiException exception = assertThrows(ApiException.class, action::run);
        return exception.code();
    }

    @FunctionalInterface
    private interface ThrowingRunnable {
        void run();
    }

    @Test
    void defineDictionaryRejectsNullEmptyBlankAndInvalidKeys() {
        // Null/empty/blank are rejected at the trust boundary (CLN-04).
        assertEquals("INVALID_DICTIONARY_KEY", code(() -> service.defineDictionary(adminA, null, List.of("A"))));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "", List.of("A"))));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "   ", List.of("A"))));

        // Too short / bad regex / too long: the service enforces 2-63 lowercase [a-z][a-z0-9_]{1,62}.
        assertEquals(422, status(() -> service.defineDictionary(adminA, "a", List.of("A"))));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "Bad_Key", List.of("A"))));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "1abc", List.of("A"))));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "ab-cd", List.of("A"))));
        String sixtyFive = "a" + "b".repeat(64);
        assertEquals(65, sixtyFive.length());
        assertEquals(422, status(() -> service.defineDictionary(adminA, sixtyFive, List.of("A"))));

        // Maximum accepted length is 63 chars (regex upper bound); boundary is accepted.
        String sixtyThree = "a" + "b".repeat(62);
        assertEquals(63, sixtyThree.length());
        FieldDictionary accepted = service.defineDictionary(adminA, sixtyThree, List.of("A"));
        assertEquals(sixtyThree, accepted.key());
    }

    @Test
    void defineDictionaryRejectsNullEmptyBlankAndDuplicateEntries() {
        assertEquals("INVALID_ENTRIES", code(() -> service.defineDictionary(adminA, "ok_dict", null)));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "ok_dict", List.of())));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "ok_dict", List.of("A", " "))));
        List<String> withNull = new ArrayList<>();
        withNull.add("A");
        withNull.add(null);
        assertEquals(422, status(() -> service.defineDictionary(adminA, "ok_dict", withNull)));
        assertEquals(422, status(() -> service.defineDictionary(adminA, "ok_dict", List.of("A", "A"))));
    }

    @Test
    void defineVersionRejectsMissingKindFieldsAndInvalidFieldDefinitions() {
        service.defineDictionary(adminA, "obstetric_history", List.of("G0P0"));
        service.approveDictionary(governorA, "obstetric_history");

        assertEquals("INVALID_KIND", code(() -> service.defineVersion(adminA, null, BaselineTemplates.fieldsFor(TemplateKind.OBGYN))));
        assertEquals("INVALID_FIELDS", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN, null)));
        assertEquals("INVALID_FIELDS", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN, List.of())));

        assertEquals("INVALID_FIELD_KEY", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition(" ", "label", FieldType.TEXT, false, null, null)))));
        assertEquals("INVALID_FIELD_LABEL", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("k", "", FieldType.TEXT, false, null, null)))));
        assertEquals("INVALID_FIELD_TYPE", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("k", "label", null, false, null, null)))));
        assertEquals("DUPLICATE_FIELD", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("k", "one", FieldType.TEXT, false, null, null),
                        new FieldDefinition("k", "two", FieldType.TEXT, false, null, null)))));

        // CODE field must reference a dictionary key and the dictionary must exist.
        assertEquals("INVALID_DICTIONARY_REF", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("c", "code", FieldType.CODE, true, " ", null)))));
        assertEquals("UNKNOWN_DICTIONARY", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("c", "code", FieldType.CODE, true, "missing_dict", null)))));
    }

    @Test
    void unicodeArabicRtlMarkAndEmojiAreAcceptedInTextValues() {
        // Arabic, RTL mark and emoji are valid clinical free text (CLN-04 language-tagged text).
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.SOAP, BaselineTemplates.fieldsFor(TemplateKind.SOAP));
        service.approveVersion(governorA, TemplateKind.SOAP, 1);

        String arabicWithRtlAndEmoji = "شكوى المريض \u200F😀";
        TemplateNoteRevision note = new TemplateNoteRevision(TemplateKind.SOAP, 1, "PAT-001", "clin-a",
                List.of(new FieldValue("chiefConcern", arabicWithRtlAndEmoji, "ar"),
                        new FieldValue("history", "سجل \u200F", "ar"),
                        new FieldValue("exam", "فحص 😀", "ar"),
                        new FieldValue("assessment", "تقييم", "ar"),
                        new FieldValue("plan", "خطة \u200F😀", "ar")));

        ValidationReport report = service.validate(clinicianA, note);
        assertTrue(report.valid(), "Arabic/RTL/emoji free text should be accepted: " + report.violations());
        SavedNoteRevision saved = service.saveNote(clinicianA, "NOTE-UNICODE", note);
        assertEquals(arabicWithRtlAndEmoji,
                saved.note().values().stream().filter(v -> "chiefConcern".equals(v.fieldKey()))
                        .findFirst().orElseThrow().value());
    }

    @Test
    void unicodeIsAcceptedInDictionaryEntriesButArabicDictionaryKeyIsRejected() {
        // Dictionary entries are opaque codes; non-blank/unique is the only rule, so Unicode is accepted.
        FieldDictionary dict = service.defineDictionary(adminA, "unicode_entries", List.of("قيمه", "😀", "A\u200FB"));
        assertEquals(List.of("قيمه", "😀", "A\u200FB"), dict.entries());

        // Dictionary key is a machine identifier with a strict ASCII regex; Arabic is rejected (real behavior).
        assertEquals("INVALID_DICTIONARY_KEY",
                code(() -> service.defineDictionary(adminA, "قاموس", List.of("A"))));
    }

    @Test
    void noActiveMembershipIsDeniedAcrossProtectedActions() {
        TemplateActor noRoles = new TemplateActor(ORG_A, "nobody", Set.of());
        assertEquals(403, status(() -> service.defineDictionary(noRoles, "obstetric_history", List.of("G0P0"))));
        assertEquals("FORBIDDEN", code(() -> service.defineDictionary(noRoles, "obstetric_history", List.of("G0P0"))));

        // Seed data with an authorized actor so approve/save/audit targets exist.
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);
        service.saveNote(clinicianA, "NOTE-1", obstetricNote("2026-10-01", "G0P0"));

        assertEquals(403, status(() -> service.approveDictionary(noRoles, "obstetric_history")));
        assertEquals(403, status(() -> service.defineVersion(noRoles, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN))));
        assertEquals(403, status(() -> service.approveVersion(noRoles, TemplateKind.OBGYN, 1)));
        assertEquals(403, status(() -> service.saveNote(noRoles, "NOTE-2", obstetricNote("2026-10-01", "G0P0"))));
        assertEquals(403, status(() -> service.auditTrail(noRoles)));

        // Read is also denied when there is no active membership (fail closed, ARC-02).
        assertEquals(403, status(() -> service.dictionary(noRoles, "obstetric_history")));
        assertEquals(403, status(() -> service.effective(noRoles, TemplateKind.OBGYN)));
        assertEquals(403, status(() -> service.history(noRoles, TemplateKind.OBGYN)));
        assertEquals(403, status(() -> service.savedNote(noRoles, "NOTE-1")));
    }

    @Test
    void wrongRoleIsDeniedButActiveNonPrivilegedRoleMayRead() {
        // Wrong role for privileged actions.
        assertEquals(403, status(() -> service.defineDictionary(clinicianA, "obstetric_history", List.of("G0P0"))));
        assertEquals(403, status(() -> service.approveDictionary(adminA, "obstetric_history")));
        assertEquals(403, status(() -> service.approveDictionary(clinicianA, "obstetric_history")));
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        assertEquals(403, status(() -> service.defineVersion(clinicianA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN))));
        assertEquals(403, status(() -> service.approveVersion(adminA, TemplateKind.OBGYN, 1)));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);
        assertEquals(403, status(() -> service.saveNote(adminA, "NOTE-WRONG-ROLE", obstetricNote("2026-10-01", "G0P0"))));
        assertEquals(403, status(() -> service.auditTrail(clinicianA)));

        // Read is allowed for any active role (read actions are not role-gated beyond active membership).
        assertEquals("obstetric_history", service.dictionary(clinicianA, "obstetric_history").key());
        assertEquals(1, service.effective(clinicianA, TemplateKind.OBGYN).version());
        assertEquals(1, service.history(clinicianA, TemplateKind.OBGYN).size());
        service.saveNote(clinicianA, "NOTE-R", obstetricNote("2026-10-01", "G0P0"));
        assertEquals("NOTE-R", service.savedNote(clinicianA, "NOTE-R").noteId());
    }

    @Test
    void crossTenantIdentifiersLookNotFound() {
        // ARC-02: tenant context is derived from actor org; other-tenant ids are concealed as 404.
        // In-memory store proves only the service's concealment decision, not PostgreSQL FORCE RLS.
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);
        service.saveNote(clinicianA, "NOTE-A", obstetricNote("2026-10-01", "G0P0"));

        TemplateActor adminB = TemplateActor.of(ORG_B, "admin-b", TemplateService.TENANT_ADMIN);
        TemplateActor clinicianB = TemplateActor.of(ORG_B, "clin-b", TemplateService.CLINICIAN);

        assertEquals(404, status(() -> service.dictionary(adminB, "obstetric_history")));
        assertEquals("NOT_FOUND", code(() -> service.dictionary(adminB, "obstetric_history")));
        assertEquals(404, status(() -> service.approveDictionary(
                TemplateActor.of(ORG_B, "gov-b", TemplateService.CLINICAL_GOVERNANCE), "obstetric_history")));
        assertEquals(404, status(() -> service.approveVersion(
                TemplateActor.of(ORG_B, "gov-b", TemplateService.CLINICAL_GOVERNANCE), TemplateKind.OBGYN, 1)));
        assertEquals(404, status(() -> service.effective(clinicianB, TemplateKind.OBGYN)));
        assertEquals(404, status(() -> service.history(clinicianB, TemplateKind.OBGYN)));
        assertEquals(404, status(() -> service.savedNote(clinicianB, "NOTE-A")));
        assertEquals(404, status(() -> service.validate(clinicianB,
                new TemplateNoteRevision(TemplateKind.OBGYN, 1, "PAT-001", "clin-b",
                        List.of(new FieldValue("lmp", "2026-10-01", null),
                                new FieldValue("obstetricHistory", "G0P0", null))))));
        assertEquals(404, status(() -> service.saveNote(clinicianB, "NOTE-B",
                new TemplateNoteRevision(TemplateKind.OBGYN, 1, "PAT-001", "clin-b",
                        List.of(new FieldValue("lmp", "2026-10-01", null),
                                new FieldValue("obstetricHistory", "G0P0", null))))));
    }

    @Test
    void staleVersionAndIdempotencyInputsAreNotApplicableButRealConflictsAreEnforced() {
        // No stale-version token / If-Match and no idempotency-key parameter exist in TemplateService.
        // Nearest real protections are asserted here (current behavior).

        // Duplicate dictionary key (natural-key replay protection) -> 409 CONFLICT.
        service.defineDictionary(adminA, "obstetric_history", List.of("G0P0"));
        ApiException duplicate = assertThrows(ApiException.class,
                () -> service.defineDictionary(adminA, "obstetric_history", List.of("G1P1")));
        assertEquals(409, duplicate.status());
        assertEquals("CONFLICT", duplicate.code());

        // Approve already-approved dictionary -> 409 CONFLICT (state conflict, not a stale-version token).
        service.approveDictionary(governorA, "obstetric_history");
        ApiException approvedAgain = assertThrows(ApiException.class,
                () -> service.approveDictionary(governorA, "obstetric_history"));
        assertEquals(409, approvedAgain.status());
        assertEquals("CONFLICT", approvedAgain.code());

        // Unknown version on validate/save is concealed as 404 NOT_FOUND (no version-precondition input).
        assertEquals(404, status(() -> service.validate(clinicianA,
                new TemplateNoteRevision(TemplateKind.OBGYN, 99, "PAT-001", "clin-a",
                        List.of(new FieldValue("lmp", "2026-10-01", null))))));
        assertEquals(404, status(() -> service.approveVersion(governorA, TemplateKind.OBGYN, 99)));
    }

    @Test
    void sameNoteIdSavedTwiceOverwritesCurrentBehavior() {
        // No idempotency-key parameter exists. Nearest real behavior: saving the same noteId
        // overwrites the stored revision (last write wins). This pins current behavior.
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0", "G1P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);

        service.saveNote(clinicianA, "NOTE-SAME", obstetricNote("2026-10-01", "G0P0"));
        SavedNoteRevision overwritten = service.saveNote(clinicianA, "NOTE-SAME", obstetricNote("2026-10-02", "G1P0"));

        SavedNoteRevision loaded = service.savedNote(clinicianA, "NOTE-SAME");
        assertEquals("2026-10-02", loaded.note().values().stream()
                .filter(v -> "lmp".equals(v.fieldKey())).findFirst().orElseThrow().value());
        assertEquals("G1P0", loaded.note().values().stream()
                .filter(v -> "obstetricHistory".equals(v.fieldKey())).findFirst().orElseThrow().value());
        assertEquals("2026-10-02", overwritten.note().values().stream()
                .filter(v -> "lmp".equals(v.fieldKey())).findFirst().orElseThrow().value());
    }

    @Test
    void concurrentDefineVersionAllocatesDistinctVersions() throws Exception {
        // No idempotency-key parameter exists. Nearest real protection for "at the same time":
        // InMemoryTemplateStore.addVersion is atomic, so concurrent defines allocate distinct versions.
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        int attempts = 2;
        ExecutorService pool = Executors.newFixedThreadPool(attempts);
        CountDownLatch ready = new CountDownLatch(attempts);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<TemplateVersion>> futures = new ArrayList<>();
        for (int i = 0; i < attempts; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                assertTrue(start.await(5, TimeUnit.SECONDS));
                return service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
            }));
        }
        assertTrue(ready.await(5, TimeUnit.SECONDS));
        start.countDown();

        Set<Integer> versions = new HashSet<>();
        for (Future<TemplateVersion> future : futures) {
            versions.add(future.get(10, TimeUnit.SECONDS).version());
        }
        pool.shutdown();
        assertTrue(pool.awaitTermination(10, TimeUnit.SECONDS));

        assertEquals(Set.of(1, 2), versions);
        assertEquals(2, service.history(clinicianA, TemplateKind.OBGYN).size());
    }

    @Test
    void dateValidationUsesIsoLocalDateOnlyWithoutTimezoneSupport() {
        // No timezone/Instant field exists; DATE is validated with LocalDate.parse only.
        // Midnight/DST/facility-timezone inputs are N/A as time-zone semantics; nearest real behavior is pinned.
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);

        // DST transition calendar date is a valid ISO local date (no time zone applied).
        ValidationReport dstDate = service.validate(clinicianA, obstetricNote("2026-03-29", "G0P0"));
        assertTrue(dstDate.valid(), "DST calendar date should be accepted as ISO local date: " + dstDate.violations());

        // Midnight/offset/zoned datetime strings are not ISO local dates -> format violation.
        ValidationReport midnightUtc = service.validate(clinicianA, obstetricNote("2026-10-01T00:00:00Z", "G0P0"));
        assertTrue(midnightUtc.violations().contains("format:lmp"), midnightUtc.violations().toString());
        ValidationReport offset = service.validate(clinicianA, obstetricNote("2026-10-01T00:00:00+02:00", "G0P0"));
        assertTrue(offset.violations().contains("format:lmp"), offset.violations().toString());
        ValidationReport offsetDate = service.validate(clinicianA, obstetricNote("2026-10-01+02:00", "G0P0"));
        assertTrue(offsetDate.violations().contains("format:lmp"), offsetDate.violations().toString());
    }

    @Test
    void validateRejectsNullNoteAndReportsUnknownFields() {
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);

        assertEquals("INVALID_NOTE", code(() -> service.validate(clinicianA, null)));

        // Unknown field is reported as a violation (real current behavior).
        ValidationReport report = service.validate(clinicianA,
                new TemplateNoteRevision(TemplateKind.OBGYN, 1, "PAT-001", "clin-a",
                        List.of(new FieldValue("lmp", "2026-10-01", null),
                                new FieldValue("obstetricHistory", "G0P0", null),
                                new FieldValue("extra", "x", null))));
        assertTrue(report.violations().contains("unknown:extra"), report.violations().toString());
    }

    @Test
    void dictionaryKeyBoundaryAndNullFieldPropertiesAreRejected() {
        // 64 chars fails regex (max 63) even though length <= 64 check passes; 63 chars accepted.
        String sixtyFour = "a" + "b".repeat(63);
        assertEquals(64, sixtyFour.length());
        assertEquals(422, status(() -> service.defineDictionary(adminA, sixtyFour, List.of("A"))));

        // Null field key/label also rejected (blank guard).
        assertEquals("INVALID_FIELD_KEY", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition(null, "label", FieldType.TEXT, false, null, null)))));
        assertEquals("INVALID_FIELD_LABEL", code(() -> service.defineVersion(adminA, TemplateKind.OBGYN,
                List.of(new FieldDefinition("k", null, FieldType.TEXT, false, null, null)))));
    }

    @Test
    void approveVersionRequiresApprovedDictionaryAndMissingFamilyIsNotFound() {
        // CODE field references a dictionary that exists but is not approved -> 422.
        service.defineDictionary(adminA, "obstetric_history", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        ApiException notApproved = assertThrows(ApiException.class,
                () -> service.approveVersion(governorA, TemplateKind.OBGYN, 1));
        assertEquals(422, notApproved.status());
        assertEquals("DICTIONARY_NOT_APPROVED", notApproved.code());

        // Missing family read paths -> 404.
        assertEquals(404, status(() -> service.effective(clinicianA, TemplateKind.SOAP)));
        assertEquals(404, status(() -> service.history(clinicianA, TemplateKind.SOAP)));
    }

    @Test
    void dateBoundaryAcceptsLeapDayAndRejectsInvalidCalendarDate() {
        defineAndApproveObstetricDictionary(ORG_A, "a", List.of("G0P0"));
        service.defineVersion(adminA, TemplateKind.OBGYN, BaselineTemplates.fieldsFor(TemplateKind.OBGYN));
        service.approveVersion(governorA, TemplateKind.OBGYN, 1);

        ValidationReport leapDay = service.validate(clinicianA, obstetricNote("2024-02-29", "G0P0"));
        assertTrue(leapDay.valid(), "valid leap day should be accepted: " + leapDay.violations());
        ValidationReport invalidLeap = service.validate(clinicianA, obstetricNote("2023-02-29", "G0P0"));
        assertTrue(invalidLeap.violations().contains("format:lmp"), invalidLeap.violations().toString());
    }
}
