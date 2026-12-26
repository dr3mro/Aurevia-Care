import { describe, expect, it } from 'vitest';
import { canHandoff, canManageReception, canOpenEncounter, canRecordVitals, normalizeIdentifiers, validateIntake, validateVerification, validateVitals, worklistRowLabel } from './domain';

describe('clinicvisit domain', () => {
  it('gates vitals and encounter by role', () => {
    expect(canRecordVitals('reception')).toBe(false);
    expect(canRecordVitals('tenant_admin')).toBe(false);
    expect(canRecordVitals('clinical_assistant')).toBe(true);
    expect(canRecordVitals('clinician')).toBe(true);
    expect(canRecordVitals('privacy_auditor')).toBe(false);

    expect(canOpenEncounter('clinician')).toBe(true);
    expect(canOpenEncounter('clinical_assistant')).toBe(false);
    expect(canOpenEncounter('reception')).toBe(false);

    expect(canManageReception('reception')).toBe(true);
    expect(canManageReception('tenant_admin')).toBe(true);
    expect(canManageReception('clinician')).toBe(false);
  });

  it('normalizes identifiers and validates verification', () => {
    expect(normalizeIdentifiers([' a ', '', 'b'])).toEqual(['a', 'b']);
    expect(validateVerification({ appointmentId: '', identifiers: ['a', 'b'], method: 'two_identifiers', alternateCode: '', alternateReason: '' })).toBe('appointment-required');
    expect(validateVerification({ appointmentId: 'apt-1', identifiers: ['a'], method: 'two_identifiers', alternateCode: '', alternateReason: '' })).toBe('two-identifiers-required');
    expect(validateVerification({ appointmentId: 'apt-1', identifiers: ['a', 'b'], method: 'two_identifiers', alternateCode: '', alternateReason: '' })).toBeNull();
    expect(validateVerification({ appointmentId: 'apt-1', identifiers: [], method: 'documented_alternate', alternateCode: '', alternateReason: 'reason' })).toBe('alternate-required');
    expect(validateVerification({ appointmentId: 'apt-1', identifiers: [], method: 'documented_alternate', alternateCode: 'code', alternateReason: '' })).toBe('alternate-required');
    expect(validateVerification({ appointmentId: 'apt-1', identifiers: [], method: 'documented_alternate', alternateCode: 'code', alternateReason: 'reason' })).toBeNull();
  });

  it('validates intake and vitals', () => {
    expect(validateIntake({ facilityCode: '', patientId: 'p', reason: 'r' })).toBe('facility-required');
    expect(validateIntake({ facilityCode: 'F', patientId: '', reason: 'r' })).toBe('patient-required');
    expect(validateIntake({ facilityCode: 'F', patientId: 'p', reason: '' })).toBe('reason-required');
    expect(validateIntake({ facilityCode: 'F', patientId: 'p', reason: 'r' })).toBeNull();

    expect(validateVitals({ patientId: '', kind: 'pulse', value: '72', unit: '/min', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: false, error: 'missing' });
    expect(validateVitals({ patientId: 'p', kind: '', value: '72', unit: '/min', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: false, error: 'missing' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: '', unit: '/min', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: false, error: 'missing' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: '72', unit: '', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: false, error: 'missing' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: '72', unit: '/min', measuredAt: '' })).toEqual({ ok: false, error: 'missing' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: 'x', unit: '/min', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: false, error: 'invalid-number' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: '72', unit: '/min', measuredAt: 'nope' })).toEqual({ ok: false, error: 'invalid-time' });
    expect(validateVitals({ patientId: 'p', kind: 'pulse', value: '72', unit: '/min', measuredAt: '2026-01-02T09:00:00Z' })).toEqual({ ok: true, value: { kind: 'pulse', value: 72, unit: '/min', measuredAt: '2026-01-02T09:00:00.000Z', patientId: 'p' } });
  });

  it('checks handoff eligibility and labels rows', () => {
    expect(canHandoff({ assigneeSubject: null })).toBe(false);
    expect(canHandoff({ assigneeSubject: '' })).toBe(false);
    expect(canHandoff({ assigneeSubject: 'nurse-1' })).toBe(true);
    expect(worklistRowLabel({ id: 'w1', appointmentId: 'apt-1', patientId: 'p1' })).toBe('apt-1');
    expect(worklistRowLabel({ id: 'w1', appointmentId: null, patientId: 'p1' })).toBe('p1');
  });
});
