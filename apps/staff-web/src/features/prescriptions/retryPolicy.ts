interface RetryablePrescription {
  state?: string | undefined;
  retryAllowed?: boolean | undefined;
  submissionId?: string | null | undefined;
}

export function canRetryPrescription(
  prescription: RetryablePrescription | undefined,
  partnerStatus: string,
  verifiedAbsentSubmissionId: string,
): boolean {
  const submissionId = prescription?.submissionId ?? '';
  return submissionId !== ''
    && prescription?.state === 'ambiguous'
    && prescription.retryAllowed === true
    && partnerStatus === 'absent'
    && verifiedAbsentSubmissionId === submissionId;
}

export function runRetryIfAllowed(
  prescription: RetryablePrescription | undefined,
  partnerStatus: string,
  verifiedAbsentSubmissionId: string,
  retry: (submissionId: string) => void,
): boolean {
  const submissionId = prescription?.submissionId ?? '';
  if (!canRetryPrescription(prescription, partnerStatus, verifiedAbsentSubmissionId)) {
    return false;
  }
  retry(submissionId);
  return true;
}
