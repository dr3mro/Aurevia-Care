/**
 * Presentational components for laboratory result entry and verification.
 *
 * Renders observation entry, verification, correction and entered-in-error
 * actions without performing I/O. Draft values are strings so qualifiers like
 * "<5" are preserved exactly as typed (LAB-02).
 */
import { MixedScriptText } from '../../components/MixedScriptText';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import {
  canCorrectState,
  canEnterInErrorState,
  canReleaseState,
  canSaveState,
  canVerify,
  canVerifyState,
  displayObservation,
  glyphForFlag,
  hasCriticalResult,
  type ResultReport,
} from './domain';
import { flagKey, labMessage, labText, statusKey } from './labResultMessages';
import type { LabResultMessageKey } from './labResultMessages';

/** Table column keys, in reading order. */
const COLUMNS: readonly LabResultMessageKey[] = [
  'colTest',
  'colValue',
  'colUnit',
  'colFlag',
  'colPrevious',
];

/** Props for an abnormal flag shown as a shape-distinct glyph and a word. */
export interface FlagBadgeProps {
  flag: string;
  locale: Locale;
}

/** Show one abnormal flag; the glyph is decorative, the word carries the meaning. */
export function FlagBadge({ flag, locale }: FlagBadgeProps) {
  const { tokens } = useTheme();
  return (
    <span
      data-flag={flag}
      style={{ display: 'inline-flex', alignItems: 'center', gap: tokens.spacing.sm }}
    >
      <span aria-hidden="true">{glyphForFlag(flag)}</span>
      <MixedScriptText text={labText(locale, flagKey(flag))} lang={locale} />
    </span>
  );
}

/** Props for the editable observation grid. */
export interface ResultGridProps {
  report: ResultReport;
  drafts: Readonly<Record<string, string>>;
  locale: Locale;
  disabled: boolean;
  onValueChange: (rowId: string, value: string) => void;
}

/** Render observations with units, flags and editable draft values. */
export function ResultGrid({ report, drafts, locale, disabled, onValueChange }: ResultGridProps) {
  const { tokens } = useTheme();
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <caption style={{ textAlign: 'start', paddingBlock: tokens.spacing.sm }}>
        {labText(locale, 'gridCaption')} <code dir="ltr">{report.accession}</code>
      </caption>
      <thead>
        <tr>
          {COLUMNS.map((key) => (
            <th key={key} scope="col" style={{ textAlign: 'start', paddingInline: tokens.spacing.sm }}>
              {labText(locale, key)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {report.rows.map((row) => {
          const draft = drafts[row.id] ?? '';
          return (
            <tr key={row.id}>
              <th scope="row" style={{ textAlign: 'start', paddingInline: tokens.spacing.sm }}>
                <MixedScriptText text={row.testName} lang="en" />
              </th>
              <td style={{ paddingInline: tokens.spacing.sm }}>
                <input
                  id={`result-value-${row.id}`}
                  aria-label={labMessage(locale, 'valueInputLabel', { test: row.testName })}
                  value={draft}
                  disabled={disabled}
                  onChange={(event) => onValueChange(row.id, event.target.value)}
                  style={{ width: '8rem', minHeight: '32px' }}
                />
              </td>
              <td style={{ paddingInline: tokens.spacing.sm }}>
                <code dir="ltr">{row.unit}</code>
              </td>
              <td style={{ paddingInline: tokens.spacing.sm }}>
                <FlagBadge flag={row.flag} locale={locale} />
              </td>
              <td style={{ paddingInline: tokens.spacing.sm }}>
                <span>{labText(locale, 'noPrevious')}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Props for the verification and release panel. */
export interface VerificationPanelProps {
  report: ResultReport;
  drafts: Readonly<Record<string, string>>;
  verifier: string;
  locale: Locale;
  blockedByContext: boolean;
  onVerify: () => void;
  onRelease: () => void;
}

function verifiedSubject(report: ResultReport): string | null {
  if (canVerifyState(report.status) || report.verifier === null || report.verifier === '') {
    return null;
  }
  return report.verifier;
}

/** Summarise what will be released and allow only a distinct second user to verify. */
export function VerificationPanel({
  report,
  drafts,
  verifier,
  locale,
  blockedByContext,
  onVerify,
  onRelease,
}: VerificationPanelProps) {
  const { tokens } = useTheme();
  const isPreliminary = canVerifyState(report.status);
  const issuedBy = verifiedSubject(report);
  const sameUser = isPreliminary && verifier.trim() !== '' && !canVerify(report.enteredBy, verifier);
  // If verifier is unknown (session gap), allow the action and let backend enforce.
  const verifyAllowed = !blockedByContext && isPreliminary && !sameUser;
  const releaseVisible = canReleaseState(report.status);
  const critical = hasCriticalResult(report.rows);
  return (
    <section
      aria-label={labText(locale, 'verifyRegion')}
      style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md, display: 'grid', gap: tokens.spacing.sm }}
    >
      <h3>{labText(locale, 'verifyRegion')}</h3>
      <p data-testid="report-state">{labText(locale, statusKey(report.status))}</p>
      {isPreliminary ? (
        <p>{labMessage(locale, 'enteredBy', { subject: report.enteredBy })}</p>
      ) : null}
      {issuedBy !== null ? (
        <p data-testid="report-verifier">{labMessage(locale, 'verifiedStatus', { subject: issuedBy })}</p>
      ) : null}
      <p>{labMessage(locale, 'verifyAs', { subject: verifier === '' ? '—' : verifier })}</p>
      <h4>{labText(locale, 'summaryTitle')}</h4>
      <p>{labMessage(locale, 'summaryCount', { count: String(report.rows.length) })}</p>
      <ul>
        {report.rows.map((row) => {
          const draft = drafts[row.id] ?? '';
          return (
            <li key={row.id}>
              {labMessage(locale, 'summaryItem', {
                test: row.testName,
                value: displayObservation(row, draft),
              })}{' '}
              <FlagBadge flag={row.flag} locale={locale} />
            </li>
          );
        })}
      </ul>
      {critical ? (
        <div role="note" data-testid="critical-notification-step">
          <h4>{labText(locale, 'notifyStepTitle')}</h4>
          <p>{labText(locale, 'notifyStepDetail')}</p>
        </div>
      ) : null}
      {sameUser ? (
        <p role="alert" data-testid="verify-blocked">
          {labText(locale, 'sameUserBlocked')}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <button type="button" onClick={onVerify} disabled={!verifyAllowed} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
          {labText(locale, 'verifyButton')}
        </button>
        {releaseVisible ? (
          <button type="button" onClick={onRelease} disabled={blockedByContext} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
            {labText(locale, 'releaseButton')}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** Props for correction / entered-in-error actions. */
export interface CorrectionPanelProps {
  report: ResultReport;
  locale: Locale;
  reason: string;
  blockedByContext: boolean;
  onReasonChange: (value: string) => void;
  onCorrect: () => void;
  onEnterInError: () => void;
}

/**
 * Render correction and entered-in-error actions with mandatory reason.
 * On issued revisions `report.actor` holds the verifier/corrector rather than
 * the original enterer, so four-eyes segregation for corrections is enforced
 * authoritatively by the backend (`422 SELF_VERIFICATION`).
 */
export function CorrectionPanel({
  report,
  locale,
  reason,
  blockedByContext,
  onReasonChange,
  onCorrect,
  onEnterInError,
}: CorrectionPanelProps) {
  const { tokens } = useTheme();
  const missing = reason.trim() === '';
  const canCorrect = !blockedByContext && canCorrectState(report.status) && !missing;
  const canError = !blockedByContext && canEnterInErrorState(report.status) && !missing;
  return (
    <section
      aria-label={labText(locale, 'correctionRegion')}
      style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md, display: 'grid', gap: tokens.spacing.sm }}
    >
      <h3>{labText(locale, 'correctionRegion')}</h3>
      <label htmlFor="result-decision-reason">{labText(locale, 'correctReasonLabel')}</label>
      <textarea
        id="result-decision-reason"
        dir="auto"
        value={reason}
        aria-invalid={missing}
        aria-describedby="result-decision-reason-error"
        onChange={(event) => onReasonChange(event.target.value)}
        style={{ minHeight: '64px' }}
      />
      {missing ? (
        <p role="alert" id="result-decision-reason-error" data-testid="result-reason-required">
          {labText(locale, 'correctReasonError')}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <button type="button" onClick={onCorrect} disabled={!canCorrect} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
          {labText(locale, 'correctButton')}
        </button>
        <button type="button" onClick={onEnterInError} disabled={!canError} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
          {labText(locale, 'enterErrorButton')}
        </button>
      </div>
    </section>
  );
}

/** Props for initial capture of a collected specimen with no report yet. */
export interface InitialCaptureFormProps {
  accessionNo: string;
  locale: Locale;
  code: string;
  value: string;
  unit: string;
  busy: boolean;
  errorMessage: string | null;
  onCodeChange: (value: string) => void;
  onValueChange: (value: string) => void;
  onUnitChange: (value: string) => void;
  onSubmit: () => void;
}

/** Render initial observation capture for a freshly collected specimen. */
export function InitialCaptureForm({
  accessionNo,
  locale,
  code,
  value,
  unit,
  busy,
  errorMessage,
  onCodeChange,
  onValueChange,
  onUnitChange,
  onSubmit,
}: InitialCaptureFormProps) {
  const { tokens } = useTheme();
  return (
    <section
      aria-label={labText(locale, 'initialCaptureHeading')}
      style={{ display: 'grid', gap: tokens.spacing.md }}
    >
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2>{labText(locale, 'initialCaptureHeading')}</h2>
        <p>
          <code dir="ltr">{accessionNo}</code>
        </p>
      </header>
      {errorMessage !== null ? (
        <p role="alert" data-testid="initial-capture-error">
          {errorMessage}
        </p>
      ) : null}
      <label htmlFor="initial-obs-code">{labText(locale, 'initialCaptureCodeLabel')}</label>
      <input
        id="initial-obs-code"
        dir="ltr"
        value={code}
        disabled={busy}
        onChange={(event) => onCodeChange(event.target.value)}
        style={{ minHeight: '32px', maxWidth: '16rem' }}
      />
      <label htmlFor="initial-obs-value">{labText(locale, 'initialCaptureValueLabel')}</label>
      <input
        id="initial-obs-value"
        dir="ltr"
        value={value}
        disabled={busy}
        onChange={(event) => onValueChange(event.target.value)}
        style={{ minHeight: '32px', maxWidth: '16rem' }}
      />
      <label htmlFor="initial-obs-unit">{labText(locale, 'initialCaptureUnitLabel')}</label>
      <input
        id="initial-obs-unit"
        dir="ltr"
        value={unit}
        disabled={busy}
        onChange={(event) => onUnitChange(event.target.value)}
        style={{ minHeight: '32px', maxWidth: '16rem' }}
      />
      <div>
        <button type="button" disabled={busy} onClick={onSubmit} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
          {labText(locale, 'initialCaptureSubmit')}
        </button>
      </div>
    </section>
  );
}

/** Props for the whole result-entry screen. */
export interface ResultEntryScreenProps {
  report: ResultReport;
  drafts: Readonly<Record<string, string>>;
  verifier: string;
  locale: Locale;
  statusMessage: string | null;
  errorMessage: string | null;
  reason: string;
  busy: boolean;
  mismatchBlocked: boolean;
  onValueChange: (rowId: string, value: string) => void;
  onSave: () => void;
  onVerify: () => void;
  onRelease: () => void;
  onReasonChange: (value: string) => void;
  onCorrect: () => void;
  onEnterInError: () => void;
}

/** Render entry grid, actions and outcome states without synthetic notices. */
export function ResultEntryScreen({
  report,
  drafts,
  verifier,
  locale,
  statusMessage,
  errorMessage,
  reason,
  busy,
  mismatchBlocked,
  onValueChange,
  onSave,
  onVerify,
  onRelease,
  onReasonChange,
  onCorrect,
  onEnterInError,
}: ResultEntryScreenProps) {
  const { tokens } = useTheme();
  const blocked = busy || mismatchBlocked;
  const saveAllowed = !blocked && canSaveState(report.status);
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2>{labText(locale, 'title')}</h2>
      </header>
      {mismatchBlocked ? (
        <p role="alert" data-testid="patient-mismatch-alert">
          {labText(locale, 'patientMismatchError')}
        </p>
      ) : null}
      {errorMessage !== null ? (
        <p role="alert" data-testid="result-error">
          {errorMessage}
        </p>
      ) : null}
      <ResultGrid
        report={report}
        drafts={drafts}
        locale={locale}
        disabled={!saveAllowed}
        onValueChange={onValueChange}
      />
      <div>
        <button type="button" onClick={onSave} disabled={!saveAllowed} style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}>
          {labText(locale, 'saveButton')}
        </button>
      </div>
      <VerificationPanel
        report={report}
        drafts={drafts}
        verifier={verifier}
        locale={locale}
        blockedByContext={blocked}
        onVerify={onVerify}
        onRelease={onRelease}
      />
      <CorrectionPanel
        report={report}
        locale={locale}
        reason={reason}
        blockedByContext={blocked}
        onReasonChange={onReasonChange}
        onCorrect={onCorrect}
        onEnterInError={onEnterInError}
      />
      {statusMessage !== null ? (
        <p role="status" data-testid="result-status">
          {statusMessage}
        </p>
      ) : null}
    </div>
  );
}
