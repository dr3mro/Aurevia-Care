package com.aurevia.patient;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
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
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case characterization for {@link PatientService} (PAT-01, ARC-02).
 *
 * <p>Only behaviour that exists today is asserted. No production code, existing
 * test, contract or migration is changed. Every identifier is synthetic.</p>
 *
 * <p>Not applicable to this service (no such input exists): stale version
 * precondition, idempotency key (nearest real protection is MRN natural-key
 * conflict, covered by {@link PatientServiceTest}), and time-zone/DST fields
 * (date of birth is a civil {@link java.time.LocalDate}, not an instant). The
 * cross-tenant absence case is asserted as a generic not-found; a mocked
 * repository cannot prove PostgreSQL FORCE RLS, which is owned by the real
 * database isolation tests.</p>
 */
class PatientServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "reception-a";

    private PatientRepository repository;
    private PatientService service;

    @BeforeEach
    void setUp() {
        repository = mock(PatientRepository.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        service = new PatientService(repository, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, PatientRepository.PURPOSE, "corr-edge"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String role) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(role));
    }

    private Patient patient(String id, String name, String normalizedName, String mrn, String issuer) {
        return new Patient(id, 1, mrn, issuer, name, normalizedName,
                "1990-05-20", null, "en", "{}", "[]", "[]");
    }

    // -- max-length accepted (boundary pass) ----------------------------------

    @Test
    void registerAcceptsMaximumLengthNameMrnAndIssuer() {
        String name = "A".repeat(120);
        String mrn = "M".repeat(64);
        String issuer = "I".repeat(32);
        authorized("reception");
        when(repository.findById(anyString())).thenReturn(
                Optional.of(patient("id-max", name, "a".repeat(120), mrn, issuer)));

        Patient registered = service.register(name, mrn, issuer, "1990-05-20", null, "en", null, null, null);

        assertEquals(mrn, registered.mrn());
        assertEquals(issuer, registered.mrnIssuer());
        verify(repository).insert(eq(ORG), anyString(), eq(mrn), eq(issuer), eq(name), eq("a".repeat(120)),
                eq("1990-05-20"), isNull(), eq("en"), eq("{}"), eq("[]"), eq("[]"));
        verify(repository).appendAudit(eq(TenantContext.current()), eq("PATIENT_REGISTER"), anyString(), eq("SUCCESS"));
    }

    @Test
    void getAcceptsMaximumLengthIdentifier() {
        String id = "i".repeat(64);
        authorized("reception");
        when(repository.findById(id)).thenReturn(Optional.of(patient(id, "Valid Name", "valid name", "MRN-1", "CLINIC-A")));

        PatientView view = service.get(id);

        assertEquals(id, view.patient().id());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", id, "SUCCESS");
    }

    @Test
    void searchAcceptsMaximumLengthName() {
        String name = "A".repeat(120);
        String normalized = "a".repeat(120);
        authorized("reception");
        when(repository.search(normalized)).thenReturn(List.of(patient("id-max-search", name, normalized, "MRN-1", "CLINIC-A")));

        List<Patient> results = service.search(name);

        assertEquals(1, results.size());
        verify(repository).search(normalized);
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_SEARCH", "SEARCH", "SUCCESS");
    }

    // -- empty / null input (invalid-input branches) --------------------------

    @Test
    void registerRejectsEmptyStrings() {
        assertEquals("INVALID_NAME", assertThrows(ApiException.class,
                () -> service.register("", "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "CLINIC-A", "", null, "en", null, null, null)).code());
    }

    @Test
    void registerRejectsNullRequiredFields() {
        assertEquals("INVALID_NAME", assertThrows(ApiException.class,
                () -> service.register(null, "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN", assertThrows(ApiException.class,
                () -> service.register("Valid Name", null, "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", null, "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "CLINIC-A", null, null, "en", null, null, null)).code());
    }

    @Test
    void getAndSearchRejectEmptyAndNullInput() {
        assertEquals("INVALID_ID", assertThrows(ApiException.class, () -> service.get("")).code());
        assertEquals("INVALID_ID", assertThrows(ApiException.class, () -> service.get(null)).code());
        assertEquals("INVALID_ID", assertThrows(ApiException.class, () -> service.get("   ")).code());
        assertEquals("INVALID_NAME", assertThrows(ApiException.class, () -> service.search("")).code());
        assertEquals("INVALID_NAME", assertThrows(ApiException.class, () -> service.search(null)).code());
    }

    @Test
    void registerRejectsBlankMrnIssuerAndDob() {
        assertEquals("INVALID_MRN", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "   ", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "   ", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "CLINIC-A", "   ", null, "en", null, null, null)).code());
    }

    // -- Arabic / RTL / emoji -------------------------------------------------

    @Test
    void registerAcceptsArabicNameAndPreservesOriginalSpelling() {
        String arabicName = "\u0623\u062D\u0645\u062F \u0639\u0644\u064A";
        // NFD + mark stripping normalizes ALEF WITH HAMZA ABOVE (U+0623) to ALEF (U+0627).
        String normalizedArabic = "\u0627\u062D\u0645\u062F \u0639\u0644\u064A";
        authorized("reception");
        when(repository.findById(anyString())).thenReturn(
                Optional.of(patient("id-ar", arabicName, normalizedArabic, "MRN-AR-1", "CLINIC-A")));

        Patient registered = service.register(arabicName, "MRN-AR-1", "CLINIC-A", "1990-05-20", null, "ar", null, null, null);

        assertEquals(arabicName, registered.displayName());
        assertEquals(normalizedArabic, PatientService.normalize(arabicName));
        verify(repository).insert(eq(ORG), anyString(), eq("MRN-AR-1"), eq("CLINIC-A"), eq(arabicName),
                eq(normalizedArabic), eq("1990-05-20"), isNull(), eq("ar"), eq("{}"), eq("[]"), eq("[]"));
    }

    @Test
    void rejectsRtlMarkAndEmojiInName() {
        String rtlName = "Amina\u200FKhan";
        String emojiName = "Amina \uD83D\uDE00";
        assertEquals("INVALID_NAME", assertThrows(ApiException.class,
                () -> service.register(rtlName, "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_NAME", assertThrows(ApiException.class,
                () -> service.register(emojiName, "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_NAME", assertThrows(ApiException.class, () -> service.search(rtlName)).code());
    }

    @Test
    void rejectsArabicAndEmojiInMrnAndIssuer() {
        String arabicMrn = "\u0645\u0631\u06461";
        String emojiIssuer = "CLINIC-\uD83D\uDE00";
        assertEquals("INVALID_MRN", assertThrows(ApiException.class,
                () -> service.register("Valid Name", arabicMrn, "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_MRN", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-\uD83D\uDE00", "CLINIC-A", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "\u0645\u0635\u062F\u0631", "1990-01-01", null, "en", null, null, null)).code());
        assertEquals("INVALID_ISSUER", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", emojiIssuer, "1990-01-01", null, "en", null, null, null)).code());
    }

    // -- wrong role -----------------------------------------------------------

    @Test
    void searchDeniesClinicianRoleAndAudits() {
        authorized("clinician");
        ApiException ex = assertThrows(ApiException.class, () -> service.search("Valid Name"));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", "SEARCH", "DENIED");
        verify(repository, never()).search(anyString());
    }

    @Test
    void getDeniesClinicianRoleAndAudits() {
        authorized("clinician");
        ApiException ex = assertThrows(ApiException.class, () -> service.get("id-1"));
        assertEquals(403, ex.status());
        assertEquals("FORBIDDEN", ex.code());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", "id-1", "DENIED");
        verify(repository, never()).findById(anyString());
    }

    // -- cross-tenant / absent identifier looks like not found ----------------

    @Test
    void getAbsentIdentifierIsGenericNotFound() {
        // A mocked repository cannot prove PostgreSQL FORCE RLS; the real
        // two-tenant database tests own ARC-02 isolation evidence. This asserts
        // the service's concealment behavior when a lookup returns no row.
        String otherTenantId = "other-tenant-id";
        authorized("reception");
        when(repository.findById(otherTenantId)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.get(otherTenantId));

        assertEquals(404, ex.status());
        assertEquals("NOT_FOUND", ex.code());
        assertEquals("patient not found", ex.getMessage());
        verify(repository).appendAudit(TenantContext.current(), "PATIENT_READ", otherTenantId, "NOT_FOUND");
    }

    // -- civil DOB only (no time zone / DST field) ----------------------------

    @Test
    void registerRejectsDateTimeWithOffsetAndAcceptsCivilDate() {
        assertEquals("INVALID_DOB", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "CLINIC-A", "1990-01-01T00:00:00Z", null, "en", null, null, null)).code());
        assertEquals("INVALID_DOB", assertThrows(ApiException.class,
                () -> service.register("Valid Name", "MRN-1", "CLINIC-A", "1990-01-01T00:00:00+02:00", null, "en", null, null, null)).code());

        authorized("reception");
        when(repository.findById(anyString())).thenReturn(
                Optional.of(new Patient("id-civil", 1, "MRN-1", "CLINIC-A", "Valid Name", "valid name",
                        "1990-01-01", null, "en", "{}", "[]", "[]")));
        Patient registered = service.register("Valid Name", "MRN-1", "CLINIC-A", "1990-01-01", null, "en", null, null, null);
        assertEquals("1990-01-01", registered.dob());
        verify(repository).insert(eq(ORG), anyString(), eq("MRN-1"), eq("CLINIC-A"), eq("Valid Name"),
                eq("valid name"), eq("1990-01-01"), isNull(), eq("en"), eq("{}"), eq("[]"), eq("[]"));
        verify(repository).appendAudit(eq(TenantContext.current()), eq("PATIENT_REGISTER"), anyString(), eq("SUCCESS"));
    }
}
