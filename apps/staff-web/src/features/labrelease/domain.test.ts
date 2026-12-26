import { describe, expect, it } from 'vitest';

import {
  audienceReleaseVisibility,
  canCorrectRelease,
  canWithdrawRelease,
  differenceGlyph,
  diffRevisions,
  hasDifferences,
  hasReason,
  isPatientVisible,
  isValidReplacementRevisionId,
  isWithdrawn,
  normalizeReleaseState,
  releaseVisibility,
  type ObservationDifference,
} from './domain';
import { correctedRevision, identicalRevision, originalRevision } from './fixtures';

/** Find one diff row by its stable test key. */
function diffFor(rows: readonly ObservationDifference[], testId: string): ObservationDifference {
  const row = rows.find((item) => item.testId === testId);
  if (!row) {
    throw new Error(`No difference for ${testId}`);
  }
  return row;
}

describe('LAB-02 correction reason rule', () => {
  it('refuses a blank or whitespace-only reason', () => {
    expect(hasReason('')).toBe(false);
    expect(hasReason('   ')).toBe(false);
  });

  it('accepts a named reason', () => {
    expect(hasReason('Transcription error')).toBe(true);
  });
});

describe('LAB-02 revision comparison', () => {
  it('marks a changed value with both readings and its unit', () => {
    const row = diffFor(diffRevisions(originalRevision, correctedRevision), 'hemoglobin');
    expect(row.kind).toBe('changed');
    expect(row.oldValue).toBe(13.2);
    expect(row.newValue).toBe(7.4);
    expect(row.unit).toBe('g/dL');
  });

  it('marks an unchanged value as unchanged', () => {
    const row = diffFor(diffRevisions(originalRevision, correctedRevision), 'potassium');
    expect(row.kind).toBe('unchanged');
    expect(row.oldValue).toBe(4.2);
    expect(row.newValue).toBe(4.2);
  });

  it('marks a test present only in the original revision as removed', () => {
    const row = diffFor(diffRevisions(originalRevision, correctedRevision), 'sodium');
    expect(row.kind).toBe('removed');
    expect(row.oldValue).toBe(139);
    expect(row.newValue).toBeNull();
  });

  it('marks a test present only in the corrected revision as added', () => {
    const row = diffFor(diffRevisions(originalRevision, correctedRevision), 'vitamin-d');
    expect(row.kind).toBe('added');
    expect(row.oldValue).toBeNull();
    expect(row.newValue).toBe(22);
  });

  it('treats a unit-only change as a change', () => {
    const alternate = {
      ...originalRevision,
      observations: [{ ...required(originalRevision.observations[0]), unit: 'g/L' }],
    };
    const row = diffFor(diffRevisions(originalRevision, alternate), 'hemoglobin');
    expect(row.kind).toBe('changed');
    expect(row.oldValue).toBe(13.2);
    expect(row.newValue).toBe(13.2);
  });

  it('gives every difference kind a distinct shape-distinct glyph', () => {
    expect(new Set(Object.values(differenceGlyph)).size).toBe(4);
  });
});

describe('LAB-02 difference detection', () => {
  it('is false for identical revisions and an empty comparison', () => {
    expect(hasDifferences(diffRevisions(originalRevision, identicalRevision))).toBe(false);
    expect(hasDifferences([])).toBe(false);
  });

  it('is true when at least one observation differs', () => {
    expect(hasDifferences(diffRevisions(originalRevision, correctedRevision))).toBe(true);
  });
});

describe('LAB-02 withdrawal state', () => {
  it('recognises only the withdrawn state', () => {
    expect(isWithdrawn('withdrawn')).toBe(true);
    expect(isWithdrawn('final')).toBe(false);
    expect(isWithdrawn('corrected')).toBe(false);
    expect(isWithdrawn('preliminary')).toBe(false);
  });
});

describe('LAB-02 release status by audience', () => {
  it('withholds a withdrawn report from both audiences', () => {
    expect(releaseVisibility('withdrawn', 'clinician')).toBe('withheld');
    expect(releaseVisibility('withdrawn', 'patient')).toBe('withheld');
  });

  it('withholds a preliminary report from the patient but shows it to the clinician', () => {
    expect(releaseVisibility('preliminary', 'patient')).toBe('withheld');
    expect(releaseVisibility('preliminary', 'clinician')).toBe('released');
  });

  it('releases final and corrected reports to both audiences', () => {
    expect(releaseVisibility('final', 'clinician')).toBe('released');
    expect(releaseVisibility('final', 'patient')).toBe('released');
    expect(releaseVisibility('corrected', 'clinician')).toBe('released');
    expect(releaseVisibility('corrected', 'patient')).toBe('released');
  });
});

describe('backend release lifecycle rules', () => {
  it('normalizes known backend ReleaseState values and fails closed on unknown values', () => {
    expect(normalizeReleaseState('HELD')).toBe('HELD');
    expect(normalizeReleaseState('AUTHORIZED')).toBe('AUTHORIZED');
    expect(normalizeReleaseState('WITHDRAWN')).toBe('WITHDRAWN');
    expect(normalizeReleaseState('CORRECTED')).toBe('CORRECTED');
    expect(normalizeReleaseState('RELEASED')).toBe('UNKNOWN');
    expect(normalizeReleaseState('')).toBe('UNKNOWN');
  });

  it('allows correction only for AUTHORIZED releases', () => {
    expect(canCorrectRelease('AUTHORIZED')).toBe(true);
    expect(canCorrectRelease('HELD')).toBe(false);
    expect(canCorrectRelease('WITHDRAWN')).toBe(false);
    expect(canCorrectRelease('CORRECTED')).toBe(false);
    expect(canCorrectRelease('UNKNOWN')).toBe(false);
  });

  it('allows withdrawal only for HELD and AUTHORIZED releases', () => {
    expect(canWithdrawRelease('HELD')).toBe(true);
    expect(canWithdrawRelease('AUTHORIZED')).toBe(true);
    expect(canWithdrawRelease('WITHDRAWN')).toBe(false);
    expect(canWithdrawRelease('CORRECTED')).toBe(false);
    expect(canWithdrawRelease('UNKNOWN')).toBe(false);
  });

  it('gates patient visibility on AUTHORIZED state and authoritative patientVisibleNow', () => {
    expect(isPatientVisible({ releaseState: 'AUTHORIZED', patientVisibleNow: true })).toBe(true);
    expect(isPatientVisible({ releaseState: 'AUTHORIZED', patientVisibleNow: false })).toBe(false);
    expect(isPatientVisible({ releaseState: 'HELD', patientVisibleNow: true })).toBe(false);
    expect(isPatientVisible({ releaseState: 'WITHDRAWN', patientVisibleNow: true })).toBe(false);
    expect(isPatientVisible({ releaseState: 'CORRECTED', patientVisibleNow: true })).toBe(false);
    expect(isPatientVisible({ releaseState: 'UNKNOWN', patientVisibleNow: true })).toBe(false);
  });

  it('resolves clinician and patient visibility for every backend release state', () => {
    expect(audienceReleaseVisibility({ releaseState: 'AUTHORIZED', patientVisibleNow: true }, 'clinician')).toBe('released');
    expect(audienceReleaseVisibility({ releaseState: 'AUTHORIZED', patientVisibleNow: true }, 'patient')).toBe('released');
    expect(audienceReleaseVisibility({ releaseState: 'AUTHORIZED', patientVisibleNow: false }, 'clinician')).toBe('released');
    expect(audienceReleaseVisibility({ releaseState: 'AUTHORIZED', patientVisibleNow: false }, 'patient')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'HELD', patientVisibleNow: false }, 'clinician')).toBe('released');
    expect(audienceReleaseVisibility({ releaseState: 'HELD', patientVisibleNow: false }, 'patient')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'WITHDRAWN', patientVisibleNow: false }, 'clinician')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'WITHDRAWN', patientVisibleNow: false }, 'patient')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'CORRECTED', patientVisibleNow: true }, 'clinician')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'CORRECTED', patientVisibleNow: true }, 'patient')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'UNKNOWN', patientVisibleNow: true }, 'clinician')).toBe('withheld');
    expect(audienceReleaseVisibility({ releaseState: 'UNKNOWN', patientVisibleNow: true }, 'patient')).toBe('withheld');
  });

  it('validates replacement revision ids against pattern and current revision id', () => {
    expect(isValidReplacementRevisionId('', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('   ', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('ab', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('a'.repeat(129), 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('rev 2', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('rev/2', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('rev-1', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId(' rev-1 ', 'rev-1')).toBe(false);
    expect(isValidReplacementRevisionId('rev-2._:A', 'rev-1')).toBe(true);
    expect(isValidReplacementRevisionId('a'.repeat(128), 'rev-1')).toBe(true);
  });
});

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}
