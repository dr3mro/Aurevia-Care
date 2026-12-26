import { describe, expect, it } from 'vitest';
import {
  IDENTIFIER_CATEGORIES,
  STRONG_IDENTIFIER_CATEGORIES,
  canHandoff,
  canHandoffRole,
  canManageReception,
  canOpenEncounter,
  canRecordVitals,
  canStartOrComplete,
  normalizeIdentifiers,
  validateIntake,
  validateReschedule,
  validateVerification,
  validateVitals,
  worklistRowLabel,
} from './domain';

describe('clinicvisit domain verification and roles', () => {
  it('exposes the backend-allowed and strong identifier categories', () => {
    expect(IDENTIFIER_CATEGORIES).toEqual([
      'MRN',
      'GOV_ID',
      'PATIENT_ACCOUNT',
      'DOB',
      'VISIT_DATE',
    ]);
    expect(STRONG_IDENTIFIER_CATEGORIES).toEqual(['MRN', 'GOV_ID', 'PATIENT_ACCOUNT']);
  });

  it('gates clinic visit actions by role matching backend policies', () => {
    expect(canRecordVitals('reception')).toBe(false);
    expect(canRecordVitals('tenant_admin')).toBe(false);
    expect(canRecordVitals('clinical_assistant')).toBe(true);
    expect(canRecordVitals('clinician')).toBe(true);
    expect(canRecordVitals('privacy_auditor')).toBe(false);

    expect(canOpenEncounter('clinician')).toBe(true);
    expect(canOpenEncounter('clinical_assistant')).toBe(false);
    expect(canOpenEncounter('reception')).toBe(false);
    expect(canOpenEncounter('tenant_admin')).toBe(false);

    expect(canStartOrComplete('clinician')).toBe(true);
    expect(canStartOrComplete('tenant_admin')).toBe(true);
    expect(canStartOrComplete('reception')).toBe(false);
    expect(canStartOrComplete('clinical_assistant')).toBe(false);

    expect(canManageReception('reception')).toBe(true);
    expect(canManageReception('tenant_admin')).toBe(true);
    expect(canManageReception('clinician')).toBe(false);
    expect(canManageReception('clinical_assistant')).toBe(false);

    expect(canHandoffRole('reception')).toBe(true);
    expect(canHandoffRole('tenant_admin')).toBe(true);
    expect(canHandoffRole('clinical_assistant')).toBe(true);
    expect(canHandoffRole('clinician')).toBe(false);
    expect(canHandoffRole('privacy_auditor')).toBe(false);
  });

  it('normalizes identifier categories to trimmed uppercase', () => {
    expect(normalizeIdentifiers([' mrn ', '', '  ', 'dob'])).toEqual(['MRN', 'DOB']);
  });

  it('validates two-identifier category rules and documented alternates', () => {
    expect(
      validateVerification({
        appointmentId: '',
        identifiers: ['MRN', 'DOB'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('appointment-required');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['MRN'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('two-identifiers-required');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['MRN', 'GOV_ID', 'PATIENT_ACCOUNT', 'DOB', 'VISIT_DATE', 'MRN', 'DOB'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('invalid-identifiers');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['MRN', 'FULL_NAME'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('invalid-identifiers');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['MRN', 'mrn'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('invalid-identifiers');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['DOB', 'VISIT_DATE'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBe('strong-identifier-required');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['mrn', 'dob'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBeNull();
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: ['GOV_ID', 'PATIENT_ACCOUNT'],
        method: 'two_identifiers',
        alternateCode: '',
        alternateReason: '',
      }),
    ).toBeNull();
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: [],
        method: 'documented_alternate',
        alternateCode: '',
        alternateReason: 'reason',
      }),
    ).toBe('alternate-required');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: [],
        method: 'documented_alternate',
        alternateCode: 'ALT_1',
        alternateReason: '',
      }),
    ).toBe('alternate-required');
    expect(
      validateVerification({
        appointmentId: 'apt-1',
        identifiers: [],
        method: 'documented_alternate',
        alternateCode: 'ALT_1',
        alternateReason: 'reason',
      }),
    ).toBeNull();
  });

});

describe('clinicvisit domain scheduling, intake, vitals, and rows', () => {
  it('validates reschedule timestamps safely with optional override reason', () => {
    expect(validateReschedule({ startsAt: '   ', overrideReason: '' })).toEqual({
      ok: false,
      error: 'time-required',
    });
    expect(validateReschedule({ startsAt: 'not-a-timestamp', overrideReason: '' })).toEqual({
      ok: false,
      error: 'invalid-time',
    });
    expect(
      validateReschedule({ startsAt: '2026-01-02T10:00:00Z', overrideReason: 'x'.repeat(201) }),
    ).toEqual({
      ok: false,
      error: 'reason-too-long',
    });
    expect(validateReschedule({ startsAt: '2026-01-02T10:00:00Z', overrideReason: '   ' })).toEqual(
      {
        ok: true,
        value: { startsAt: '2026-01-02T10:00:00.000Z', overrideReason: null },
      },
    );
    expect(
      validateReschedule({
        startsAt: '2026-01-02T10:00:00Z',
        overrideReason: '  outside clinic hours  ',
      }),
    ).toEqual({
      ok: true,
      value: { startsAt: '2026-01-02T10:00:00.000Z', overrideReason: 'outside clinic hours' },
    });
  });

  it('validates intake and vitals', () => {
    expect(validateIntake({ facilityCode: '', patientId: 'p', reason: 'r' })).toBe(
      'facility-required',
    );
    expect(validateIntake({ facilityCode: 'F', patientId: '', reason: 'r' })).toBe(
      'patient-required',
    );
    expect(validateIntake({ facilityCode: 'F', patientId: 'p', reason: '' })).toBe(
      'reason-required',
    );
    expect(validateIntake({ facilityCode: 'F', patientId: 'p', reason: 'r' })).toBeNull();

    expect(
      validateVitals({
        patientId: '',
        kind: 'pulse',
        value: '72',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({ ok: false, error: 'missing' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: '',
        value: '72',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({ ok: false, error: 'missing' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: '',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({ ok: false, error: 'missing' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: '72',
        unit: '',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({ ok: false, error: 'missing' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: '72',
        unit: '/min',
        measuredAt: '',
      }),
    ).toEqual({ ok: false, error: 'missing' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: 'x',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({ ok: false, error: 'invalid-number' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: '72',
        unit: '/min',
        measuredAt: 'nope',
      }),
    ).toEqual({ ok: false, error: 'invalid-time' });
    expect(
      validateVitals({
        patientId: 'p',
        kind: 'pulse',
        value: '72',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00Z',
      }),
    ).toEqual({
      ok: true,
      value: {
        kind: 'pulse',
        value: 72,
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00.000Z',
        patientId: 'p',
      },
    });
  });

  it('checks handoff eligibility and labels rows', () => {
    expect(canHandoff({ assigneeSubject: null })).toBe(false);
    expect(canHandoff({ assigneeSubject: '' })).toBe(false);
    expect(canHandoff({ assigneeSubject: 'nurse-1' })).toBe(true);
    expect(worklistRowLabel({ id: 'w1', appointmentId: 'apt-1', patientId: 'p1' })).toBe('apt-1');
    expect(worklistRowLabel({ id: 'w1', appointmentId: null, patientId: 'p1' })).toBe('p1');
  });
});
