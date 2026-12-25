package com.aurevia.lab.result;

import com.aurevia.lab.result.LabTypes.VerificationState;

import java.time.Instant;
import java.util.List;

import com.aurevia.api.ApiException;

/**
 * One immutable laboratory report revision.
 *
 * <p>Revisions are appended, never edited. A correction or an entered-in-error
 * links back to the version it supersedes while keeping the prior content,
 * author, verifier and effective time intact. Ownership columns are part of the
 * record so a projection cannot be moved between tenants.</p>
 *
 * @param organizationId         tenant that owns the report
 * @param reportId               tenant-local report identifier
 * @param version                optimistic-concurrency revision number
 * @param supersedesVersion      prior revision number when correcting or voiding, otherwise {@code null}
 * @param patientId              patient the report belongs to
 * @param specimenId             specimen the observations were produced from
 * @param orderId                source order reference
 * @param state                  verification state of this revision
 * @param observations           observations captured in this revision
 * @param actor                  actor who recorded the revision
 * @param verifier               verifier identity when verified, otherwise {@code null}
 * @param effectiveAt            effective time of the revision
 * @param reason                 reason for correction or entered-in-error, when present
 * @param rangeVersion           reference-range policy version used for evaluation
 * @param criticalPolicyVersion  critical-policy version used for evaluation
 */
public record ReportRevision(String organizationId, String reportId, int version,
                             Integer supersedesVersion, String patientId, String specimenId,
                             String orderId, VerificationState state, List<LabObservation> observations,
                             String actor, String verifier, Instant effectiveAt, String reason,
                             Integer rangeVersion, Integer criticalPolicyVersion) {

    /**
     * Validate the ownership, version and observation invariants and copy the list.
     *
     * <p>A correction or entered-in-error revision must carry a non-blank reason because
     * {@link com.aurevia.lab.result.LabTypes.VerificationState#requiresReason()} is true for those states (LAB-02/CLN-05).</p>
     *
     * @throws ApiException when a required field is missing, the link points at a later version,
     *                      or a reason-bearing state has no reason
     */
    public ReportRevision {
        if (organizationId == null || organizationId.isBlank() || reportId == null || reportId.isBlank()
                || version < 1 || (supersedesVersion != null && supersedesVersion >= version)
                || patientId == null || patientId.isBlank()
                || specimenId == null || specimenId.isBlank()
                || orderId == null || orderId.isBlank() || state == null || observations == null
                || actor == null || actor.isBlank()) {
            throw new ApiException(422, "INVALID_REVISION", "invalid report revision");
        }
        if (state.requiresReason() && (reason == null || reason.isBlank())) {
            throw new ApiException(422, "INVALID_REVISION", "a reason is required for this state");
        }
        observations = List.copyOf(observations);
    }

    /**
     * Return the immutable observations of this revision.
     *
     * @return observations in capture order
     */
    @Override
    public List<LabObservation> observations() {
        return List.copyOf(observations);
    }
}
