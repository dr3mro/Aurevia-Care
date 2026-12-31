import { describe, expect, it, vi } from 'vitest';
import { canRetryPrescription, runRetryIfAllowed } from './retryPolicy';

describe('prescription retry policy', () => {
  it.each([
    ['missing prescription', undefined, 'absent'],
    ['missing submission id', { state: 'ambiguous', retryAllowed: true, submissionId: '' }, 'absent'],
    ['non-ambiguous prescription', { state: 'draft', retryAllowed: true, submissionId: 'sub-1' }, 'absent'],
    ['retry not allowed', { state: 'ambiguous', retryAllowed: false, submissionId: 'sub-1' }, 'absent'],
    ['partner not verified absent', { state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1' }, 'present'],
  ])('rejects retry when %s', (_reason, prescription, partnerStatus) => {
    expect(canRetryPrescription(prescription, partnerStatus, '')).toBe(false);
  });

  it('rejects a submission other than the one verified absent', () => {
    expect(canRetryPrescription(
      { state: 'ambiguous', retryAllowed: true },
      'absent',
      'different-submission',
    )).toBe(false);
  });

  it('runs the retry only when the matching submission was verified absent', () => {
    const retry = vi.fn();
    const prescription = { state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1' };

    expect(runRetryIfAllowed(prescription, 'absent', 'sub-1', retry)).toBe(true);
    expect(retry).toHaveBeenCalledWith('sub-1');
    expect(retry).toHaveBeenCalledTimes(1);

    expect(runRetryIfAllowed({ ...prescription, submissionId: '' }, 'absent', '', retry)).toBe(false);
    expect(runRetryIfAllowed(undefined, 'absent', '', retry)).toBe(false);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
