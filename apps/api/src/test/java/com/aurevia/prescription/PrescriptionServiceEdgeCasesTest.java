package com.aurevia.prescription;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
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
import com.aurevia.catalog.MedicationCatalogItem;
import com.aurevia.catalog.MedicationCatalogVersion;
import com.aurevia.catalog.VersionedCatalogSearch;
import com.aurevia.prescription.PrescriptionContract.Draft;
import com.aurevia.prescription.PrescriptionContract.DrugEntry;
import com.aurevia.prescription.PrescriptionContract.Ingredient;
import com.aurevia.prescription.PrescriptionContract.SelectMedicationRequest;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case boundaries for {@link PrescriptionService} (RX-01, ARC-02).
 *
 * <p>These tests pin current service-level validation, authorization and
 * concealment behavior. Mock-empty lookups prove the service's 404 concealment
 * decision only; real PostgreSQL FORCE RLS isolation is proven by
 * {@code PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing}.
 * No idempotency-key parameter exists on {@link PrescriptionService}; HTTP-layer
 * replay is covered by {@code PrescriptionNegativePathsTest}. No date/time request
 * field exists; clock/Instant effective-date behavior is exercised with a fixed
 * DST-boundary instant.</p>
 */
class PrescriptionServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "clinician-1";
    private static final String DRAFT = "aaaaaaaa-0000-0000-0000-000000000001";
    private static final String PATIENT = "cccccccc-0000-0000-0000-000000000001";
    private static final String ENTRY = "bbbbbbbb-0000-0000-0000-000000000001";
    private static final Instant FROM = Instant.parse("2026-01-01T00:00:00Z");
    private static final Instant TO = Instant.parse("2027-01-01T00:00:00Z");
    private static final Instant AT = Instant.parse("2026-11-19T00:00:00Z");

    private PrescriptionRepository repository;
    private AuditAppender audit;
    private PrescriptionService service;

    @BeforeEach
    void setUp() {
        repository = mock(PrescriptionRepository.class);
        audit = mock(AuditAppender.class);
        TransactionTemplate transactions = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        service = new PrescriptionService(repository, new PrescriptionActions(), transactions, audit,
                Clock.fixed(AT, ZoneOffset.UTC));
        TenantContext.set(new TenantContext(ORG, ACTOR, "PRESCRIPTION_DRAFT", "corr-1"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized(String... roles) {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of(roles));
    }

    private static Draft draft(int version) {
        return new Draft(DRAFT, version, PATIENT, "draft", null, null, null,
                null, null, null, null, null, null, null, null, null, null, ACTOR, null);
    }

    private static DrugEntry drugEntry() {
        return new DrugEntry(ENTRY, 1, "Amoxicillin", "Amoxil", "tablet", "500", "mg",
                List.of(new Ingredient("SUB", null, 0)), true, FROM, TO, "synthetic-market-v1");
    }

    private static SelectMedicationRequest select(String doseValue, String instructions, Integer refills) {
        return new SelectMedicationRequest(ENTRY, doseValue, "mg", "oral", "once daily", "10", "tablet",
                refills, instructions, null);
    }

    @Test
    void createDraftRejectsNullPatientId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(new PrescriptionContract.CreateDraftRequest(null, null, null)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_PATIENTID", failure.code());
        verify(repository, never()).patientExists(anyString());
    }

    @Test
    void createDraftRejectsBlankPatientId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(new PrescriptionContract.CreateDraftRequest("   ", null, null)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_PATIENTID", failure.code());
    }

    @Test
    void selectMedicationRejectsNullCatalogEntryId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT,
                        new SelectMedicationRequest(null, "500", "mg", "oral", "once daily", "10", "tablet",
                                1, "ok", null),
                        1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_CATALOGENTRYID", failure.code());
    }

    @Test
    void selectMedicationRejectsNullDoseValue() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select(null, "ok", 1), 1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_DOSEVALUE", failure.code());
    }

    @Test
    void selectMedicationRejectsEmptyDoseValue() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("   ", "ok", 1), 1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_DOSEVALUE", failure.code());
    }

    @Test
    void checkAllergiesRejectsBlankDraftId() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.checkAllergies(" ",
                        new PrescriptionContract.AllergyCheckRequest(ENTRY)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_ID", failure.code());
    }

    @Test
    void catalogVersionRejectsNullDraftId() {
        ApiException failure = assertThrows(ApiException.class, () -> service.catalogVersion(null));
        assertEquals(422, failure.status());
        assertEquals("INVALID_ID", failure.code());
    }

    @Test
    void getRejectsNullDraftId() {
        ApiException failure = assertThrows(ApiException.class, () -> service.get(null));
        assertEquals(422, failure.status());
        assertEquals("INVALID_ID", failure.code());
    }

    @Test
    void blankOptionalFieldsAreAcceptedAsAbsentOnCreateDraft() {
        authorized("clinician");
        when(repository.patientExists(PATIENT)).thenReturn(true);
        when(repository.find(anyString())).thenReturn(Optional.of(draft(1)));
        // empty/blank optional text normalizes to null and does not block creation
        Draft created = service.createDraft(
                new PrescriptionContract.CreateDraftRequest(PATIENT, "   ", ""));
        assertEquals(DRAFT, created.id());
    }

    @Test
    void createDraftAcceptsMaxLengthOptionalFields() {
        authorized("clinician");
        String max128 = "a".repeat(128);
        when(repository.patientExists(PATIENT)).thenReturn(true);
        when(repository.find(anyString())).thenReturn(Optional.of(draft(1)));
        // exact max length (128) is accepted for encounterReference and destination
        Draft created = service.createDraft(
                new PrescriptionContract.CreateDraftRequest(PATIENT, max128, max128));
        assertEquals(DRAFT, created.id());
    }

    @Test
    void createDraftRejectsEncounterReferenceLongerThanMax() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(
                        new PrescriptionContract.CreateDraftRequest(PATIENT, "a".repeat(129), null)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_ENCOUNTERREFERENCE", failure.code());
    }

    @Test
    void createDraftRejectsDestinationLongerThanMax() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(
                        new PrescriptionContract.CreateDraftRequest(PATIENT, null, "a".repeat(129))));
        assertEquals(422, failure.status());
        assertEquals("INVALID_DESTINATION", failure.code());
    }

    @Test
    void selectMedicationAcceptsMaxLengthTextAndRefillsBoundary() {
        authorized("clinician");
        when(repository.loadForUpdate(DRAFT)).thenReturn(Optional.empty());
        // max length doseValue (32), instructions (1000), refills at upper bound (12)
        // pass validation and reach draft lookup, proving input validation accepted them.
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT,
                        select("d".repeat(32), "i".repeat(1000), 12), 1));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void selectMedicationRejectsDoseValueLongerThanMax() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("d".repeat(33), "ok", 1), 1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_DOSEVALUE", failure.code());
    }

    @Test
    void selectMedicationRejectsRefillsAboveMax() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", "ok", 13), 1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_REFILLS", failure.code());
    }

    @Test
    void selectMedicationRejectsNegativeRefills() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", "ok", -1), 1));
        assertEquals(422, failure.status());
        assertEquals("INVALID_REFILLS", failure.code());
    }

    @Test
    void createDraftAcceptsArabicRtlAndEmojiText() {
        authorized("clinician");
        String unicode = "عيادة-الاستقبال\u200F🙂"; // Arabic + RTL mark + emoji
        when(repository.patientExists(PATIENT)).thenReturn(true);
        when(repository.find(anyString())).thenReturn(Optional.of(draft(1)));
        // validation is trim+length only; non-ASCII text is accepted
        Draft created = service.createDraft(
                new PrescriptionContract.CreateDraftRequest(PATIENT, unicode, unicode));
        assertEquals(DRAFT, created.id());
    }

    @Test
    void selectMedicationAcceptsUnicodeInstructions() {
        authorized("clinician");
        when(repository.loadForUpdate(DRAFT)).thenReturn(Optional.empty());
        String unicodeInstructions = "تناول بعد الأكل \u200F🙂";
        // passes input validation; missing draft proves we got past validation
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", unicodeInstructions, 0), 1));
        assertEquals(404, failure.status());
    }

    @Test
    void searchCatalogAcceptsUnicodeQuery() {
        authorized("clinician");
        when(repository.currentCatalogVersion()).thenReturn(
                new MedicationCatalogVersion(1, "synthetic-market", FROM, "synthetic-market-v1"));
        when(repository.loadMedicationCatalog()).thenReturn(List.of());
        // Arabic query passes optionalText validation (trim+length only)
        VersionedCatalogSearch result = service.searchCatalogWithVersion("أموكسيسيلين", null);
        assertEquals(0, result.items().size());
    }

    @Test
    void createDraftDeniedForTenantAdminRole() {
        authorized("tenant_admin");
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(new PrescriptionContract.CreateDraftRequest(PATIENT, null, null)));
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        assertEquals("missing RX_CREATE_DRAFT permission", failure.getMessage());
        verify(audit).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                org.mockito.ArgumentMatchers.eq("DENIED"));
        verify(repository, never()).patientExists(anyString());
    }

    @Test
    void selectMedicationDeniedForPrivacyAuditorRole() {
        authorized("privacy_auditor");
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", "ok", 1), 1));
        assertEquals(403, failure.status());
        assertEquals("FORBIDDEN", failure.code());
        verify(audit).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                org.mockito.ArgumentMatchers.eq("DENIED"));
        verify(repository, never()).loadForUpdate(anyString());
    }

    @Test
    void createDraftConcealsPatientNotVisibleInTenant() {
        authorized("clinician");
        when(repository.patientExists(PATIENT)).thenReturn(false);
        // mock false proves concealment decision only; real FORCE RLS is proven by
        // PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing
        ApiException failure = assertThrows(ApiException.class,
                () -> service.createDraft(new PrescriptionContract.CreateDraftRequest(PATIENT, null, null)));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void getConcealsMissingDraft() {
        authorized("clinician");
        when(repository.find(DRAFT)).thenReturn(Optional.empty());
        // mock-empty proves concealment decision only; real FORCE RLS is proven by
        // PrescriptionNegativePathsTest#foreignTenantDraftIdLooksLikeNotFoundAndRevealsNothing
        ApiException failure = assertThrows(ApiException.class, () -> service.get(DRAFT));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void catalogVersionConcealsMissingDraft() {
        authorized("clinician");
        when(repository.find(DRAFT)).thenReturn(Optional.empty());
        ApiException failure = assertThrows(ApiException.class, () -> service.catalogVersion(DRAFT));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void checkAllergiesConcealsMissingDraft() {
        authorized("clinician");
        when(repository.find(DRAFT)).thenReturn(Optional.empty());
        ApiException failure = assertThrows(ApiException.class,
                () -> service.checkAllergies(DRAFT, new PrescriptionContract.AllergyCheckRequest(ENTRY)));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void selectMedicationConcealsMissingDraft() {
        authorized("clinician");
        when(repository.loadForUpdate(DRAFT)).thenReturn(Optional.empty());
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", "ok", 1), 1));
        assertEquals(404, failure.status());
        assertEquals("NOT_FOUND", failure.code());
    }

    @Test
    void selectMedicationRejectsStaleVersionWithoutMutation() {
        authorized("clinician");
        when(repository.loadForUpdate(DRAFT)).thenReturn(Optional.of(draft(2)));
        ApiException failure = assertThrows(ApiException.class,
                () -> service.selectMedication(DRAFT, select("500", "ok", 1), 1));
        assertEquals(412, failure.status());
        assertEquals("STALE_VERSION", failure.code());
        verify(repository, never()).selectMedication(anyString(), anyInt(), anyString(), anyInt(), anyString(),
                anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), any(), anyString(),
                anyInt());
        verify(repository, never()).insertOverride(anyString(), anyInt(), anyString(), anyString());
        verify(audit).append(any(), anyString(), anyString(), anyString(), anyString(), anyString(),
                org.mockito.ArgumentMatchers.eq("DENIED"));
    }

    @Test
    void searchCatalogRejectsFormulationLongerThanMax() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.searchCatalogWithVersion(null, "f".repeat(65)));
        assertEquals(422, failure.status());
        assertEquals("INVALID_FORMULATION", failure.code());
    }

    @Test
    void searchCatalogAcceptsMaxLengthQueryAndFormulation() {
        authorized("clinician");
        when(repository.currentCatalogVersion()).thenReturn(
                new MedicationCatalogVersion(1, "synthetic-market", FROM, "synthetic-market-v1"));
        when(repository.loadMedicationCatalog()).thenReturn(List.of());
        // exact max lengths: query 128, formulation 64 pass validation
        VersionedCatalogSearch result = service.searchCatalogWithVersion("q".repeat(128), "f".repeat(64));
        assertEquals(0, result.items().size());
    }

    @Test
    void searchCatalogUsesInstantAtMidnightBoundary() {
        authorized("clinician");
        // No date/time request field exists on the service; nearest real protection is
        // clock.instant() passed to effectiveAt. Midnight boundary is deterministic.
        Clock midnight = Clock.fixed(Instant.parse("2026-11-20T00:00:00Z"), ZoneOffset.UTC);
        TransactionTemplate tx = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(tx).execute(any());
        PrescriptionService midnightService = new PrescriptionService(repository, new PrescriptionActions(),
                tx, audit, midnight);
        when(repository.currentCatalogVersion()).thenReturn(
                new MedicationCatalogVersion(1, "synthetic-market", FROM, "synthetic-market-v1"));
        when(repository.loadMedicationCatalog()).thenReturn(List.of(
                new MedicationCatalogItem(drugEntry(), "oral")));

        VersionedCatalogSearch result = midnightService.searchCatalogWithVersion(null, null);

        assertEquals(1, result.items().size());
        assertEquals("oral", result.items().get(0).route());
    }

    @Test
    void searchCatalogUsesInstantAcrossDstSpringForward() {
        authorized("clinician");
        // No facility time-zone or date/time request field exists; the service compares
        // catalog effective windows by Instant. DST spring-forward instant (US 2026-03-08T07:00:00Z)
        // is handled as an Instant, not local time.
        Clock dst = Clock.fixed(Instant.parse("2026-03-08T07:00:00Z"), ZoneOffset.UTC);
        TransactionTemplate tx = mock(TransactionTemplate.class);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(tx).execute(any());
        PrescriptionService dstService = new PrescriptionService(repository, new PrescriptionActions(),
                tx, audit, dst);
        when(repository.currentCatalogVersion()).thenReturn(
                new MedicationCatalogVersion(1, "synthetic-market", FROM, "synthetic-market-v1"));
        when(repository.loadMedicationCatalog()).thenReturn(List.of(
                new MedicationCatalogItem(drugEntry(), "oral")));

        VersionedCatalogSearch result = dstService.searchCatalogWithVersion(null, null);

        assertEquals(1, result.items().size());
    }
}
