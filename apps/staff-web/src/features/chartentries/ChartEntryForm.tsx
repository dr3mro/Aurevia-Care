import { useState, type SyntheticEvent } from 'react';
import { Button } from '../../components/Button';
import { StateView } from '../../components/StateViews';
import { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { recordChartEntry } from './api';
import type {
  ChartEntryRecord,
  ChartEntrySource,
  ChartEntryType,
  ChartPresence,
  RecordChartEntryCommand,
} from './api';
import { chartEntryText } from './messages';

/** Props for the chart-entry recording form (CLN-03). */
export interface ChartEntryFormProps {
  /** Patient the entry belongs to. */
  patientId: string;
  /** Active organization scope. */
  organizationId: string;
  /**
   * Clinical author captured separately from the data-entry actor. The backend
   * records the data-entry actor from the authenticated session; this field
   * names the clinically responsible author and must match the recorder subject
   * when supplied (CLN-03).
   */
  clinicalAuthor: string;
  /** Called with the persisted entry after a successful record. */
  onRecorded: (entry: ChartEntryRecord) => void;
}

/** Entry types offered by the form. */
const ENTRY_TYPES: readonly ChartEntryType[] = ['PROBLEM', 'ALLERGY', 'MEDICATION', 'VITAL'];

/** Source options offered by the form. */
const SOURCES: readonly ChartEntrySource[] = [
  'PATIENT_REPORTED',
  'CLINICIAN_OBSERVED',
  'EXTERNAL_RECORD',
  'DEVICE',
];

/** Presence options offered by the form. */
const PRESENCES: readonly ChartPresence[] = ['PRESENT', 'ABSENT', 'UNKNOWN'];

function typeLabel(type: ChartEntryType): 'typeProblem' | 'typeAllergy' | 'typeMedication' | 'typeVital' {
  switch (type) {
    case 'PROBLEM':
      return 'typeProblem';
    case 'ALLERGY':
      return 'typeAllergy';
    case 'MEDICATION':
      return 'typeMedication';
    case 'VITAL':
      return 'typeVital';
  }
}

function sourceLabel(
  source: ChartEntrySource,
): 'sourcePatientReported' | 'sourceClinicianObserved' | 'sourceExternalRecord' | 'sourceDevice' {
  switch (source) {
    case 'PATIENT_REPORTED':
      return 'sourcePatientReported';
    case 'CLINICIAN_OBSERVED':
      return 'sourceClinicianObserved';
    case 'EXTERNAL_RECORD':
      return 'sourceExternalRecord';
    case 'DEVICE':
      return 'sourceDevice';
  }
}

function presenceLabel(presence: ChartPresence): 'presencePresent' | 'noneKnown' | 'presenceUnknown' {
  switch (presence) {
    case 'PRESENT':
      return 'presencePresent';
    case 'ABSENT':
      return 'noneKnown';
    case 'UNKNOWN':
      return 'presenceUnknown';
  }
}

/** Convert a date input value (YYYY-MM-DD) to an ISO instant at UTC midnight. */
function dateToInstant(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  return `${trimmed}T00:00:00Z`;
}

/** Convert a datetime-local input value to an ISO instant. */
function dateTimeToInstant(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    return null;
  }
  return new Date(ms).toISOString();
}

/** Normalize optional text to null when empty. */
function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}


/** Presence radio group (PRESENT / ABSENT none-known / UNKNOWN). */
function PresenceFieldset({
  locale,
  presence,
  onChange,
}: {
  locale: 'en' | 'ar';
  presence: ChartPresence;
  onChange: (value: ChartPresence) => void;
}) {
  const { tokens } = useTheme();
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: tokens.spacing.sm }}>
      <legend>{chartEntryText(locale, 'presence')}</legend>
      {PRESENCES.map((option) => (
        <label key={option} style={{ display: 'flex', gap: tokens.spacing.sm, alignItems: 'center' }}>
          <input type="radio" name="presence" value={option} checked={presence === option}
            onChange={() => { onChange(option); }}
            aria-label={chartEntryText(locale, presenceLabel(option))} />
          <span>{chartEntryText(locale, presenceLabel(option))}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Vital-only fields: value, unit, measuredAt (all required). */
function VitalsFields({
  locale,
  value,
  unit,
  measuredAt,
  onValue,
  onUnit,
  onMeasuredAt,
}: {
  locale: 'en' | 'ar';
  value: string;
  unit: string;
  measuredAt: string;
  onValue: (v: string) => void;
  onUnit: (v: string) => void;
  onMeasuredAt: (v: string) => void;
}) {
  const { tokens } = useTheme();
  return (
    <>
      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'value')}
        <input aria-label={chartEntryText(locale, 'value')} value={value}
          onChange={(e) => { onValue(e.target.value); }} required />
      </label>
      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'unit')}
        <input aria-label={chartEntryText(locale, 'unit')} value={unit}
          onChange={(e) => { onUnit(e.target.value); }} required />
      </label>
      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'measuredAt')}
        <input aria-label={chartEntryText(locale, 'measuredAt')} type="datetime-local" value={measuredAt}
          onChange={(e) => { onMeasuredAt(e.target.value); }} required />
      </label>
    </>
  );
}

interface ValidationInput {
  locale: 'en' | 'ar';
  originalText: string;
  originalCode: string;
  codeSystem: string;
  presence: ChartPresence;
  unknownReason: string;
  type: ChartEntryType;
  value: string;
  unit: string;
  measuredAt: string;
}

/** Validate the chart-entry form; returns a localized error or null. */
function validateEntry(input: ValidationInput): string | null {
  if (input.originalText.trim() === '') {
    return chartEntryText(input.locale, 'requiredField');
  }
  const code = optionalText(input.originalCode);
  const system = optionalText(input.codeSystem);
  if ((code === null) !== (system === null)) {
    return chartEntryText(input.locale, 'codePairRequired');
  }
  if (input.presence === 'UNKNOWN' && optionalText(input.unknownReason) === null) {
    return chartEntryText(input.locale, 'unknownReasonRequired');
  }
  if (input.type === 'VITAL') {
    if (
      optionalText(input.value) === null ||
      optionalText(input.unit) === null ||
      input.measuredAt.trim() === '' ||
      dateTimeToInstant(input.measuredAt) === null
    ) {
      return chartEntryText(input.locale, 'vitalsRequired');
    }
  }
  return null;
}
/**
 * Record a problem, allergy, medication or vital (CLN-03).
 *
 * The form keeps clinical author separate from the data-entry actor (the
 * signed-in user recorded by the server) and makes unknown/none states
 * explicit. Vital entries require value, unit and measurement time.
 */
export function ChartEntryForm({ patientId, organizationId, clinicalAuthor, onRecorded }: ChartEntryFormProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [type, setType] = useState<ChartEntryType>('PROBLEM');
  const [originalText, setOriginalText] = useState('');
  const [originalCode, setOriginalCode] = useState('');
  const [codeSystem, setCodeSystem] = useState('');
  const [source, setSource] = useState<ChartEntrySource>('CLINICIAN_OBSERVED');
  const [presence, setPresence] = useState<ChartPresence>('PRESENT');
  const [unknownReason, setUnknownReason] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [effectiveTo, setEffectiveTo] = useState('');
  const [measuredAt, setMeasuredAt] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<TransportError | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setNotice(null);
    setError(null);
    const validation = validateEntry({ locale, originalText, originalCode, codeSystem, presence, unknownReason, type, value, unit, measuredAt });
    if (validation !== null) {
      setFieldError(validation);
      return;
    }
    setFieldError(null);
    setSubmitting(true);
    const command: RecordChartEntryCommand = {
      patientId,
      encounterId: null,
      type,
      originalText: originalText.trim(),
      originalCode: optionalText(originalCode),
      codeSystem: optionalText(codeSystem),
      source,
      presence,
      unknownReason: presence === 'UNKNOWN' ? optionalText(unknownReason) : null,
      effectiveFrom: dateToInstant(effectiveFrom),
      effectiveTo: dateToInstant(effectiveTo),
      measuredAt: type === 'VITAL' ? dateTimeToInstant(measuredAt) : null,
      value: optionalText(value),
      unit: optionalText(unit),
      clinicalAuthor: optionalText(clinicalAuthor),
    };
    try {
      const recorded = await recordChartEntry(command, organizationId);
      setNotice(chartEntryText(locale, 'recordedNotice'));
      setOriginalText(''); setOriginalCode(''); setCodeSystem(''); setUnknownReason('');
      setEffectiveFrom(''); setEffectiveTo(''); setMeasuredAt(''); setValue(''); setUnit('');
      onRecorded(recorded);
    } catch (caught) {
      setError(
        caught instanceof TransportError
          ? caught
          : new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const showVitals = type === 'VITAL';
  const showUnknownReason = presence === 'UNKNOWN';

  return (
    <form
      aria-label={chartEntryText(locale, 'title')}
      onSubmit={(event) => {
        void onSubmit(event);
      }}
      style={{ display: 'grid', gap: tokens.spacing.md, minInlineSize: 0 }}
    >
      <h3 style={{ marginBlock: 0 }}>{chartEntryText(locale, 'title')}</h3>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'type')}
        <select aria-label={chartEntryText(locale, 'type')} value={type}
          onChange={(e) => { setType(e.target.value as ChartEntryType); }}>
          {ENTRY_TYPES.map((option) => (
            <option key={option} value={option}>{chartEntryText(locale, typeLabel(option))}</option>
          ))}
        </select>
      </label>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'originalText')}
        <input aria-label={chartEntryText(locale, 'originalText')} value={originalText}
          onChange={(e) => { setOriginalText(e.target.value); }} required />
      </label>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'originalCode')}
        <input aria-label={chartEntryText(locale, 'originalCode')} value={originalCode}
          onChange={(e) => { setOriginalCode(e.target.value); }} />
      </label>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'codeSystem')}
        <input aria-label={chartEntryText(locale, 'codeSystem')} value={codeSystem}
          onChange={(e) => { setCodeSystem(e.target.value); }} />
      </label>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'source')}
        <select aria-label={chartEntryText(locale, 'source')} value={source}
          onChange={(e) => { setSource(e.target.value as ChartEntrySource); }}>
          {SOURCES.map((option) => (
            <option key={option} value={option}>{chartEntryText(locale, sourceLabel(option))}</option>
          ))}
        </select>
      </label>

      <PresenceFieldset locale={locale} presence={presence} onChange={setPresence} />

      {showUnknownReason ? (
        <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
          {chartEntryText(locale, 'unknownReason')}
          <input aria-label={chartEntryText(locale, 'unknownReason')} value={unknownReason}
            onChange={(e) => { setUnknownReason(e.target.value); }} required />
        </label>
      ) : null}

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'effectiveFrom')}
        <input aria-label={chartEntryText(locale, 'effectiveFrom')} type="date" value={effectiveFrom}
          onChange={(e) => { setEffectiveFrom(e.target.value); }} />
      </label>

      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {chartEntryText(locale, 'effectiveTo')}
        <input aria-label={chartEntryText(locale, 'effectiveTo')} type="date" value={effectiveTo}
          onChange={(e) => { setEffectiveTo(e.target.value); }} />
      </label>

      {showVitals ? (
        <VitalsFields locale={locale} value={value} unit={unit} measuredAt={measuredAt}
          onValue={setValue} onUnit={setUnit} onMeasuredAt={setMeasuredAt} />
      ) : null}

      <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
          {chartEntryText(locale, 'clinicalAuthor')}
          <input aria-label={chartEntryText(locale, 'clinicalAuthor')} value={clinicalAuthor} readOnly />
        </label>
        <p style={{ marginBlock: 0 }}>{chartEntryText(locale, 'clinicalAuthorHelp')}</p>
        <p style={{ marginBlock: 0 }}>{chartEntryText(locale, 'dataEntryActorNote')}</p>
      </div>

      {fieldError !== null ? <p role="alert">{fieldError}</p> : null}
      {error !== null ? <div>{StateView.forTransportError(error)}</div> : null}
      {notice !== null ? <p role="status">{notice}</p> : null}

      <Button type="submit" disabled={submitting}>
        {submitting ? chartEntryText(locale, 'recording') : chartEntryText(locale, 'record')}
      </Button>
    </form>
  );
}
