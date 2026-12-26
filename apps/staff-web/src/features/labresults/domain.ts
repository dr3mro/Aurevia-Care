/**
 * Wire shapes and pure rules for laboratory result entry and verification
 * (LAB-02).
 *
 * Flags and verification eligibility come from the source system and site
 * policy. This module formats and evaluates display decisions only; it never
 * derives clinical meaning in the client. Qualifiers are preserved as entered
 * so a value such as "<5" is never coerced into a bare number.
 */
import type { ObservationView, ReportView } from './api';

/** Abnormal flag carried on an observation by the source system (LAB-02). */
export type ResultFlag = string;

/** One observation row shown in the result entry screen. */
export interface ResultRow {
  /** Stable key (observation code). */
  id: string;
  /** Test name/code as supplied by the source; isolated when rendered. */
  testName: string;
  /** Wire kind: numeric, qualified_numeric, text, coded. */
  kind: string;
  /** Wire presence: present, unknown, absent. */
  presence: string;
  /** Raw numeric value as string, or null. */
  value: string | null;
  /** Qualifier such as "<" or ">"; null/empty means none. */
  qualifier: string | null;
  /** Invariant unit symbol; never translated. */
  unit: string;
  /** Display text value for text observations. */
  textValue: string | null;
  /** Display coded value for coded observations. */
  codedValue: string | null;
  /** Abnormal flag from source. */
  flag: ResultFlag;
  /** Reference range display (may be empty when not supplied by API). */
  referenceRange: string;
  /** Previous result display (not supplied by current API; kept for display). */
  previous: null;
  /** Method/instrument metadata. */
  method: string | null;
  instrument: string | null;
}

/** One report displayed in the result entry screen. */
export interface ResultReport {
  id: string;
  /** Opaque accession/specimen label shown as context. */
  accession: string;
  status: string;
  /** Subject that entered the report (actor on the revision). */
  enteredBy: string;
  /** Verifier subject if verified. */
  verifier: string | null;
  /** Specimen id for enter command. */
  specimenId: string;
  /** Patient id from the report. */
  patientId: string;
  /** Report version for optimistic decisions. */
  version: number;
  rows: readonly ResultRow[];
}

/** Map an API observation to a display row, preserving qualifier and value. */
export function toResultRow(observation: ObservationView): ResultRow {
  return {
    id: observation.code,
    testName: observation.code,
    kind: observation.kind,
    presence: observation.presence,
    value: observation.value,
    qualifier: observation.qualifier,
    unit: observation.unit ?? '',
    textValue: observation.textValue,
    codedValue: observation.codedValue,
    flag: observation.abnormalFlag ?? 'none',
    referenceRange: '',
    previous: null,
    method: observation.method,
    instrument: observation.instrument,
  };
}

/** Map an API report view to the screen model. */
export function toResultReport(report: ReportView, accessionLabel?: string): ResultReport {
  return {
    id: report.reportId,
    accession: accessionLabel ?? report.specimenId,
    status: report.state,
    enteredBy: report.actor,
    verifier: report.verifier,
    specimenId: report.specimenId,
    patientId: report.patientId,
    version: report.version,
    rows: report.observations.map(toResultRow),
  };
}

/**
 * Build the editable draft string for an observation. Qualified values keep
 * their qualifier prefix (e.g. "<5") so the qualifier is never lost.
 */
export function draftValueForRow(row: ResultRow): string {
  if (row.kind === 'text') {
    return row.textValue ?? '';
  }
  if (row.kind === 'coded') {
    return row.codedValue ?? '';
  }
  const qualifier = row.qualifier ?? '';
  const value = row.value ?? '';
  if (qualifier !== '' && qualifier !== '=' && value !== '') {
    return `${qualifier}${value}`;
  }
  if (value !== '') {
    return value;
  }
  if (qualifier !== '') {
    return qualifier;
  }
  return '';
}

/**
 * Parse a draft string back into qualifier/value parts for numeric kinds.
 * Preserves a leading comparator qualifier (<, >, <=, >=) when present.
 */
export function parseQualifiedDraft(draft: string): { qualifier: string | null; value: string | null } {
  const trimmed = draft.trim();
  if (trimmed === '') {
    return { qualifier: null, value: null };
  }
  const match = /^(<=|>=|<|>)/.exec(trimmed);
  if (!match) {
    return { qualifier: null, value: trimmed };
  }
  const qualifier = match[0];
  const value = trimmed.slice(qualifier.length).trim();
  return { qualifier, value: value !== '' ? value : null };
}

/** Format an observation for display, keeping qualifier attached to value. */
export function displayObservation(row: ResultRow, draft?: string): string {
  const source = draft ?? draftValueForRow(row);
  if (source !== '') {
    return row.unit !== '' ? `${source}\u00a0${row.unit}` : source;
  }
  if (row.kind === 'text') {
    return row.textValue ?? '';
  }
  if (row.kind === 'coded') {
    return row.codedValue ?? '';
  }
  return '';
}

/** A verifier must be a named user other than the person who entered the report. */
export function canVerify(enteredBy: string, verifier: string): boolean {
  const normalized = verifier.trim();
  return normalized !== '' && normalized !== enteredBy;
}

/** Whether any observation on the report is flagged critical. */
export function hasCriticalResult(rows: readonly ResultRow[]): boolean {
  return rows.some((row) => row.flag === 'critical');
}

/** Whether the report state allows verification (preliminary only). */
export function canVerifyState(state: string): boolean {
  return state === 'preliminary';
}

/** Whether the report can be corrected (not entered in error). */
export function canCorrectState(state: string): boolean {
  return state !== 'entered_in_error';
}

/** Whether the report can be entered in error (not already entered_in_error). */
export function canEnterInErrorState(state: string): boolean {
  return state !== 'entered_in_error';
}

/** Shape-distinct glyphs; every flag is also shown as a word, never colour alone. */
export const flagGlyph: Readonly<Record<string, string>> = {
  normal: '✓',
  none: '✓',
  low: '▼',
  high: '▲',
  critical: '‼',
};

/** Resolve a glyph for a flag, falling back to a neutral marker. */
export function glyphForFlag(flag: string): string {
  return flagGlyph[flag] ?? '•';
}
