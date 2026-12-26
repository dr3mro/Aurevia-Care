/** Presentational components for laboratory report release, correction and withdrawal. */

import { MixedScriptText } from '../../components/MixedScriptText';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import {
  audienceReleaseVisibility,
  canCorrectRelease,
  canWithdrawRelease,
  diffRevisions,
  differenceGlyph,
  hasDifferences,
  hasReason,
  isValidReplacementRevisionId,
  isWithdrawn,
  releaseVisibility,
  type CorrectionValues,
  type ReleaseAudience,
  type ReleaseLifecycleState,
  type ReleaseState,
  type ReleaseVisibility,
  type ReportRevision,
  type WithdrawalDetail,
} from './domain';
import {
  differenceKey,
  formatValue,
  formatWithdrawalTime,
  lifecycleStateKey,
  releaseMessage,
  releaseText,
  stateKey,
  visibilityKey,
} from './labReleaseMessages';

/** Audiences shown in the release status panel, in reading order for both locales. */
const AUDIENCES: readonly ReleaseAudience[] = ['clinician', 'patient'];

/** Render one comparison cell: an absent reading is stated in words, never blank. */
function renderValue(value: number | null, unit: string, locale: Locale) {
  if (value === null) {
    return <span>{releaseText(locale, 'valueNotPresent')}</span>;
  }
  return <code dir="ltr">{formatValue(value, unit, locale)}</code>;
}

/** Props for the old-versus-new revision comparison. */
export interface SideBySideComparisonProps {
  before: ReportRevision;
  after: ReportRevision;
  locale: Locale;
}

/** Show each observation in the original and corrected revision side by side. */
export function SideBySideComparison({ before, after, locale }: SideBySideComparisonProps) {
  const { tokens } = useTheme();
  const differences = diffRevisions(before, after);
  if (!hasDifferences(differences)) {
    return <p>{releaseText(locale, 'noDifferences')}</p>;
  }
  const headers = [
    releaseText(locale, 'colTest'),
    releaseMessage(locale, 'colBefore', { version: String(before.version) }),
    releaseMessage(locale, 'colAfter', { version: String(after.version) }),
    releaseText(locale, 'colChange'),
  ];
  // Keep the opaque accession in its own LTR run under an Arabic interface.
  const [captionLead, captionTail] = releaseText(locale, 'comparisonCaption').split('{accession}');
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <caption style={{ textAlign: 'start', paddingBlock: tokens.spacing.sm }}>
        {captionLead}
        <code dir="ltr">{after.accession}</code>
        {captionTail}
      </caption>
      <thead>
        <tr>
          {headers.map((header) => (
            <th
              key={header}
              scope="col"
              style={{ textAlign: 'start', paddingInline: tokens.spacing.sm }}
            >
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {differences.map((difference) => (
          <tr
            key={difference.testId}
            data-testid={`diff-${difference.testId}`}
            data-change={difference.kind}
          >
            <th scope="row" style={{ textAlign: 'start', paddingInline: tokens.spacing.sm }}>
              <MixedScriptText text={difference.testName} lang="en" />
            </th>
            <td style={{ paddingInline: tokens.spacing.sm }}>
              {renderValue(difference.oldValue, difference.unit, locale)}
            </td>
            <td style={{ paddingInline: tokens.spacing.sm }}>
              {renderValue(difference.newValue, difference.unit, locale)}
            </td>
            <td style={{ paddingInline: tokens.spacing.sm }}>
              <span aria-hidden="true">{differenceGlyph[difference.kind]}</span>{' '}
              {releaseText(locale, differenceKey(difference.kind))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Props for the correction form. */
export interface CorrectionFormProps {
  values: CorrectionValues;
  currentRevisionId: string;
  correctedRevisionId: string;
  locale: Locale;
  disabled?: boolean | undefined;
  onChange: (values: CorrectionValues) => void;
  onCorrectedRevisionIdChange: (revisionId: string) => void;
  onSubmit: () => void;
}

/** Capture replacement revision ID, change summary, and mandatory reason without discarding work. */
export function CorrectionForm({
  values,
  currentRevisionId,
  correctedRevisionId,
  locale,
  disabled = false,
  onChange,
  onCorrectedRevisionIdChange,
  onSubmit,
}: CorrectionFormProps) {
  const { tokens } = useTheme();
  const missing = !hasReason(values.reason);
  const invalidRevision = !isValidReplacementRevisionId(correctedRevisionId, currentRevisionId);
  return (
    <section
      aria-label={releaseText(locale, 'correctionRegion')}
      style={{
        border: `1px solid ${tokens.border}`,
        padding: tokens.spacing.md,
        display: 'grid',
        gap: tokens.spacing.sm,
      }}
    >
      <h3>{releaseText(locale, 'correctionRegion')}</h3>
      <label htmlFor="release-corrected-revision-id">
        {releaseText(locale, 'replacementRevisionLabel')}
      </label>
      <input
        id="release-corrected-revision-id"
        dir="ltr"
        value={correctedRevisionId}
        disabled={disabled}
        aria-invalid={invalidRevision}
        aria-describedby="release-corrected-revision-error"
        onChange={(event) => onCorrectedRevisionIdChange(event.target.value)}
        style={{ minHeight: '32px' }}
      />
      {invalidRevision ? (
        <p
          role="alert"
          id="release-corrected-revision-error"
          data-testid="correction-revision-invalid"
        >
          {releaseText(locale, 'replacementRevisionError')}
        </p>
      ) : null}
      <label htmlFor="release-change">{releaseText(locale, 'changeLabel')}</label>
      <textarea
        id="release-change"
        dir="auto"
        value={values.changeSummary}
        disabled={disabled}
        onChange={(event) => onChange({ ...values, changeSummary: event.target.value })}
        style={{ minHeight: '64px' }}
      />
      <label htmlFor="release-correction-reason">{releaseText(locale, 'reasonLabel')}</label>
      <textarea
        id="release-correction-reason"
        dir="auto"
        value={values.reason}
        disabled={disabled}
        aria-invalid={missing}
        aria-describedby="release-correction-reason-error"
        onChange={(event) => onChange({ ...values, reason: event.target.value })}
        style={{ minHeight: '64px' }}
      />
      {missing ? (
        <p
          role="alert"
          id="release-correction-reason-error"
          data-testid="correction-reason-required"
        >
          {releaseText(locale, 'reasonRequiredError')}
        </p>
      ) : null}
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled || missing || invalidRevision}
        style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}
      >
        {releaseText(locale, 'correctButton')}
      </button>
    </section>
  );
}

/** Props for the withdrawal action. */
export interface WithdrawPanelProps {
  reason: string;
  locale: Locale;
  disabled?: boolean | undefined;
  onReasonChange: (reason: string) => void;
  onSubmit: () => void;
}

/** Explain the consequence of withdrawal and require a reason before acting. */
export function WithdrawPanel({
  reason,
  locale,
  disabled = false,
  onReasonChange,
  onSubmit,
}: WithdrawPanelProps) {
  const { tokens } = useTheme();
  const missing = !hasReason(reason);
  return (
    <section
      aria-label={releaseText(locale, 'withdrawalRegion')}
      style={{
        border: `1px solid ${tokens.border}`,
        padding: tokens.spacing.md,
        display: 'grid',
        gap: tokens.spacing.sm,
      }}
    >
      <h3>{releaseText(locale, 'withdrawalRegion')}</h3>
      <p>{releaseText(locale, 'withdrawalConsequence')}</p>
      <label htmlFor="release-withdraw-reason">{releaseText(locale, 'withdrawReasonLabel')}</label>
      <textarea
        id="release-withdraw-reason"
        dir="auto"
        value={reason}
        disabled={disabled}
        aria-invalid={missing}
        aria-describedby="release-withdraw-reason-error"
        onChange={(event) => onReasonChange(event.target.value)}
        style={{ minHeight: '64px' }}
      />
      {missing ? (
        <p role="alert" id="release-withdraw-reason-error" data-testid="withdraw-reason-required">
          {releaseText(locale, 'withdrawReasonError')}
        </p>
      ) : null}
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled || missing}
        style={{ minHeight: '32px', paddingInline: tokens.spacing.md }}
      >
        {releaseText(locale, 'withdrawButton')}
      </button>
    </section>
  );
}

/** Props for the recorded-withdrawal banner. */
export interface WithdrawnNoticeProps {
  detail: WithdrawalDetail;
  locale: Locale;
}

/** Show who withdrew a report, why and when, as a persistent alert. */
export function WithdrawnNotice({ detail, locale }: WithdrawnNoticeProps) {
  const { tokens } = useTheme();
  return (
    <div
      role="alert"
      data-testid="withdrawn-notice"
      style={{
        border: `2px solid ${tokens.foreground}`,
        padding: tokens.spacing.md,
        display: 'grid',
        gap: tokens.spacing.sm,
      }}
    >
      <strong>{releaseText(locale, 'withdrawnHeading')}</strong>
      <p>{releaseText(locale, 'withdrawnDetail')}</p>
      <dl style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <dt>{releaseText(locale, 'withdrawnReason')}</dt>
        <dd>
          <MixedScriptText text={detail.reason} lang="en" />
        </dd>
        <dt>{releaseText(locale, 'withdrawnActor')}</dt>
        <dd>
          <code dir="ltr">{detail.actor}</code>
        </dd>
        <dt>{releaseText(locale, 'withdrawnAt')}</dt>
        <dd>
          <time dateTime={detail.recordedAt}>
            {formatWithdrawalTime(detail.recordedAt, locale)}
          </time>
        </dd>
      </dl>
    </div>
  );
}

/** Props for the per-audience release status panel. */
export interface ReleaseStatusPanelProps {
  state: ReleaseState;
  releaseState?: ReleaseLifecycleState | undefined;
  patientVisibleNow?: boolean | undefined;
  locale: Locale;
}

/** Show the report state and authoritative per-audience visibility. */
export function ReleaseStatusPanel({
  state,
  releaseState,
  patientVisibleNow = false,
  locale,
}: ReleaseStatusPanelProps) {
  const { tokens } = useTheme();
  const stateLabel =
    releaseState !== undefined && !(releaseState === 'AUTHORIZED' && state === 'corrected')
      ? releaseText(locale, lifecycleStateKey(releaseState))
      : releaseText(locale, stateKey(state));
  const visibility = (audience: ReleaseAudience): ReleaseVisibility => {
    if (releaseState !== undefined) {
      return audienceReleaseVisibility({ releaseState, patientVisibleNow }, audience);
    }
    return releaseVisibility(state, audience);
  };
  return (
    <section
      aria-label={releaseText(locale, 'statusRegion')}
      style={{
        border: `1px solid ${tokens.border}`,
        padding: tokens.spacing.md,
        display: 'grid',
        gap: tokens.spacing.sm,
      }}
    >
      <h3>{releaseText(locale, 'statusRegion')}</h3>
      <p data-testid="release-state">
        {releaseText(locale, 'statusState')}: {stateLabel}
      </p>
      {AUDIENCES.map((audience) => (
        <p key={audience} data-testid={`release-status-${audience}`}>
          {releaseText(locale, audience === 'clinician' ? 'statusClinician' : 'statusPatient')}:{' '}
          {releaseText(locale, visibilityKey(visibility(audience)))}
        </p>
      ))}
    </section>
  );
}

/** Props for the whole release screen. */
export interface ReleaseScreenProps {
  before: ReportRevision | null;
  after: ReportRevision;
  state: ReleaseState;
  releaseState?: ReleaseLifecycleState | undefined;
  patientVisibleNow?: boolean | undefined;
  withdrawal: WithdrawalDetail | null;
  locale: Locale;
  correction: CorrectionValues;
  currentRevisionId: string;
  correctedRevisionId: string;
  busy?: boolean | undefined;
  withdrawReason: string;
  correctionNotice: string | null;
  onCorrectionChange: (values: CorrectionValues) => void;
  onCorrectedRevisionIdChange: (revisionId: string) => void;
  onWithdrawReasonChange: (reason: string) => void;
  onCorrect: () => void;
  onWithdraw: () => void;
}

/** Compose the revision comparison, state-gated mutation forms, and authoritative release status. */
export function ReleaseScreen({
  before,
  after,
  state,
  releaseState,
  patientVisibleNow,
  withdrawal,
  locale,
  correction,
  currentRevisionId,
  correctedRevisionId,
  busy = false,
  withdrawReason,
  correctionNotice,
  onCorrectionChange,
  onCorrectedRevisionIdChange,
  onWithdrawReasonChange,
  onCorrect,
  onWithdraw,
}: ReleaseScreenProps) {
  const { tokens } = useTheme();
  const withdrawn = isWithdrawn(state);
  const allowCorrect = releaseState !== undefined ? canCorrectRelease(releaseState) : !withdrawn;
  const allowWithdraw = releaseState !== undefined ? canWithdrawRelease(releaseState) : !withdrawn;
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2>{releaseText(locale, 'title')}</h2>
      </header>
      {withdrawal !== null ? <WithdrawnNotice detail={withdrawal} locale={locale} /> : null}
      {before ? <SideBySideComparison before={before} after={after} locale={locale} /> : null}
      {allowCorrect ? (
        <CorrectionForm
          values={correction}
          currentRevisionId={currentRevisionId}
          correctedRevisionId={correctedRevisionId}
          locale={locale}
          disabled={busy}
          onChange={onCorrectionChange}
          onCorrectedRevisionIdChange={onCorrectedRevisionIdChange}
          onSubmit={onCorrect}
        />
      ) : null}
      {allowWithdraw ? (
        <WithdrawPanel
          reason={withdrawReason}
          locale={locale}
          disabled={busy}
          onReasonChange={onWithdrawReasonChange}
          onSubmit={onWithdraw}
        />
      ) : null}
      <ReleaseStatusPanel
        state={state}
        releaseState={releaseState}
        patientVisibleNow={patientVisibleNow}
        locale={locale}
      />
      {correctionNotice !== null ? (
        <p role="status" data-testid="correction-status">
          {correctionNotice}
        </p>
      ) : null}
    </div>
  );
}
