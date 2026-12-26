import { describe, expect, it } from 'vitest';
import {
  actionLabel,
  formatReleaseTime,
  kindKey,
  patientReleaseKeys,
  patientReleaseMessages,
  releaseMessage,
  stateKey,
  stateLabel,
} from './releaseMessages';

/** Arabic letters only; Arabic-Indic digits and punctuation do not satisfy UX-01. */
const ARABIC_LETTER =
  /[\u0621-\u063A\u0641-\u064A\u066E-\u066F\u0671-\u06D3\u06D5\u06FA-\u06FC\u06FF]/;

/** Named placeholders use the same syntax as `tests/messageParity.test.ts`. */
const PLACEHOLDER = /\{\w+\}/g;

function placeholderNames(value: string): string[] {
  return [...value.matchAll(PLACEHOLDER)].map((match) => match[0].slice(1, -1)).sort();
}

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

  it('has at least one Arabic letter in every Arabic value', () => {
    for (const key of patientReleaseKeys) {
      expect(patientReleaseMessages.ar[key], `ar.${key}`).toMatch(ARABIC_LETTER);
    }
  });

  it('keeps matching placeholder sets between en and ar for every key', () => {
    for (const key of patientReleaseKeys) {
      expect(placeholderNames(patientReleaseMessages.ar[key]), key).toEqual(
        placeholderNames(patientReleaseMessages.en[key]),
      );
    }
  });

  it('removes previously unused dead keys', () => {
    const keys: readonly string[] = patientReleaseKeys;
    for (const dead of ['conflictTitle', 'conflictDetail', 'historyAction', 'historyFrom', 'historyTo']) {
      expect(keys).not.toContain(dead);
    }
  });

  it('contains the separate-decision safety statement', () => {
    expect(patientReleaseMessages.en.separateDecision).toContain('separate decision');
    expect(patientReleaseMessages.ar.separateDecision).toMatch(ARABIC_LETTER);
  });

  it('formats messages and resolves kind/state/action labels', () => {
    expect(releaseMessage('en', 'title')).toBe('Patient release decision');
    expect(
      releaseMessage('en', 'compareSummary', { server: 'S', local: 'L' }),
    ).toBe('Server: S\nLocal: L');
    expect(
      releaseMessage('ar', 'compareSummary', { server: 'خ', local: 'م' }),
    ).toBe('الخادم: خ\nالمحلي: م');
    expect(
      releaseMessage('en', 'compareServerSummary', {
        state: 'Authorized',
        kind: 'Immediate',
        version: '2',
        effectiveFrom: '2026-01-01T00:00:00Z',
      }),
    ).toContain('Authorized');
    expect(kindKey('TIMED')).toBe('kindTimed');
    expect(stateKey('HELD')).toBe('stateHeld');
    expect(formatReleaseTime('2026-01-01T00:00:00Z', 'en')).toContain('2026');
    expect(actionLabel('en', 'RELEASE_AUTHORIZE')).toBe('Release authorized');
    expect(actionLabel('ar', 'RELEASE_LIFT_HOLD')).toMatch(ARABIC_LETTER);
    expect(actionLabel('en', 'RELEASE_WITHDRAW')).toBe('Release withdrawn');
    expect(actionLabel('en', 'RELEASE_CORRECT')).toBe('Release corrected');
    expect(actionLabel('en', 'UNKNOWN_ACTION')).toBe('UNKNOWN_ACTION');
    expect(actionLabel('en', 'toString')).toBe('toString');
    expect(stateLabel('en', 'AUTHORIZED')).toBe('Authorized');
    expect(stateLabel('ar', 'held')).toMatch(ARABIC_LETTER);
    expect(stateLabel('en', 'PENDING')).toBe('PENDING');
  });
});
