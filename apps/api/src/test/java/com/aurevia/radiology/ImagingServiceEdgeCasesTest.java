package com.aurevia.radiology;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.aurevia.api.ApiException;
import com.aurevia.radiology.RadCommands.AccessionCommand;
import com.aurevia.radiology.RadCommands.AddendumCommand;
import com.aurevia.radiology.RadCommands.AssociateStudyCommand;
import com.aurevia.radiology.RadCommands.CriticalCommunicationCommand;
import com.aurevia.radiology.RadCommands.IntakeCommand;
import com.aurevia.radiology.RadCommands.ScheduleCommand;
import com.aurevia.radiology.RadCommands.SignCommand;
import com.aurevia.radiology.RadCommands.StudyReviewCommand;
import com.aurevia.radiology.RadPolicyCatalog.InterpreterPrivilege;
import com.aurevia.radiology.RadTypes.Modality;
import com.aurevia.radiology.RadTypes.OrderState;
import com.aurevia.radiology.RadTypes.Urgency;

/**
 * Edge-case coverage for {@link com.aurevia.radiology.ImagingService} (RAD-01, ARC-02).
 *
 * <p>This class documents existing boundary behavior at the service layer with synthetic data:
 * required-text validation, Unicode text acceptance, role boundaries, tenant concealment, and
 * stale-version preconditions where the service enforces them. It does not change production code
 * and does not assert behavior that the current service does not model (HTTP idempotency-key
 * replay/concurrency and facility-timezone/DST handling).</p>
 */
class ImagingServiceEdgeCasesTest {

    private static final String ORG = "org-edge";
    private static final String OTHER_ORG = "org-edge-other";
    private static final String ORDER = "order-edge";
    private static final String PATIENT = "patient-edge";
    private static final String OTHER_PATIENT = "patient-edge-other";
    private static final String ENCOUNTER = "enc-edge";
    private static final String CODE = "CT-CHEST";
    private static final String QUESTION = "rule out pulmonary embolism";
    private static final String SOURCE = "clinic-edge";
    private static final String DEST = "radiology-edge";
    private static final String OWNER = "owner-edge";
    private static final String QUEUE = "rad-edge-queue";
    private static final String REFERRER = "referrer-edge";
    private static final String ACTOR = "actor-edge";
    private static final String INTERPRETER = "interp-edge";
    private static final String ACC = "ACC-EDGE-1";
    private static final String ISSUER = "ISSUER-EDGE";
    private static final String UID = "1.2.840.113619.2.55.3.edge";
    private static final String WORKSTATION = "pacs-edge";
    private static final Instant AT = Instant.parse("2026-11-20T10:00:00Z");
    private static final Instant SCHEDULED = AT.plus(Duration.ofDays(1));

    private static final Set<String> STAFF = Set.of(RadRules.RADIOLOGY_STAFF);
    private static final Set<String> RECEPTION = Set.of(RadRules.RECEPTION);
    private static final Set<String> NO_ROLE = Set.of("finance");
    private static final Set<String> INTERPRETER_ROLES = Set.of(RadRules.INTERPRETER);

    private ImagingService service;

    /** Builds a deterministic service with approved modalities and one effective interpreter privilege. */
    @BeforeEach
    void setUp() {
        RadPolicyCatalog catalog = new RadPolicyCatalog(List.of(Modality.CT, Modality.MRI),
                List.of(new InterpreterPrivilege(INTERPRETER, Modality.CT, true, AT.minusSeconds(60), null)));
        service = new ImagingService(catalog, Clock.fixed(AT, ZoneOffset.UTC));
    }

    private IntakeCommand intake(String org, String subject, Set<String> roles, String orderId,
                                 String patientId, String orderCode, String clinicalQuestion,
                                 String sourceActor, String destination, String workQueue,
                                 String referrer, Urgency urgency) {
        return new IntakeCommand(org, subject, roles, orderId, patientId, ENCOUNTER, orderCode,
                urgency, clinicalQuestion, sourceActor, destination, OWNER, workQueue, referrer,
                Modality.CT);
    }

    private ImagingOrder intaked() {
        return service.intake(intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST,
                QUEUE, REFERRER, Urgency.ROUTINE));
    }

    private ImagingOrder scheduled() {
        ImagingOrder order = intaked();
        return service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, order.version(),
                SCHEDULED, Modality.CT));
    }

    private ImagingOrder accessioned() {
        ImagingOrder order = scheduled();
        return service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, order.version(), ACC, ISSUER));
    }

    private ImagingOrder associated() {
        ImagingOrder order = accessioned();
        return service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER, order.version(),
                UID, PATIENT, ACC, WORKSTATION));
    }

    private Interpretation signed() {
        ImagingOrder order = associated();
        return service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER, order.version(),
                PATIENT, ACC, UID, "technique", "comparison", "findings", "impression", "follow-up",
                "template-v1", "attestation"));
    }

    private static void assertApi(int expectedStatus, String expectedCode, org.junit.jupiter.api.function.Executable action) {
        ApiException ex = assertThrows(ApiException.class, action);
        assertEquals(expectedStatus, ex.status());
        assertEquals(expectedCode, ex.code());
    }

    /** Null or blank required intake fields are rejected with the existing 422 codes. */
    @Test
    void intakeRejectsNullOrBlankRequiredText() {
        assertApi(422, "INVALID_ORGANIZATION", () -> service.intake(
                intake(null, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_ORGANIZATION", () -> service.intake(
                intake(" ", ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_ACTOR", () -> service.intake(
                intake(ORG, " ", STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_ORDER", () -> service.intake(
                intake(ORG, ACTOR, STAFF, " ", PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_PATIENT", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, null, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_ORDER_CODE", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, " ", QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "NO_CLINICAL_QUESTION", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, null, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_SOURCE", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, " ", DEST, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_DESTINATION", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, null, QUEUE, REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_QUEUE", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, " ", REFERRER, Urgency.ROUTINE)));
        assertApi(422, "INVALID_REFERRER", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, null, Urgency.ROUTINE)));
        assertApi(422, "INVALID_URGENCY", () -> service.intake(
                intake(ORG, ACTOR, STAFF, ORDER, PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, null)));
    }

    /** Null or blank required schedule/accession/association fields are rejected with existing codes. */
    @Test
    void scheduleAccessionAndAssociationRejectNullOrBlankRequiredText() {
        ImagingOrder order = intaked();
        assertApi(422, "INVALID_ORGANIZATION", () -> service.schedule(
                new ScheduleCommand(" ", ACTOR, STAFF, ORDER, order.version(), SCHEDULED, Modality.CT)));
        assertApi(422, "INVALID_ACTOR", () -> service.schedule(
                new ScheduleCommand(ORG, null, STAFF, ORDER, order.version(), SCHEDULED, Modality.CT)));
        assertApi(422, "INVALID_ORDER", () -> service.schedule(
                new ScheduleCommand(ORG, ACTOR, STAFF, " ", order.version(), SCHEDULED, Modality.CT)));
        assertApi(422, "INVALID_SCHEDULE", () -> service.schedule(
                new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, order.version(), null, Modality.CT)));

        ImagingOrder scheduled = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, order.version(), SCHEDULED, Modality.CT));
        assertApi(422, "INVALID_ORGANIZATION", () -> service.accession(
                new AccessionCommand(null, ACTOR, STAFF, ORDER, scheduled.version(), ACC, ISSUER)));
        assertApi(422, "INVALID_ACTOR", () -> service.accession(
                new AccessionCommand(ORG, " ", STAFF, ORDER, scheduled.version(), ACC, ISSUER)));
        assertApi(422, "INVALID_ORDER", () -> service.accession(
                new AccessionCommand(ORG, ACTOR, STAFF, null, scheduled.version(), ACC, ISSUER)));
        assertApi(422, "INVALID_ACCESSION", () -> service.accession(
                new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version(), " ", ISSUER)));
        assertApi(422, "INVALID_ISSUER", () -> service.accession(
                new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version(), ACC, null)));

        ImagingOrder accessioned = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version(), ACC, ISSUER));
        assertApi(422, "INVALID_ORGANIZATION", () -> service.associateStudy(
                new AssociateStudyCommand(" ", ACTOR, STAFF, ORDER, accessioned.version(), UID, PATIENT, ACC, WORKSTATION)));
        assertApi(422, "INVALID_ACTOR", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, null, STAFF, ORDER, accessioned.version(), UID, PATIENT, ACC, WORKSTATION)));
        assertApi(422, "INVALID_ORDER", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, ACTOR, STAFF, " ", accessioned.version(), UID, PATIENT, ACC, WORKSTATION)));
        assertApi(422, "INVALID_STUDY", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER, accessioned.version(), " ", PATIENT, ACC, WORKSTATION)));
        assertApi(422, "INVALID_WORKSTATION", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER, accessioned.version(), UID, PATIENT, ACC, null)));
        assertApi(422, "INVALID_PATIENT", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER, accessioned.version(), UID, " ", ACC, WORKSTATION)));
        assertApi(422, "INVALID_ACCESSION", () -> service.associateStudy(
                new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER, accessioned.version(), UID, PATIENT, null, WORKSTATION)));
    }

    /** Null or blank required sign/addendum/critical/review fields are rejected with existing codes. */
    @Test
    void signAddendumCriticalAndReviewRejectNullOrBlankRequiredText() {
        ImagingOrder associated = associated();
        assertApi(422, "INVALID_ORGANIZATION", () -> service.sign(new SignCommand(" ", INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "INVALID_ACTOR", () -> service.sign(new SignCommand(ORG, null, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "INVALID_ORDER", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, " ",
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "INVALID_PATIENT", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), null, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "INVALID_ACCESSION", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, " ", UID, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "INVALID_STUDY", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, null, "t", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "TECHNIQUE_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, " ", "c", "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "COMPARISON_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", null, "f", "i", "fu", "tmpl", "att")));
        assertApi(422, "FINDINGS_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", " ", "i", "fu", "tmpl", "att")));
        assertApi(422, "IMPRESSION_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", null, "fu", "tmpl", "att")));
        assertApi(422, "FOLLOW_UP_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", " ", "tmpl", "att")));
        assertApi(422, "TEMPLATE_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", null, "att")));
        assertApi(422, "ATTESTATION_REQUIRED", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", " ")));

        Interpretation interpretation = service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version(), PATIENT, ACC, UID, "tech", "comp", "find", "imp", "fu", "tmpl", "att"));
        int signedVersion = associated.version() + 1;
        assertEquals(1, interpretation.version());

        assertApi(422, "INVALID_ORGANIZATION", () -> service.addAddendum(new AddendumCommand(" ", INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, "af", "ai", "ar", "aa")));
        assertApi(422, "INVALID_ACTOR", () -> service.addAddendum(new AddendumCommand(ORG, null, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, "af", "ai", "ar", "aa")));
        assertApi(422, "INVALID_ORDER", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, " ",
                signedVersion, PATIENT, UID, "af", "ai", "ar", "aa")));
        assertApi(422, "INVALID_PATIENT", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, " ", UID, "af", "ai", "ar", "aa")));
        assertApi(422, "INVALID_STUDY", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, null, "af", "ai", "ar", "aa")));
        assertApi(422, "FINDINGS_REQUIRED", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, " ", "ai", "ar", "aa")));
        assertApi(422, "IMPRESSION_REQUIRED", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, "af", null, "ar", "aa")));
        assertApi(422, "REASON_REQUIRED", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, "af", "ai", " ", "aa")));
        assertApi(422, "ATTESTATION_REQUIRED", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion, PATIENT, UID, "af", "ai", "ar", null)));

        assertApi(422, "INVALID_ORGANIZATION", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(" ", ACTOR, STAFF, ORDER, signedVersion, PATIENT, UID, "finding", "recipient", "readback")));
        assertApi(422, "INVALID_ACTOR", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, null, STAFF, ORDER, signedVersion, PATIENT, UID, "finding", "recipient", "readback")));
        assertApi(422, "INVALID_ORDER", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, " ", signedVersion, PATIENT, UID, "finding", "recipient", "readback")));
        assertApi(422, "INVALID_PATIENT", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, ORDER, signedVersion, null, UID, "finding", "recipient", "readback")));
        assertApi(422, "INVALID_STUDY", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, ORDER, signedVersion, PATIENT, " ", "finding", "recipient", "readback")));
        assertApi(422, "FINDING_REQUIRED", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, ORDER, signedVersion, PATIENT, UID, " ", "recipient", "readback")));
        assertApi(422, "RECIPIENT_REQUIRED", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, ORDER, signedVersion, PATIENT, UID, "finding", null, "readback")));
        assertApi(422, "READ_BACK_REQUIRED", () -> service.recordCriticalCommunication(
                new CriticalCommunicationCommand(ORG, ACTOR, STAFF, ORDER, signedVersion, PATIENT, UID, "finding", "recipient", " ")));

        // resolveStudyLinkReview: create an open review first.
        ImagingOrder order2 = service.intake(intake(ORG, ACTOR, STAFF, "order-edge-2", PATIENT, CODE, QUESTION, SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE));
        order2 = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, "order-edge-2", order2.version(), SCHEDULED, Modality.CT));
        ImagingOrder accessioned2 = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, "order-edge-2", order2.version(), "ACC-EDGE-2", ISSUER));
        assertApi(422, "LABEL_MISMATCH", () -> service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, "order-edge-2",
                accessioned2.version(), "1.2.840.113619.2.55.3.edge2", OTHER_PATIENT, "ACC-EDGE-2", WORKSTATION)));
        assertApi(422, "INVALID_ORGANIZATION", () -> service.resolveStudyLinkReview(new StudyReviewCommand(" ", ACTOR, STAFF, "order-edge-2", "1.2.840.113619.2.55.3.edge2", "ok")));
        assertApi(422, "INVALID_ACTOR", () -> service.resolveStudyLinkReview(new StudyReviewCommand(ORG, null, STAFF, "order-edge-2", "1.2.840.113619.2.55.3.edge2", "ok")));
        assertApi(422, "INVALID_ORDER", () -> service.resolveStudyLinkReview(new StudyReviewCommand(ORG, ACTOR, STAFF, " ", "1.2.840.113619.2.55.3.edge2", "ok")));
        assertApi(422, "INVALID_STUDY", () -> service.resolveStudyLinkReview(new StudyReviewCommand(ORG, ACTOR, STAFF, "order-edge-2", null, "ok")));
        assertApi(422, "RESOLUTION_REQUIRED", () -> service.resolveStudyLinkReview(new StudyReviewCommand(ORG, ACTOR, STAFF, "order-edge-2", "1.2.840.113619.2.55.3.edge2", " ")));
    }

    /**
     * Non-blank Unicode text (Arabic, RTL mark, emoji) is accepted and preserved as-is because
     * the service only rejects null/blank required text.
     */
    @Test
    void unicodeTextFieldsAreAcceptedAndPreserved() {
        String question = "ألم صدري \u200F🔥 chest pain";
        String source = "عيادة \u200F";
        String dest = "قسم الأشعة 🏥";
        ImagingOrder order = service.intake(new IntakeCommand(ORG, ACTOR, STAFF, ORDER, PATIENT, ENCOUNTER,
                "CT-صدر", Urgency.ROUTINE, question, source, dest, OWNER, "طابور-١", "مُحيل", Modality.CT));
        assertEquals(question, order.clinicalQuestion());
        assertEquals("CT-صدر", order.orderCode());
        assertEquals(source, order.sourceActor());
        assertEquals(dest, order.destination());
        assertEquals("طابور-١", order.workQueue());
        assertEquals("مُحيل", order.referrer());

        ImagingOrder scheduledOrder = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, order.version(), SCHEDULED, Modality.CT));
        ImagingOrder accessionedOrder = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduledOrder.version(), ACC, ISSUER));
        ImagingOrder associatedOrder = service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER,
                accessionedOrder.version(), UID, PATIENT, ACC, WORKSTATION));
        Interpretation signed = service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associatedOrder.version(), PATIENT, ACC, UID, "تقنية \u200F", "مقارنة", "نتائج 🔍", "انطباع", "متابعة", "tmpl-عربي", "إقرار"));
        assertEquals("تقنية \u200F", signed.technique());
        assertEquals("نتائج 🔍", signed.findings());
        assertEquals("انطباع", signed.impression());
        assertEquals("إقرار", signed.attestation());
    }

    /** Service-level role boundaries reject unauthorized commands with 403 FORBIDDEN. */
    @Test
    void wrongRolesAreRejectedAtServiceLayer() {
        assertApi(403, "FORBIDDEN", () -> service.intake(intake(ORG, ACTOR, NO_ROLE, "order-edge-forbidden", PATIENT, CODE, QUESTION,
                SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE)));

        ImagingOrder intaked = intaked();
        assertApi(403, "FORBIDDEN", () -> service.schedule(new ScheduleCommand(ORG, ACTOR, NO_ROLE, ORDER, intaked.version(), SCHEDULED, Modality.CT)));

        ImagingOrder scheduled = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, intaked.version(), SCHEDULED, Modality.CT));
        assertApi(403, "FORBIDDEN", () -> service.accession(new AccessionCommand(ORG, ACTOR, NO_ROLE, ORDER, scheduled.version(), ACC, ISSUER)));

        ImagingOrder accessioned = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version(), ACC, ISSUER));
        assertApi(403, "FORBIDDEN", () -> service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, NO_ROLE, ORDER,
                accessioned.version(), UID, PATIENT, ACC, WORKSTATION)));

        ImagingOrder associated = service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER,
                accessioned.version(), UID, PATIENT, ACC, WORKSTATION));
        assertApi(403, "FORBIDDEN", () -> service.sign(new SignCommand(ORG, INTERPRETER, NO_ROLE, ORDER,
                associated.version(), PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));

        service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER, associated.version(), PATIENT, ACC, UID,
                "t", "c", "f", "i", "fu", "tmpl", "att"));
        int signedVersion = associated.version() + 1;
        assertApi(403, "FORBIDDEN", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, NO_ROLE, ORDER,
                signedVersion, PATIENT, UID, "af", "ai", "ar", "aa")));
        assertApi(403, "FORBIDDEN", () -> service.recordCriticalCommunication(new CriticalCommunicationCommand(
                ORG, ACTOR, NO_ROLE, ORDER, signedVersion, PATIENT, UID, "finding", "recipient", "readback")));

        ImagingOrder reviewOrder = service.intake(intake(ORG, ACTOR, STAFF, "order-edge-review-role", PATIENT, CODE, QUESTION,
                SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE));
        reviewOrder = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, "order-edge-review-role", reviewOrder.version(), SCHEDULED, Modality.CT));
        ImagingOrder reviewAccessioned = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, "order-edge-review-role", reviewOrder.version(), "ACC-EDGE-REV", ISSUER));
        final ImagingOrder finalReviewAccessioned = reviewAccessioned;
        assertApi(422, "LABEL_MISMATCH", () -> service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, "order-edge-review-role",
                finalReviewAccessioned.version(), "1.2.840.113619.2.55.3.edge-rev", OTHER_PATIENT, "ACC-EDGE-REV", WORKSTATION)));
        assertApi(403, "FORBIDDEN", () -> service.resolveStudyLinkReview(new StudyReviewCommand(ORG, ACTOR, NO_ROLE,
                "order-edge-review-role", "1.2.840.113619.2.55.3.edge-rev", "reviewed")));
    }

    /** Cross-tenant reads and interpretation lookups are concealed as 404 NOT_FOUND. */
    @Test
    void crossTenantReadsAreConcealed() {
        ImagingOrder associated = associated();
        service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER, associated.version(), PATIENT, ACC, UID,
                "t", "c", "f", "i", "fu", "tmpl", "att"));

        assertApi(404, "NOT_FOUND", () -> service.read(OTHER_ORG, ORDER));
        assertApi(404, "NOT_FOUND", () -> service.history(OTHER_ORG, ORDER));
        assertApi(404, "NOT_FOUND", () -> service.interpretation(OTHER_ORG, ORDER));
        assertApi(404, "NOT_FOUND", () -> service.interpretations(OTHER_ORG, ORDER));
        assertTrue(service.events(OTHER_ORG).isEmpty());
        assertTrue(service.studyLinkReviews(OTHER_ORG).isEmpty());
    }

    /** Stale expectedVersion is rejected with 412 STALE_VERSION where the service enforces it. */
    @Test
    void staleVersionsAreRejected() {
        ImagingOrder intaked = intaked();
        assertApi(412, "STALE_VERSION", () -> service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, intaked.version() + 1, SCHEDULED, Modality.CT)));

        ImagingOrder scheduled = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, ORDER, intaked.version(), SCHEDULED, Modality.CT));
        assertApi(412, "STALE_VERSION", () -> service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version() + 1, ACC, ISSUER)));

        ImagingOrder accessioned = service.accession(new AccessionCommand(ORG, ACTOR, STAFF, ORDER, scheduled.version(), ACC, ISSUER));
        assertApi(412, "STALE_VERSION", () -> service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER,
                accessioned.version() + 1, UID, PATIENT, ACC, WORKSTATION)));

        ImagingOrder associated = service.associateStudy(new AssociateStudyCommand(ORG, ACTOR, STAFF, ORDER,
                accessioned.version(), UID, PATIENT, ACC, WORKSTATION));
        assertApi(412, "STALE_VERSION", () -> service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                associated.version() + 1, PATIENT, ACC, UID, "t", "c", "f", "i", "fu", "tmpl", "att")));

        service.sign(new SignCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER, associated.version(), PATIENT, ACC, UID,
                "t", "c", "f", "i", "fu", "tmpl", "att"));
        int signedVersion = associated.version() + 1;
        assertApi(412, "STALE_VERSION", () -> service.addAddendum(new AddendumCommand(ORG, INTERPRETER, INTERPRETER_ROLES, ORDER,
                signedVersion + 1, PATIENT, UID, "af", "ai", "ar", "aa")));
        // recordCriticalCommunication checks expectedVersion before study association/match (ImagingService.java).
        assertApi(412, "STALE_VERSION", () -> service.recordCriticalCommunication(new CriticalCommunicationCommand(
                ORG, ACTOR, STAFF, ORDER, signedVersion + 1, PATIENT, UID, "finding", "recipient", "readback")));

        ImagingOrder current = service.read(ORG, ORDER);
        assertEquals(OrderState.SIGNED, current.state());
        assertEquals(signedVersion, current.version());
    }

    /** A duplicate issuer-scoped accession in the same tenant is rejected and leaves the order unchanged. */
    @Test
    void duplicateAccessionIsRejected() {
        ImagingOrder first = accessioned();
        assertEquals(OrderState.ACCESSIONED, first.state());

        ImagingOrder secondIntaked = service.intake(intake(ORG, ACTOR, STAFF, "order-edge-dup", PATIENT, CODE, QUESTION,
                SOURCE, DEST, QUEUE, REFERRER, Urgency.ROUTINE));
        ImagingOrder secondScheduled = service.schedule(new ScheduleCommand(ORG, ACTOR, STAFF, "order-edge-dup",
                secondIntaked.version(), SCHEDULED, Modality.CT));
        assertApi(409, "DUPLICATE_ACCESSION", () -> service.accession(new AccessionCommand(ORG, ACTOR, STAFF,
                "order-edge-dup", secondScheduled.version(), ACC, ISSUER)));

        ImagingOrder unchanged = service.read(ORG, "order-edge-dup");
        assertEquals(OrderState.SCHEDULED, unchanged.state());
        assertEquals(2, unchanged.version());
        assertNull(unchanged.accession());
    }
}
