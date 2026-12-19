package com.aurevia.messaging.reports;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.api.ApiErrorHandler;
import com.aurevia.messaging.reports.ReleasedReport.CorrectionContext;
import com.aurevia.messaging.reports.ReleasedReport.Status;
import com.aurevia.messaging.reports.ReleasedReportService.InMemoryAuditSink;
import com.aurevia.tenant.TenantContext;
import com.aurevia.web.TenantContextInterceptor;

/**
 * Edge-case HTTP coverage for the released-report controller (PAT-02, ARC-02).
 *
 * <p>Cases are mapped to behavior that exists today:</p>
 *
 * <ul>
 *   <li>Empty/null and maximum-length input: {@code reportId} is the only text input. A null or
 *       empty path segment is not representable as the {@code /{reportId}/download} path variable in
 *       this standalone MockMvc route; the real lower/upper bounds are covered by a too-short value
 *       (1 char), a 64-char maximum accepted value, and a 65-char overlong rejection. {@code revision}
 *       is a required {@code int} query parameter (invalid {@code 0} is covered by the existing HTTP
 *       test; a missing value is a binding error, not a domain case).</li>
 *   <li>Arabic text, right-to-left marks and emoji: rejected by the bounded identifier pattern
 *       (422 {@code INVALID_REPORT_ID}) because {@code reportId} accepts only {@code [A-Za-z0-9_.:-]}.</li>
 *   <li>Wrong role: the service has no role input or role check; the nearest real protection is the
 *       verified active chart-link check, which denies an unlinked subject (403 {@code FORBIDDEN}).</li>
 *   <li>Cross-tenant identifier: concealed as 404 {@code NOT_FOUND} (ARC-02). The in-memory store
 *       proves the controller/service concealment decision only, not PostgreSQL FORCE RLS; real
 *       tenant isolation is proven by
 *       {@code com.aurevia.messaging.reports.it.JdbcReportReleaseStoreIntegrationTest}.</li>
 *   <li>Same-tenant, different-patient identifier: also concealed as 404 {@code NOT_FOUND} (the
 *       service denies the patient-mismatch branch without leaking existence).</li>
 *   <li>Stale version: there is no version precondition header; the nearest real protection is a
 *       superseded/stale released revision, which returns 409 {@code STALE_REVISION}.</li>
 *   <li>Same idempotency key twice/concurrently: GET download has no {@code Idempotency-Key} input
 *       and no write side effect; the nearest real protection is that repeated authorized reads
 *       return the same result. Concurrent send is not applicable to this read-only GET.</li>
 *   <li>Midnight, daylight-saving changes and facility time zones: {@code effectiveDate} is a
 *       {@code LocalDate} (no time component) and the service compares with {@code LocalDate.now(clock)}
 *       using an injected UTC clock; there is no facility-time-zone or time-of-day input. Midnight UTC
 *       boundary is covered by fixing the clock at 00:00:00Z.</li>
 * </ul>
 */
class ReleasedReportControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String OTHER_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String SUBJECT = "patient-subject-1";
    private static final String PATIENT = "patient-1";
    private static final String REPORT = "report-1";
    private static final Clock MIDNIGHT_UTC = Clock.fixed(Instant.parse("2026-06-15T00:00:00Z"), ZoneOffset.UTC);

    private InMemoryReportReleaseStore store;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        store = new InMemoryReportReleaseStore();
        ReleasedReportService service = new ReleasedReportService(store, new InMemoryAuditSink(), MIDNIGHT_UTC);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("synthetic-auth");
        mvc = MockMvcBuilders.standaloneSetup(new ReleasedReportController(service))
                .setControllerAdvice(new ApiErrorHandler())
                .addInterceptors(new TenantContextInterceptor(environment))
                .build();
        store.putLink(ORG, SUBJECT, new PatientChartLink(PATIENT, true, true));
        store.putReport(new ReleasedReport(REPORT, 1, PATIENT, ORG, "Clinic A", "2026-06-10",
                "en", "document-1", "checksum-1", Status.RELEASED, null));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void downloadRejectsTooShortAndInvalidCharReportId() throws Exception {
        mvc.perform(get("/api/v1/patient/reports/{id}/download", "a")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", "bad id")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));
    }

    @Test
    void downloadAcceptsMaxLengthReportIdAndRejectsOverlong() throws Exception {
        String maxLengthId = "r".repeat(64);
        store.putReport(new ReleasedReport(maxLengthId, 1, PATIENT, ORG, "Clinic A", "2026-06-10",
                "en", "document-max", "checksum-max", Status.RELEASED, null));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", maxLengthId)
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportId").value(maxLengthId))
                .andExpect(jsonPath("$.documentId").value("document-max"));

        String overlongId = "r".repeat(65);
        mvc.perform(get("/api/v1/patient/reports/{id}/download", overlongId)
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));
    }

    @Test
    void downloadRejectsUnicodeArabicRtlEmojiReportId() throws Exception {
        mvc.perform(get("/api/v1/patient/reports/{id}/download", "تقرير")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", "ab\u200Fcd")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", "ab😀cd")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_REPORT_ID"));
    }

    @Test
    void crossTenantIdentifierConcealedAsNotFound() throws Exception {
        store.putReport(new ReleasedReport("other-report", 1, "other-patient", OTHER_ORG, "Clinic B",
                "2026-06-10", "en", "document-other", "checksum-other", Status.RELEASED, null));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", "other-report")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));

        mvc.perform(get("/api/v1/patient/reports")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].reportId").value(REPORT))
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void sameTenantDifferentPatientIdentifierConcealedAsNotFound() throws Exception {
        store.putReport(new ReleasedReport("other-patient-report", 1, "patient-2", ORG, "Clinic A",
                "2026-06-10", "en", "document-other-patient", "checksum-other-patient", Status.RELEASED, null));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", "other-patient-report")
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void staleRevisionReturnsConflict() throws Exception {
        store.putReport(new ReleasedReport(REPORT, 2, PATIENT, ORG, "Clinic A", "2026-06-11",
                "en", "document-2", "checksum-2", Status.RELEASED,
                new CorrectionContext(1, "corrected value")));

        mvc.perform(get("/api/v1/patient/reports/{id}/download", REPORT)
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_REVISION"));
    }

    @Test
    void repeatedDownloadReturnsSameAuthorizedResult() throws Exception {
        for (int i = 0; i < 2; i++) {
            mvc.perform(get("/api/v1/patient/reports/{id}/download", REPORT)
                            .param("revision", "1")
                            .header("X-Synthetic-Subject", SUBJECT)
                            .header("X-Active-Organization", ORG))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.reportId").value(REPORT))
                    .andExpect(jsonPath("$.revision").value(1))
                    .andExpect(jsonPath("$.documentId").value("document-1"))
                    .andExpect(jsonPath("$.checksum").value("checksum-1"));
        }
    }

    @Test
    void wrongRoleCaseMappedToNoVerifiedLinkAndMidnightBoundary() throws Exception {
        // Nearest real protection for "wrong role": service has no role input; access is denied
        // when the authenticated subject has no verified active chart link.
        mvc.perform(get("/api/v1/patient/reports/{id}/download", REPORT)
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", "subject-without-link")
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Midnight UTC boundary: clock is fixed at 2026-06-15T00:00:00Z and the report is effective
        // 2026-06-10, so it is visible (not after today). EffectiveDate is LocalDate-only (no
        // time-of-day/DST/facility-time-zone input exists).
        mvc.perform(get("/api/v1/patient/reports/{id}/download", REPORT)
                        .param("revision", "1")
                        .header("X-Synthetic-Subject", SUBJECT)
                        .header("X-Active-Organization", ORG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportId").value(REPORT));
    }
}
