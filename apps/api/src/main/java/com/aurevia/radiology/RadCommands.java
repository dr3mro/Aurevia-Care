package com.aurevia.radiology;

import java.time.Instant;
import java.util.Set;

import com.aurevia.radiology.RadTypes.Modality;
import com.aurevia.radiology.RadTypes.Urgency;

/**
 * Command bodies for the imaging domain kernel.
 *
 * <p>Organization, actor, roles and version preconditions are supplied by the
 * caller from the active tenant context and authenticated membership; none is
 * inferred from a resource. Role sets are copied at construction so a command
 * cannot be changed after submission.</p>
 */
public interface RadCommands {

    /**
     * Command that receives an imaging order with urgency and clinical question.
     *
     * @param organizationId       active tenant identifier
     * @param subject              authenticated actor subject
     * @param roles                active roles for the actor
     * @param orderId              imaging order identifier
     * @param patientId            patient identifier
     * @param encounterId          encounter identifier
     * @param orderCode            ordered study code
     * @param urgency              requested urgency
     * @param clinicalQuestion     clinical question for the reader
     * @param sourceActor          ordering actor
     * @param destination          receiving destination
     * @param responsibleClinician named responsible clinician when required
     * @param workQueue            responsible work queue
     * @param referrer             referring subject
     * @param modality             imaging modality
     */
    record IntakeCommand(String organizationId, String subject, Set<String> roles, String orderId,
                         String patientId, String encounterId, String orderCode, Urgency urgency,
                         String clinicalQuestion, String sourceActor, String destination,
                         String responsibleClinician, String workQueue, String referrer,
                         Modality modality) {

        /**
         * Receive an order without a pre-selected modality; scheduling records it later.
         *
         * @param organizationId       active tenant
         * @param subject              authenticated actor
         * @param roles                active roles
         * @param orderId              tenant-local order identifier
         * @param patientId            matched patient identifier
         * @param encounterId          source encounter
         * @param orderCode            local order code
         * @param urgency              clinical urgency
         * @param clinicalQuestion     question for the reader
         * @param sourceActor           ordering actor
         * @param destination          receiving destination
         * @param responsibleClinician named owner when urgency requires one
         * @param workQueue            responsible work queue
         * @param referrer             referring subject
         */
        public IntakeCommand(String organizationId, String subject, Set<String> roles, String orderId,
                             String patientId, String encounterId, String orderCode, Urgency urgency,
                             String clinicalQuestion, String sourceActor, String destination,
                             String responsibleClinician, String workQueue, String referrer) {
            this(organizationId, subject, roles, orderId, patientId, encounterId, orderCode, urgency,
                    clinicalQuestion, sourceActor, destination, responsibleClinician, workQueue,
                    referrer, null);
        }

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public IntakeCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that records a study time and approved modality.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param scheduledAt     scheduled study time
     * @param modality        imaging modality
     */
    record ScheduleCommand(String organizationId, String subject, Set<String> roles, String orderId,
                           int expectedVersion, Instant scheduledAt, Modality modality) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public ScheduleCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that assigns an issuer-scoped accession.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param accession       accession number
     * @param accessionIssuer accession issuer
     */
    record AccessionCommand(String organizationId, String subject, Set<String> roles, String orderId,
                            int expectedVersion, String accession, String accessionIssuer) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public AccessionCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that associates an external study after verifying patient and accession.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param studyInstanceUid study instance UID
     * @param patientId       patient identifier to verify
     * @param accession       accession to verify
     * @param workstationRef  partner workstation reference
     */
    record AssociateStudyCommand(String organizationId, String subject, Set<String> roles,
                                 String orderId, int expectedVersion, String studyInstanceUid,
                                 String patientId, String accession, String workstationRef) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public AssociateStudyCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that resolves a study-link review after a patient or accession mismatch.
     *
     * @param organizationId   active tenant identifier
     * @param subject          authenticated actor subject
     * @param roles            active roles for the actor
     * @param orderId          imaging order identifier
     * @param studyInstanceUid study instance UID under review
     * @param resolution       reviewer resolution text
     */
    record StudyReviewCommand(String organizationId, String subject, Set<String> roles,
                              String orderId, String studyInstanceUid, String resolution) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public StudyReviewCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that signs an interpretation of an associated study.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param patientId       patient identifier to verify
     * @param accession       accession to verify
     * @param studyInstanceUid study instance UID
     * @param technique       technique narrative
     * @param comparison      comparison narrative
     * @param findings        findings narrative
     * @param impression      impression narrative
     * @param followUp        follow-up recommendation
     * @param templateVersion template version used for the report
     * @param attestation     signer attestation text
     */
    record SignCommand(String organizationId, String subject, Set<String> roles, String orderId,
                       int expectedVersion, String patientId, String accession,
                       String studyInstanceUid, String technique, String comparison,
                       String findings, String impression, String followUp, String templateVersion,
                       String attestation) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public SignCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that links a signed addendum to a prior interpretation.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param patientId       patient identifier
     * @param studyInstanceUid study instance UID
     * @param findings        addendum findings narrative
     * @param impression      addendum impression narrative
     * @param reason          reason for the addendum
     * @param attestation     signer attestation text
     */
    record AddendumCommand(String organizationId, String subject, Set<String> roles, String orderId,
                           int expectedVersion, String patientId, String studyInstanceUid,
                           String findings, String impression, String reason, String attestation) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public AddendumCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }

    /**
     * Command that records a critical communication about an associated study.
     *
     * @param organizationId  active tenant identifier
     * @param subject         authenticated actor subject
     * @param roles           active roles for the actor
     * @param orderId         imaging order identifier
     * @param expectedVersion expected current order version
     * @param patientId       patient identifier
     * @param studyInstanceUid study instance UID
     * @param finding         critical finding communicated
     * @param recipient       recipient of the communication
     * @param readBack        read-back confirmation
     */
    record CriticalCommunicationCommand(String organizationId, String subject, Set<String> roles,
                                        String orderId, int expectedVersion, String patientId,
                                        String studyInstanceUid, String finding, String recipient,
                                        String readBack) {

        /**
         * Copy the caller's role set so the command cannot be changed after submission.
         */
        public CriticalCommunicationCommand {
            roles = Set.copyOf(roles);
        }

        /**
         * Return the immutable role set.
         *
         * @return active roles
         */
        @Override
        public Set<String> roles() {
            return Set.copyOf(roles);
        }
    }
}
