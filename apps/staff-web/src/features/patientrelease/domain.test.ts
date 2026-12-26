import { describe, expect, it } from 'vitest';
import {
  canCorrect,
  canLiftHold,
  canWithdraw,
  hasReason,
  isTerminal,
  parsePatientRelease,
  parseReleaseEvent,
  parseReleaseHistory,
  parseReleaseKind,
  parseReleaseState,
  validateAuthorizeDraft,
  validateCorrectDraft,
  visibleNow,
  type PatientRelease,
} from './domain';

function makeRelease(overrides: Partial<PatientRelease> = {}): PatientRelease {
  return {
    id: 'rel-1',
    organizationId: 'org-1',
    patientId: 'pat-1',
    revisionId: 'rev-1',
    revisionVersion: 2,
    issuingOrganizationId: 'org-issuer',
    policyVersion: 3,
    kind: 'IMMEDIATE',
    state: 'AUTHORIZED',
    effectiveFrom: '2026-01-01T00:00:00Z',
    holdReason: null,
    holdExpiresAt: null,
    reviewedBy: null,
    reviewedAt: null,
    supersedesId: null,
    version: 1,
    createdBy: 'user-1',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('hasReason', () => {
  it('rejects blank and whitespace-only values', () => {
    expect(hasReason('')).toBe(false);
    expect(hasReason('   ')).toBe(false);
    expect(hasReason('\n\t')).toBe(false);
  });

  it('accepts a non-blank explanation', () => {
    expect(hasReason('clinical hold')).toBe(true);
    expect(hasReason('  reason  ')).toBe(true);
  });
});

describe('parseReleaseKind', () => {
  it('accepts known kinds case-insensitively', () => {
    expect(parseReleaseKind('IMMEDIATE')).toBe('IMMEDIATE');
    expect(parseReleaseKind('timed')).toBe('TIMED');
    expect(parseReleaseKind('Hold')).toBe('HOLD');
  });

  it('rejects unknown or non-string values', () => {
    expect(parseReleaseKind('DELAYED')).toBeNull();
    expect(parseReleaseKind('')).toBeNull();
    expect(parseReleaseKind(null)).toBeNull();
    expect(parseReleaseKind(1)).toBeNull();
  });
});

describe('parseReleaseState', () => {
  it('accepts known states case-insensitively', () => {
    expect(parseReleaseState('HELD')).toBe('HELD');
    expect(parseReleaseState('authorized')).toBe('AUTHORIZED');
    expect(parseReleaseState('Withdrawn')).toBe('WITHDRAWN');
    expect(parseReleaseState('corrected')).toBe('CORRECTED');
  });

  it('rejects unknown or non-string values', () => {
    expect(parseReleaseState('PENDING')).toBeNull();
    expect(parseReleaseState(undefined)).toBeNull();
    expect(parseReleaseState(42)).toBeNull();
  });
});

describe('parsePatientRelease', () => {
  it('parses a valid release projection', () => {
    const parsed = parsePatientRelease(makeRelease());
    expect(parsed).not.toBeNull();
    expect(parsed?.id).toBe('rel-1');
    expect(parsed?.kind).toBe('IMMEDIATE');
    expect(parsed?.state).toBe('AUTHORIZED');
    expect(parsed?.version).toBe(1);
  });

  it('accepts nullable fields when null', () => {
    const parsed = parsePatientRelease(
      makeRelease({
        holdReason: null,
        holdExpiresAt: null,
        reviewedBy: null,
        reviewedAt: null,
        supersedesId: null,
      }),
    );
    expect(parsed?.holdReason).toBeNull();
    expect(parsed?.supersedesId).toBeNull();
  });

  it('accepts populated nullable fields', () => {
    const parsed = parsePatientRelease(
      makeRelease({
        kind: 'HOLD',
        state: 'HELD',
        holdReason: 'Awaiting review',
        holdExpiresAt: '2026-02-01T00:00:00Z',
        reviewedBy: 'user-2',
        reviewedAt: '2026-02-02T00:00:00Z',
        supersedesId: 'rel-0',
      }),
    );
    expect(parsed?.holdReason).toBe('Awaiting review');
    expect(parsed?.reviewedBy).toBe('user-2');
    expect(parsed?.supersedesId).toBe('rel-0');
  });

  it('rejects non-object or null payloads', () => {
    expect(parsePatientRelease(null)).toBeNull();
    expect(parsePatientRelease('nope')).toBeNull();
    expect(parsePatientRelease(1)).toBeNull();
  });

  it('rejects when a required field is missing', () => {
    const base = makeRelease() as unknown as Record<string, unknown>;
    const missingId = { ...base };
    delete missingId.id;
    expect(parsePatientRelease(missingId)).toBeNull();
  });

  it('rejects when a required string is empty', () => {
    expect(parsePatientRelease(makeRelease({ id: '' }))).toBeNull();
  });

  it('rejects when kind or state is unknown', () => {
    expect(parsePatientRelease({ ...makeRelease(), kind: 'LATER' })).toBeNull();
    expect(parsePatientRelease({ ...makeRelease(), state: 'PENDING' })).toBeNull();
  });

  it('rejects when a number field is not an integer', () => {
    expect(parsePatientRelease({ ...makeRelease(), version: 1.5 })).toBeNull();
    expect(parsePatientRelease({ ...makeRelease(), revisionVersion: '2' })).toBeNull();
  });

  it('rejects when a nullable field has the wrong type', () => {
    expect(parsePatientRelease({ ...makeRelease(), holdReason: 5 })).toBeNull();
    expect(parsePatientRelease({ ...makeRelease(), reviewedAt: true })).toBeNull();
  });

  it('rejects when any required release field is missing or invalid', () => {
    const base = makeRelease() as unknown as Record<string, unknown>;
    const requiredStrings = ['id', 'organizationId', 'patientId', 'revisionId', 'issuingOrganizationId', 'effectiveFrom', 'createdBy', 'createdAt'] as const;
    for (const field of requiredStrings) {
      const missing = Object.fromEntries(Object.entries(base).filter(([k]) => k !== field));
      expect(parsePatientRelease(missing)).toBeNull();
      expect(parsePatientRelease({ ...base, [field]: '' })).toBeNull();
      expect(parsePatientRelease({ ...base, [field]: 1 })).toBeNull();
    }
    const requiredInts = ['revisionVersion', 'policyVersion', 'version'] as const;
    for (const field of requiredInts) {
      const missing = Object.fromEntries(Object.entries(base).filter(([k]) => k !== field));
      expect(parsePatientRelease(missing)).toBeNull();
      expect(parsePatientRelease({ ...base, [field]: '1' })).toBeNull();
      expect(parsePatientRelease({ ...base, [field]: 1.5 })).toBeNull();
    }
  });
});

describe('parseReleaseEvent', () => {
  it('parses a valid event', () => {
    const parsed = parseReleaseEvent({
      id: 'ev-1',
      releaseId: 'rel-1',
      action: 'AUTHORIZED',
      fromState: null,
      toState: 'AUTHORIZED',
      reason: null,
      actorId: 'user-1',
      occurredAt: '2026-01-01T00:00:00Z',
    });
    expect(parsed?.action).toBe('AUTHORIZED');
    expect(parsed?.fromState).toBeNull();
  });

  it('parses an event with populated optional fields', () => {
    const parsed = parseReleaseEvent({
      id: 'ev-2',
      releaseId: 'rel-1',
      action: 'WITHDRAWN',
      fromState: 'AUTHORIZED',
      toState: 'WITHDRAWN',
      reason: 'Entered in error',
      actorId: 'user-2',
      occurredAt: '2026-01-02T00:00:00Z',
    });
    expect(parsed?.fromState).toBe('AUTHORIZED');
    expect(parsed?.reason).toBe('Entered in error');
  });

  it('rejects when any required event field is missing or invalid', () => {
    const base: Record<string, unknown> = {
      id: 'ev-1',
      releaseId: 'rel-1',
      action: 'AUTHORIZED',
      fromState: null,
      toState: 'AUTHORIZED',
      reason: null,
      actorId: 'user-1',
      occurredAt: '2026-01-01T00:00:00Z',
    };
    const required = ['id', 'releaseId', 'action', 'toState', 'actorId', 'occurredAt'] as const;
    for (const field of required) {
      const missing = Object.fromEntries(Object.entries(base).filter(([k]) => k !== field));
      expect(parseReleaseEvent(missing)).toBeNull();
      expect(parseReleaseEvent({ ...base, [field]: '' })).toBeNull();
      expect(parseReleaseEvent({ ...base, [field]: 1 })).toBeNull();
    }
    expect(parseReleaseEvent({ ...base, reason: 123 })).toBeNull();
    expect(parseReleaseEvent({ ...base, reason: true })).toBeNull();
  });

  it('rejects invalid payloads', () => {
    expect(parseReleaseEvent(null)).toBeNull();
    expect(parseReleaseEvent('x')).toBeNull();
    expect(parseReleaseEvent({ id: 'ev-1' })).toBeNull();
    expect(parseReleaseEvent({
      id: 'ev-1',
      releaseId: 'rel-1',
      action: 'AUTHORIZED',
      fromState: 1,
      toState: 'AUTHORIZED',
      reason: null,
      actorId: 'user-1',
      occurredAt: '2026-01-01T00:00:00Z',
    })).toBeNull();
  });
});

describe('parseReleaseHistory', () => {
  it('returns valid events and drops invalid entries', () => {
    const events = parseReleaseHistory([
      {
        id: 'ev-1',
        releaseId: 'rel-1',
        action: 'AUTHORIZED',
        fromState: null,
        toState: 'AUTHORIZED',
        reason: null,
        actorId: 'user-1',
        occurredAt: '2026-01-01T00:00:00Z',
      },
      { bad: true },
      'nope',
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]?.id).toBe('ev-1');
  });

  it('returns empty array for non-array payloads', () => {
    expect(parseReleaseHistory(null)).toEqual([]);
    expect(parseReleaseHistory({})).toEqual([]);
    expect(parseReleaseHistory('x')).toEqual([]);
  });
});

describe('state helpers', () => {
  it('identifies terminal states', () => {
    expect(isTerminal('WITHDRAWN')).toBe(true);
    expect(isTerminal('CORRECTED')).toBe(true);
    expect(isTerminal('HELD')).toBe(false);
    expect(isTerminal('AUTHORIZED')).toBe(false);
  });

  it('allows lift only from HELD', () => {
    expect(canLiftHold('HELD')).toBe(true);
    expect(canLiftHold('AUTHORIZED')).toBe(false);
    expect(canLiftHold('WITHDRAWN')).toBe(false);
    expect(canLiftHold('CORRECTED')).toBe(false);
  });

  it('allows withdraw from HELD or AUTHORIZED', () => {
    expect(canWithdraw('HELD')).toBe(true);
    expect(canWithdraw('AUTHORIZED')).toBe(true);
    expect(canWithdraw('WITHDRAWN')).toBe(false);
    expect(canWithdraw('CORRECTED')).toBe(false);
  });

  it('allows correction only from AUTHORIZED', () => {
    expect(canCorrect('AUTHORIZED')).toBe(true);
    expect(canCorrect('HELD')).toBe(false);
    expect(canCorrect('WITHDRAWN')).toBe(false);
    expect(canCorrect('CORRECTED')).toBe(false);
  });
});

describe('visibleNow', () => {
  it('is true for an authorized release whose effective time has arrived', () => {
    const release = makeRelease({ state: 'AUTHORIZED', effectiveFrom: '2026-01-01T00:00:00Z' });
    expect(visibleNow(release, Date.parse('2026-01-01T00:00:00Z'))).toBe(true);
    expect(visibleNow(release, Date.parse('2026-02-01T00:00:00Z'))).toBe(true);
  });

  it('is false for an authorized release before its effective time', () => {
    const release = makeRelease({ state: 'AUTHORIZED', effectiveFrom: '2026-06-01T00:00:00Z' });
    expect(visibleNow(release, Date.parse('2026-01-01T00:00:00Z'))).toBe(false);
  });

  it('is false for non-authorized states even if time has arrived', () => {
    expect(visibleNow(makeRelease({ state: 'HELD' }), Date.parse('2026-02-01T00:00:00Z'))).toBe(false);
    expect(visibleNow(makeRelease({ state: 'WITHDRAWN' }), Date.parse('2026-02-01T00:00:00Z'))).toBe(false);
    expect(visibleNow(makeRelease({ state: 'CORRECTED' }), Date.parse('2026-02-01T00:00:00Z'))).toBe(false);
  });

  it('is false when effectiveFrom is not a parseable instant', () => {
    const release = makeRelease({ state: 'AUTHORIZED', effectiveFrom: 'not-a-date' });
    expect(visibleNow(release, Date.parse('2026-02-01T00:00:00Z'))).toBe(false);
  });
});

describe('validateAuthorizeDraft', () => {
  const now = Date.parse('2026-02-01T00:00:00Z');

  it('accepts a valid immediate release', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'IMMEDIATE', effectiveFrom: '', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({ ok: true });
  });

  it('requires effectiveFrom for timed releases', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'TIMED', effectiveFrom: '', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({
      ok: false,
      error: 'missingEffectiveFrom',
    });
    expect(
      validateAuthorizeDraft(
        { kind: 'TIMED', effectiveFrom: '   ', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({
      ok: false,
      error: 'missingEffectiveFrom',
    });
  });

  it('rejects non-UTC or malformed effectiveFrom for timed releases', () => {
    const bad = [
      '2026-06-01',
      '2026-06-01T00:00:00+02:00',
      '2026-02-30T00:00:00Z',
      '2026-00-01T00:00:00Z',
      '2026-13-01T00:00:00Z',
      '2026-06-01T24:00:00Z',
      '2026-06-01T00:60:00Z',
      '2026-06-01T00:00:60Z',
      '2026-06-00T00:00:00Z',
      '2026-06-32T00:00:00Z',
      '2026-04-31T00:00:00Z',
      'not-a-date',
    ];
    for (const effectiveFrom of bad) {
      expect(
        validateAuthorizeDraft(
          { kind: 'TIMED', effectiveFrom, holdReason: '', holdExpiresAt: '' },
          now,
        ),
      ).toEqual({ ok: false, error: 'invalidEffectiveFrom' });
    }
  });

  it('accepts a timed release with a trimmed UTC instant including fractional seconds', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'TIMED', effectiveFrom: '  2026-06-01T00:00:00.123Z  ', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({ ok: true });
    expect(
      validateAuthorizeDraft(
        { kind: 'TIMED', effectiveFrom: '2024-02-29T12:30:45Z', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({ ok: true });
    expect(
      validateAuthorizeDraft(
        { kind: 'TIMED', effectiveFrom: '2026-02-29T12:30:45Z', holdReason: '', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({ ok: false, error: 'invalidEffectiveFrom' });
  });

  it('requires a reason and review date for holds', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: '', holdExpiresAt: '2026-06-01T00:00:00Z' },
        now,
      ),
    ).toEqual({
      ok: false,
      error: 'missingHoldReason',
    });
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: 'Need review', holdExpiresAt: '' },
        now,
      ),
    ).toEqual({
      ok: false,
      error: 'missingHoldExpiresAt',
    });
  });

  it('rejects malformed or non-future holdExpiresAt values', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: 'Need review', holdExpiresAt: '2026-06-01' },
        now,
      ),
    ).toEqual({ ok: false, error: 'invalidHoldExpiresAt' });
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: 'Need review', holdExpiresAt: '2026-02-01T00:00:00Z' },
        now,
      ),
    ).toEqual({ ok: false, error: 'holdExpiresInPast' });
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: 'Need review', holdExpiresAt: '2026-01-31T23:59:59Z' },
        now,
      ),
    ).toEqual({ ok: false, error: 'holdExpiresInPast' });
  });

  it('accepts a hold with reason and future UTC review instant', () => {
    expect(
      validateAuthorizeDraft(
        { kind: 'HOLD', effectiveFrom: '', holdReason: '  Need clinician review  ', holdExpiresAt: '  2026-06-01T00:00:00Z  ' },
        now,
      ),
    ).toEqual({ ok: true });
  });
});

describe('validateCorrectDraft', () => {
  it('requires a corrected revision id', () => {
    expect(validateCorrectDraft('', 2, 'fix')).toEqual({
      ok: false,
      error: 'missingCorrectedRevisionId',
    });
    expect(validateCorrectDraft('   ', 2, 'fix')).toEqual({
      ok: false,
      error: 'missingCorrectedRevisionId',
    });
  });

  it('validates corrected revision id characters and length against backend contract', () => {
    expect(validateCorrectDraft('ab', 2, 'fix')).toEqual({
      ok: false,
      error: 'invalidCorrectedRevisionId',
    });
    expect(validateCorrectDraft('a'.repeat(129), 2, 'fix')).toEqual({
      ok: false,
      error: 'invalidCorrectedRevisionId',
    });
    expect(validateCorrectDraft('rev 2!', 2, 'fix')).toEqual({
      ok: false,
      error: 'invalidCorrectedRevisionId',
    });
    expect(validateCorrectDraft('  rev-2._:9  ', 2, 'fix')).toEqual({ ok: true });
  });

  it('rejects a corrected revision id equal to the current revision id', () => {
    expect(validateCorrectDraft('rev-1', 2, 'fix', 'rev-1')).toEqual({
      ok: false,
      error: 'sameCorrectedRevisionId',
    });
    expect(validateCorrectDraft('  rev-1  ', 2, 'fix', 'rev-1')).toEqual({
      ok: false,
      error: 'sameCorrectedRevisionId',
    });
    expect(validateCorrectDraft('rev-2', 2, 'fix', 'rev-1')).toEqual({ ok: true });
  });

  it('requires a positive integer revision version', () => {
    expect(validateCorrectDraft('rev-2', 0, 'fix')).toEqual({
      ok: false,
      error: 'missingCorrectedRevisionVersion',
    });
    expect(validateCorrectDraft('rev-2', -1, 'fix')).toEqual({
      ok: false,
      error: 'missingCorrectedRevisionVersion',
    });
    expect(validateCorrectDraft('rev-2', 1.2, 'fix')).toEqual({
      ok: false,
      error: 'missingCorrectedRevisionVersion',
    });
  });

  it('requires a correction reason', () => {
    expect(validateCorrectDraft('rev-2', 2, '')).toEqual({
      ok: false,
      error: 'missingCorrectionReason',
    });
    expect(validateCorrectDraft('rev-2', 2, '   ')).toEqual({
      ok: false,
      error: 'missingCorrectionReason',
    });
  });

  it('accepts a valid correction draft', () => {
    expect(validateCorrectDraft('rev-2', 2, 'Wrong result attached')).toEqual({ ok: true });
  });
});
