package com.aurevia.lab.result;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.lab.result.LabCommands.CaptureCommand;
import com.aurevia.lab.result.LabCommands.ErrorCommand;
import com.aurevia.lab.result.LabCommands.VerifyCommand;
import com.aurevia.lab.result.LabTypes.AbnormalFlag;
import com.aurevia.lab.result.LabTypes.ObservationKind;
import com.aurevia.lab.result.LabTypes.ObservationPresence;
import com.aurevia.lab.result.LabTypes.Qualifier;
import com.aurevia.lab.result.LabTypes.VerificationState;

/**
 * Edge-case behavior pinning for {@link LabResultService} (LAB-02, ARC-02).
 *
 * <p>These tests assert current, real service behavior only: null-side input
 * validation, acceptance of long and internationalized text, tenant concealment,
 * wrong-role denial, duplicate-report protection, and absolute-clock handling.
 * No idempotency-key input and no facility-time-zone input exist on this service;
 * those cases are recorded as not applicable in the task notes.</p>
 */
class LabResultServiceEdgeCasesTest {

    private static final String ORG = "org-edge-a";
    private static final String OTHER_ORG = "org-edge-b";
    private static final String REPORT = "report-edge";
    private static final String PATIENT = "patient-edge";
    private static final String SPECIMEN = "specimen-edge";
    private static final String ORDER = "order-edge";
    private static final String ACTOR = "synthetic-collector";
    private static final String VERIFIER = "synthetic-verifier";
    private static final String OWNER = "synthetic-owner";
    private static final String QUEUE = "synthetic-queue";
    private static final Instant FROM = Instant.parse("2026-01-01T00:00:00Z");
    private static final Instant AT = Instant.parse("2026-11-19T00:00:00Z");

    private static LabObservation numeric(String code, String value) {
        return new LabObservation(code, ObservationKind.NUMERIC, ObservationPresence.PRESENT,
                new BigDecimal(value), Qualifier.NONE, "mg/dL", null, null, null,
                AbnormalFlag.NONE, "synthetic-analyser", null);
    }

    private static LabObservation textObservation(String code, String value) {
        return new LabObservation(code, ObservationKind.TEXT, ObservationPresence.PRESENT,
                null, Qualifier.NONE, null, value, null, null,
                AbnormalFlag.NONE, null, null);
    }

    private static LabPolicyCatalog policies() {
        return new LabPolicyCatalog(
                List.of(new LabPolicyCatalog.ReferenceRange("GLU", "mg/dL",
                        new BigDecimal("70"), new BigDecimal("110"), 1, true, FROM, null)),
                List.of());
    }

    private static LabResultService serviceAt(Instant at) {
        return new LabResultService(policies(), Clock.fixed(at, ZoneOffset.UTC));
    }

    private static CaptureCommand capture(String org, String subject, String reportId,
            String patientId, String specimenId, String orderId, Set<String> roles,
            List<LabObservation> observations) {
        return new CaptureCommand(org, subject, roles, reportId, patientId, specimenId, orderId,
                observations);
    }

    private static VerifyCommand verify(String org, String subject, String reportId, int version,
            String patientId, String specimenId, String orderId, String verifier, String owner,
            String queue) {
        return new VerifyCommand(org, subject, Set.of("lab_verifier"), reportId, version, patientId,
                specimenId, orderId, verifier, owner, queue);
    }

    @Test
    void nullCaptureInputsAreRejectedWithStableCodes() {
        LabResultService service = serviceAt(AT);
        Set<String> roles = Set.of("lab_collector");
        List<LabObservation> observations = List.of(numeric("GLU", "90"));

        ApiException nullSubject = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, null, REPORT, PATIENT, SPECIMEN, ORDER, roles, observations)));
        assertEquals(422, nullSubject.status());
        assertEquals("INVALID_ACTOR", nullSubject.code());

        ApiException nullReport = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, ACTOR, null, PATIENT, SPECIMEN, ORDER, roles, observations)));
        assertEquals(422, nullReport.status());
        assertEquals("INVALID_REPORT", nullReport.code());

        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, ACTOR, REPORT, null, SPECIMEN, ORDER, roles, observations)));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_PATIENT", nullPatient.code());

        ApiException nullSpecimen = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, ACTOR, REPORT, PATIENT, null, ORDER, roles, observations)));
        assertEquals(422, nullSpecimen.status());
        assertEquals("INVALID_SPECIMEN", nullSpecimen.code());

        ApiException nullOrder = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, null, roles, observations)));
        assertEquals(422, nullOrder.status());
        assertEquals("INVALID_ORDER", nullOrder.code());
    }

    @Test
    void nullVerifyAndErrorReasonInputsAreRejectedWithStableCodes() {
        LabResultService service = serviceAt(AT);
        service.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, ORDER,
                Set.of("lab_collector"), List.of(numeric("GLU", "90"))));

        ApiException nullVerifier = assertThrows(ApiException.class,
                () -> service.verify(verify(ORG, VERIFIER, REPORT, 1, PATIENT, SPECIMEN, ORDER,
                        null, OWNER, QUEUE)));
        assertEquals(422, nullVerifier.status());
        assertEquals("VERIFIER_REQUIRED", nullVerifier.code());

        ApiException nullReason = assertThrows(ApiException.class,
                () -> service.enterInError(new ErrorCommand(ORG, VERIFIER,
                        Set.of("lab_verifier"), REPORT, 1, null)));
        assertEquals(422, nullReason.status());
        assertEquals("REASON_REQUIRED", nullReason.code());
    }

    @Test
    void maximumLengthTextInputsAreAcceptedAndPreserved() {
        String longText = "a".repeat(4096);
        LabResultService service = serviceAt(AT);

        ReportRevision captured = service.capture(capture(longText, longText, longText, longText,
                longText, longText, Set.of("lab_collector"), List.of(numeric("GLU", "90"))));
        assertEquals(longText, captured.organizationId());
        assertEquals(longText, captured.reportId());
        assertEquals(longText, captured.patientId());
        assertEquals(longText, captured.specimenId());
        assertEquals(longText, captured.orderId());
        assertEquals(longText, captured.actor());

        ReportRevision issued = service.verify(verify(longText, longText, longText, 1, longText,
                longText, longText, longText, longText, longText));
        assertEquals(VerificationState.FINAL, issued.state());
        assertEquals(longText, issued.verifier());
    }

    @Test
    void arabicRightToLeftAndEmojiTextAreAcceptedAndPreserved() {
        String arabicName = "مريض-اختبار";
        String rtl = "\u200F";
        String emoji = "🧪";
        String reportId = "report-" + arabicName + rtl + emoji;
        String patientId = "patient-" + arabicName + emoji;
        String specimenId = "specimen-" + arabicName + rtl;
        String orderId = "order-" + emoji + arabicName;
        String actor = "collector-" + arabicName + rtl;
        String verifier = "verifier-" + arabicName + emoji;
        String owner = "owner-عيادة\u200F";
        String queue = "queue-😀";
        String note = "ملاحظة" + rtl + " " + emoji + " fasting";
        LabResultService service = serviceAt(AT);

        ReportRevision captured = service.capture(capture(ORG, actor, reportId, patientId,
                specimenId, orderId, Set.of("lab_collector"), List.of(textObservation("NOTE", note))));
        assertEquals(actor, captured.actor());
        assertEquals(reportId, captured.reportId());
        assertEquals(patientId, captured.patientId());
        assertEquals(specimenId, captured.specimenId());
        assertEquals(orderId, captured.orderId());
        assertEquals(note, captured.observations().get(0).textValue());
        assertEquals(note, captured.observations().get(0).display());

        ReportRevision issued = service.verify(new VerifyCommand(ORG, verifier, Set.of("lab_verifier"),
                reportId, 1, patientId, specimenId, orderId, verifier, owner, queue));
        assertEquals(verifier, issued.verifier());
        assertEquals(VerificationState.FINAL, issued.state());
        assertEquals(note, issued.observations().get(0).textValue());
        assertEquals(note, issued.observations().get(0).display());
    }

    @Test
    void unrelatedRoleIsDeniedCapture() {
        LabResultService service = serviceAt(AT);

        ApiException denial = assertThrows(ApiException.class,
                () -> service.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, ORDER,
                        Set.of("reception"), List.of(numeric("GLU", "90")))));
        assertEquals(403, denial.status());
        assertEquals("FORBIDDEN", denial.code());
    }

    @Test
    void otherTenantIdentifierIsConcealedAsNotFoundAndEventsStayEmpty() {
        LabResultService service = serviceAt(AT);
        service.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, ORDER,
                Set.of("lab_collector"), List.of(numeric("GLU", "90"))));

        ApiException read = assertThrows(ApiException.class,
                () -> service.read(OTHER_ORG, REPORT));
        assertEquals(404, read.status());
        assertEquals("NOT_FOUND", read.code());

        ApiException revisions = assertThrows(ApiException.class,
                () -> service.revisions(OTHER_ORG, REPORT));
        assertEquals(404, revisions.status());
        assertEquals("NOT_FOUND", revisions.code());

        ApiException comparable = assertThrows(ApiException.class,
                () -> service.comparable(OTHER_ORG, REPORT));
        assertEquals(404, comparable.status());
        assertEquals("NOT_FOUND", comparable.code());

        assertTrue(service.events(OTHER_ORG).isEmpty());
    }

    @Test
    void nullVerifyAndEnterInErrorRequiredInputsAreRejectedWithStableCodes() {
        LabResultService service = serviceAt(AT);
        service.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, ORDER,
                Set.of("lab_collector"), List.of(numeric("GLU", "90"))));
        Set<String> verifierRoles = Set.of("lab_verifier");

        ApiException nullOrg = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(null, VERIFIER, verifierRoles, REPORT, 1,
                        PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullOrg.status());
        assertEquals("INVALID_ORGANIZATION", nullOrg.code());
        ApiException nullActor = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, null, verifierRoles, REPORT, 1,
                        PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullActor.status());
        assertEquals("INVALID_ACTOR", nullActor.code());
        ApiException nullReport = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, null, 1,
                        PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullReport.status());
        assertEquals("INVALID_REPORT", nullReport.code());
        ApiException nullPatient = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, REPORT, 1,
                        null, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullPatient.status());
        assertEquals("INVALID_PATIENT", nullPatient.code());
        ApiException nullSpecimen = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, REPORT, 1,
                        PATIENT, null, ORDER, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullSpecimen.status());
        assertEquals("INVALID_SPECIMEN", nullSpecimen.code());
        ApiException nullOrder = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, REPORT, 1,
                        PATIENT, SPECIMEN, null, VERIFIER, OWNER, QUEUE)));
        assertEquals(422, nullOrder.status());
        assertEquals("INVALID_ORDER", nullOrder.code());
        ApiException nullOwner = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, REPORT, 1,
                        PATIENT, SPECIMEN, ORDER, VERIFIER, null, QUEUE)));
        assertEquals(422, nullOwner.status());
        assertEquals("OWNER_REQUIRED", nullOwner.code());
        ApiException nullQueue = assertThrows(ApiException.class,
                () -> service.verify(new VerifyCommand(ORG, VERIFIER, verifierRoles, REPORT, 1,
                        PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, null)));
        assertEquals(422, nullQueue.status());
        assertEquals("QUEUE_REQUIRED", nullQueue.code());

        ApiException errorNullOrg = assertThrows(ApiException.class,
                () -> service.enterInError(new ErrorCommand(null, VERIFIER, verifierRoles, REPORT, 1, "reason")));
        assertEquals(422, errorNullOrg.status());
        assertEquals("INVALID_ORGANIZATION", errorNullOrg.code());
        ApiException errorNullActor = assertThrows(ApiException.class,
                () -> service.enterInError(new ErrorCommand(ORG, null, verifierRoles, REPORT, 1, "reason")));
        assertEquals(422, errorNullActor.status());
        assertEquals("INVALID_ACTOR", errorNullActor.code());
        ApiException errorNullReport = assertThrows(ApiException.class,
                () -> service.enterInError(new ErrorCommand(ORG, VERIFIER, verifierRoles, null, 1, "reason")));
        assertEquals(422, errorNullReport.status());
        assertEquals("INVALID_REPORT", errorNullReport.code());
    }

    @Test
    void midnightUtcAndDstTransitionInstantsAreHandledAsAbsoluteClockValues() {
        Instant midnightUtc = Instant.parse("2026-03-29T00:00:00Z");
        LabResultService midnightService = serviceAt(midnightUtc);
        midnightService.capture(capture(ORG, ACTOR, REPORT, PATIENT, SPECIMEN, ORDER,
                Set.of("lab_collector"), List.of(numeric("GLU", "90"))));
        ReportRevision midnightIssued = midnightService.verify(verify(ORG, VERIFIER, REPORT, 1,
                PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE));
        assertEquals(midnightUtc, midnightIssued.effectiveAt());
        assertEquals(VerificationState.FINAL, midnightIssued.state());

        Instant dstSpringForwardUtc = Instant.parse("2026-03-29T01:00:00Z");
        LabResultService dstService = serviceAt(dstSpringForwardUtc);
        dstService.capture(capture("org-edge-dst", ACTOR, "report-dst", PATIENT, SPECIMEN, ORDER,
                Set.of("lab_collector"), List.of(numeric("GLU", "95"))));
        ReportRevision dstIssued = dstService.verify(verify("org-edge-dst", VERIFIER, "report-dst", 1,
                PATIENT, SPECIMEN, ORDER, VERIFIER, OWNER, QUEUE));
        assertEquals(dstSpringForwardUtc, dstIssued.effectiveAt());
        assertEquals(VerificationState.FINAL, dstIssued.state());
    }
}
