import { describe, expect, it } from 'vitest';
import { blasts, emptyReport, entererSubject, hemoglobin, nonCriticalReport, potassium, sodium, syntheticReport, verifierSubject, vitaminD } from './fixtures';

import {
  canCorrectState,
  canEnterInErrorState,
  canVerify,
  canVerifyState,
  displayObservation,
  draftValueForRow,
  glyphForFlag,
  hasCriticalResult,
  parseQualifiedDraft,
  toResultReport,
  toResultRow,
} from './domain';
import type { ObservationView, ReportView } from './api';

function makeObservation(overrides: Partial<ObservationView> = {}): ObservationView {
  return {
    code: 'GLU',
    kind: 'numeric',
    presence: 'present',
    value: '5.5',
    qualifier: null,
    unit: 'mmol/L',
    textValue: null,
    codedValue: null,
    method: null,
    instrument: null,
    abnormalFlag: 'none',
    ...overrides,
  };
}

function makeReport(overrides: Partial<ReportView> = {}): ReportView {
  return {
    reportId: 'r-1',
    version: 1,
    supersedesVersion: null,
    state: 'preliminary',
    patientId: 'p-1',
    specimenId: 's-1',
    orderId: 'o-1',
    actor: 'lab-tech-1',
    verifier: null,
    effectiveAt: '2026-11-21T10:00:00Z',
    reason: null,
    observations: [makeObservation()],
    ...overrides,
  };
}

describe('lab result domain mapping', () => {
  it('maps an observation to a row preserving qualifier and values', () => {
    const row = toResultRow(makeObservation({ qualifier: '<', value: '5', abnormalFlag: 'critical' }));
    expect(row.id).toBe('GLU');
    expect(row.qualifier).toBe('<');
    expect(row.value).toBe('5');
    expect(row.flag).toBe('critical');
    expect(row.previous).toBeNull();
  });
  it('maps null-ish observation fields to safe defaults', () => {
    const row = toResultRow(makeObservation({ unit: null, abnormalFlag: null, method: 'm', instrument: 'i' }));
    expect(row.unit).toBe('');
    expect(row.flag).toBe('none');
    expect(row.method).toBe('m');
    expect(row.instrument).toBe('i');
  });
  it('maps a report to screen model and uses accession label when provided', () => {
    const report = toResultReport(makeReport(), 'ACC-1');
    expect(report.accession).toBe('ACC-1');
    expect(report.enteredBy).toBe('lab-tech-1');
    expect(report.version).toBe(1);
    expect(report.rows).toHaveLength(1);
  });
  it('falls back to specimenId when accession label is missing', () => {
    const report = toResultReport(makeReport({ specimenId: 'spec-9' }));
    expect(report.accession).toBe('spec-9');
  });
});

describe('draftValueForRow', () => {
  it('keeps a qualified numeric value as a single draft string', () => {
    const row = toResultRow(makeObservation({ kind: 'qualified_numeric', qualifier: '<', value: '5' }));
    expect(draftValueForRow(row)).toBe('<5');
  });
  it('returns plain numeric value', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ value: '12.3' })))).toBe('12.3');
  });
  it('returns text value for text observations', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ kind: 'text', textValue: 'positive', value: null })))).toBe('positive');
  });
  it('returns coded value for coded observations', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ kind: 'coded', codedValue: 'A', value: null })))).toBe('A');
  });
  it('returns qualifier alone when value is missing', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ kind: 'qualified_numeric', qualifier: '<', value: null })))).toBe('<');
  });
  it('returns empty string when no value present', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ value: null, qualifier: null, textValue: null, codedValue: null })))).toBe('');
  });
  it('does not prefix "=" qualifier', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ qualifier: '=', value: '3' })))).toBe('3');
  });
  it('returns empty text/coded when missing', () => {
    expect(draftValueForRow(toResultRow(makeObservation({ kind: 'text', textValue: null })))).toBe('');
    expect(draftValueForRow(toResultRow(makeObservation({ kind: 'coded', codedValue: null })))).toBe('');
  });
});

describe('parseQualifiedDraft', () => {
  it('parses a less-than qualifier', () => {
    expect(parseQualifiedDraft('<5')).toEqual({ qualifier: '<', value: '5' });
  });
  it('parses greater-than-or-equal with space', () => {
    expect(parseQualifiedDraft('>= 10')).toEqual({ qualifier: '>=', value: '10' });
  });
  it('parses <= qualifier', () => {
    expect(parseQualifiedDraft('<=2')).toEqual({ qualifier: '<=', value: '2' });
  });
  it('parses > qualifier', () => {
    expect(parseQualifiedDraft('>100')).toEqual({ qualifier: '>', value: '100' });
  });
  it('parses plain number', () => {
    expect(parseQualifiedDraft('42')).toEqual({ qualifier: null, value: '42' });
  });
  it('returns nulls for empty/whitespace', () => {
    expect(parseQualifiedDraft('')).toEqual({ qualifier: null, value: null });
    expect(parseQualifiedDraft('   ')).toEqual({ qualifier: null, value: null });
  });
  it('handles qualifier with no value', () => {
    expect(parseQualifiedDraft('<')).toEqual({ qualifier: '<', value: null });
  });
});

describe('displayObservation', () => {
  it('includes unit when present', () => {
    const row = toResultRow(makeObservation({ value: '5', unit: 'mg/L' }));
    expect(displayObservation(row, '5')).toContain('mg/L');
  });
  it('returns draft without unit when unit missing', () => {
    const row = toResultRow(makeObservation({ value: '5', unit: '' }));
    expect(displayObservation(row, '5')).toBe('5');
  });
  it('falls back to textValue for text kind with empty draft', () => {
    const row = toResultRow(makeObservation({ kind: 'text', textValue: 'pos', value: null }));
    expect(displayObservation(row, '')).toBe('pos');
  });
  it('falls back to codedValue for coded kind with empty draft', () => {
    const row = toResultRow(makeObservation({ kind: 'coded', codedValue: 'C1', value: null }));
    expect(displayObservation(row, '')).toBe('C1');
  });
  it('returns empty for numeric with no draft and no value', () => {
    const row = toResultRow(makeObservation({ value: null }));
    expect(displayObservation(row, '')).toBe('');
  });
  it('returns empty for text/coded with no draft and null text/coded', () => {
    expect(displayObservation(toResultRow(makeObservation({ kind: 'text', textValue: null, value: null })), '')).toBe('');
    expect(displayObservation(toResultRow(makeObservation({ kind: 'coded', codedValue: null, value: null })), '')).toBe('');
  });
  it('uses row draft when draft arg not provided', () => {
    const row = toResultRow(makeObservation({ value: '7' }));
    expect(displayObservation(row)).toContain('7');
  });
});

describe('verification and state rules', () => {
  it('canVerify requires a different non-empty verifier', () => {
    expect(canVerify('a', '')).toBe(false);
    expect(canVerify('a', '   ')).toBe(false);
    expect(canVerify('a', 'a')).toBe(false);
    expect(canVerify('a', 'b')).toBe(true);
  });
  it('state guards', () => {
    expect(canVerifyState('preliminary')).toBe(true);
    expect(canVerifyState('final')).toBe(false);
    expect(canCorrectState('final')).toBe(true);
    expect(canCorrectState('corrected')).toBe(true);
    expect(canCorrectState('preliminary')).toBe(true);
    expect(canEnterInErrorState('entered_in_error')).toBe(false);
    expect(canEnterInErrorState('final')).toBe(true);
  });
  it('detects critical result', () => {
    expect(hasCriticalResult([toResultRow(makeObservation({ abnormalFlag: 'critical' }))])).toBe(true);
    expect(hasCriticalResult([toResultRow(makeObservation({ abnormalFlag: 'none' }))])).toBe(false);
  });
  it('glyph fallback', () => {
    expect(glyphForFlag('critical')).toBe('‼');
    expect(glyphForFlag('unknown-flag')).toBe('•');
  });
});

describe('fixtures', () => {
  it('exports synthetic fixtures for screens', () => {
    expect(syntheticReport.rows.length).toBe(5);
    expect(nonCriticalReport.rows.length).toBe(3);
    expect(emptyReport.rows.length).toBe(0);
    expect(hemoglobin.value).toBe('7.4');
    expect(potassium.flag).toBe('critical');
    expect(sodium.flag).toBe('normal');
    expect(blasts.value).toBe('0.2');
    expect(vitaminD.previous).toBeNull();
    expect(entererSubject).toContain('technician');
    expect(verifierSubject).toContain('verifier');
  });
});
