/**
 * Wire shapes and pure rules for laboratory result entry and verification
 * (LAB-02).
 *
 * Flags and verification eligibility come from the source system and site
 * policy. This module formats and evaluates display decisions only; it never
 * derives clinical meaning in the client. Qualifiers are preserved as entered
 * so a value such as "<5" is never coerced into a bare number.
 */
import type { ObservationView, QualifierWire, ReportView } from './api';

const QUALIFIER_SYMBOL_BY_TOKEN = new Map<string, string | null>([
  ['none', null],
  ['lt', '<'],
  ['gt', '>'],
  ['lte', '<='],
  ['gte', '>='],
  ['<', '<'],
  ['>', '>'],
  ['<=', '<='],
  ['>=', '>='],
  ['=', null],
  ['', null],
]);

const QUALIFIER_WIRE_BY_TOKEN = new Map<string, QualifierWire>([
  ['none', 'none'],
  ['lt', 'lt'],
  ['gt', 'gt'],
  ['lte', 'lte'],
  ['gte', 'gte'],
  ['<', 'lt'],
  ['>', 'gt'],
  ['<=', 'lte'],
  ['>=', 'gte'],
  ['=', 'none'],
  ['', 'none'],
]);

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

/**
 * Normalize a wire qualifier enum name or display symbol into its display
 * symbol. Returns `null` for absent, empty, `'='`, or `'none'`, and preserves
 * unrecognized non-empty tokens untouched so they are never silently dropped.
 *
 * @param qualifier - Wire qualifier name or display symbol.
 * @returns Normalized comparator symbol, `null` when exact/absent, or the trimmed token.
 */
export function normalizeQualifierSymbol(qualifier: string | null): string | null {
  if (qualifier === null) {
    return null;
  }
  const trimmed = qualifier.trim();
  const key = trimmed.toLowerCase();
  if (QUALIFIER_SYMBOL_BY_TOKEN.has(key)) {
    return QUALIFIER_SYMBOL_BY_TOKEN.get(key) ?? null;
  }
  return trimmed;
}

/**
 * Convert a display qualifier symbol or enum name to the backend
 * `LabTypes.Qualifier` wire name (`none`, `lt`, `gt`, `lte`, `gte`). Unknown
 * non-empty tokens pass through so the backend rejects them explicitly with 422.
 *
 * @param qualifier - Display symbol, wire name, or `null`.
 * @returns Backend wire qualifier name, or the trimmed unknown token.
 */
export function toWireQualifier(qualifier: string | null): string {
  if (qualifier === null) {
    return 'none';
  }
  const trimmed = qualifier.trim();
  return QUALIFIER_WIRE_BY_TOKEN.get(trimmed.toLowerCase()) ?? trimmed;
}

/**
 * Synchronize numeric observation kind with its qualifier to satisfy
 * `LabObservation` validation (`numeric` requires `none`; `qualified_numeric`
 * requires an operator). Non-numeric kinds are returned unchanged.
 *
 * @param kind - Current observation kind.
 * @param qualifier - Display symbol, wire name, or `null`.
 * @returns Synchronized wire observation kind.
 */
export function syncObservationKind(kind: string, qualifier: string | null): string {
  if (kind !== 'numeric' && kind !== 'qualified_numeric') {
    return kind;
  }
  return toWireQualifier(qualifier) === 'none' ? 'numeric' : 'qualified_numeric';
}

/**
 * Map an API observation to a display row, normalizing wire qualifier names to
 * display symbols and keeping `kind` synchronized with qualifier presence.
 *
 * @param observation - Wire observation returned by the lab results API.
 * @returns Screen-model observation row.
 */
export function toResultRow(observation: ObservationView): ResultRow {
  const qualifier = normalizeQualifierSymbol(observation.qualifier);
  return {
    id: observation.code,
    testName: observation.code,
    kind: syncObservationKind(observation.kind, qualifier),
    presence: observation.presence,
    value: observation.value,
    qualifier,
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

/**
 * Whether a verifier is a named user other than the person who entered the
 * report. Both identifiers are trimmed to prevent whitespace bypass.
 *
 * @param enteredBy - Original enterer subject.
 * @param verifier - Candidate verifier subject.
 * @returns `true` only when the verifier is non-blank and distinct from the enterer.
 */
export function canVerify(enteredBy: string, verifier: string): boolean {
  const normalizedVerifier = verifier.trim();
  const normalizedEnterer = enteredBy.trim();
  return normalizedVerifier !== '' && normalizedVerifier !== normalizedEnterer;
}

/** Whether any observation on the report is flagged critical. */
export function hasCriticalResult(rows: readonly ResultRow[]): boolean {
  return rows.some((row) => row.flag === 'critical');
}

/**
 * Whether the report state allows saving preliminary observations.
 *
 * @param state - Report verification state.
 * @returns `true` only for `'preliminary'`.
 */
export function canSaveState(state: string): boolean {
  return state === 'preliminary';
}

/** Whether the report state allows verification (preliminary only). */
export function canVerifyState(state: string): boolean {
  return state === 'preliminary';
}

/**
 * Whether the report state allows correction (`final` or `corrected` only,
 * matching `LabTypes.VerificationState.canTransitionTo`).
 *
 * @param state - Report verification state.
 * @returns `true` only for `'final'` and `'corrected'`.
 */
export function canCorrectState(state: string): boolean {
  return state === 'final' || state === 'corrected';
}

/**
 * Whether the report state allows patient release authorization (`final` or
 * `corrected` only).
 *
 * @param state - Report verification state.
 * @returns `true` only for `'final'` and `'corrected'`.
 */
export function canReleaseState(state: string): boolean {
  return state === 'final' || state === 'corrected';
}

/**
 * Whether the report state allows entering in error (`preliminary`, `final`,
 * or `corrected` only; fails closed on terminal or unknown states).
 *
 * @param state - Report verification state.
 * @returns `true` when the state may transition to `'entered_in_error'`.
 */
export function canEnterInErrorState(state: string): boolean {
  return state === 'preliminary' || state === 'final' || state === 'corrected';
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
