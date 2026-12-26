import { describe, expect, it } from 'vitest';
import { patientReleaseKeys, patientReleaseMessages } from './releaseMessages';

describe('releaseMessages', () => {
  it('has identical key sets for en and ar', () => {
    expect(Object.keys(patientReleaseMessages.en).sort()).toEqual([...patientReleaseKeys].sort());
    expect(Object.keys(patientReleaseMessages.ar).sort()).toEqual([...patientReleaseKeys].sort());
  });

  it('has non-empty values for every key', () => {
    for (const key of patientReleaseKeys) {
      expect(patientReleaseMessages.en[key].trim().length).toBeGreaterThan(0);
      expect(patientReleaseMessages.ar[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('contains the separate-decision safety statement', () => {
    expect(patientReleaseMessages.en.separateDecision).toContain('separate decision');
    expect(patientReleaseMessages.ar.separateDecision.length).toBeGreaterThan(0);
  });

  it('formats messages and resolves kind/state keys', async () => {
    const { releaseMessage, kindKey, stateKey, formatReleaseTime } = await import('./releaseMessages');
    expect(releaseMessage('en', 'title')).toBe('Patient release decision');
    expect(kindKey('TIMED')).toBe('kindTimed');
    expect(stateKey('HELD')).toBe('stateHeld');
    expect(formatReleaseTime('2026-01-01T00:00:00Z', 'en')).toContain('2026');
  });
});
