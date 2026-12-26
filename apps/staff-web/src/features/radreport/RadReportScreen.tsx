/**
 * Presentational structured imaging report screen (RAD-01, WEB-09).
 *
 * Renders the current signed report read-only, revision history, addenda with
 * open/overdue acknowledgment state, and a controlled compose form for publish or
 * addendum. The page owns data loading and commands; this component owns layout
 * and local draft editing only.
 */
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import type { AddendumReceiptView, ImagingReport, InterpretationRevision, ReportDraft } from './domain';
import {
  canAddAddendum,
  canPublish,
  checkStudyContext,
  currentRevision,
  hasCriticalFinding,
  hasText,
  isSigned,
  isValidIsoInstant,
} from './domain';
import { radreportText } from './labels';
import type { RadreportMessageKey } from './labels';

/** Props for the report screen. */
export interface RadReportScreenProps {
  orderId: string;
  report: ImagingReport | undefined;
  /** Revisions shown in history (may come from dedicated endpoint). */
  revisions: readonly InterpretationRevision[];
  /** Addenda for this order, with overdue flag projected. */
  addenda: readonly AddendumReceiptView[];
  draft: ReportDraft;
  /** True while a publish, addendum, or acknowledge command is in flight. */
  submitting?: boolean;
  onDraftChange: (draft: ReportDraft) => void;
  onPublish: () => void;
  onAddAddendum: (expectedVersion: number) => void;
  onAcknowledge: (version: number) => void;
  onOpenCriticalWorkflow: () => void;
}

type T = (key: RadreportMessageKey) => string;

function ReadOnlyField({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  const { tokens } = useTheme();
  const display = value === '' ? '—' : value;
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <span>{ltr && value !== '' ? <bdi dir="ltr">{display}</bdi> : display}</span>
    </div>
  );
}

function v(value: string | null | undefined): string {
  return value ?? '';
}

function currentFields(report: ImagingReport, t: T): { label: string; value: string; ltr?: boolean }[] {
  const current = currentRevision(report);
  return [
    { label: t('referrer'), value: report.referrer },
    { label: t('patientId'), value: v(report.patientId), ltr: true },
    { label: t('studyInstanceUid'), value: v(current?.studyInstanceUid), ltr: true },
    { label: t('technique'), value: v(current?.technique) },
    { label: t('comparison'), value: v(current?.comparison) },
    { label: t('findings'), value: v(current?.findings) },
    { label: t('impression'), value: v(current?.impression) },
    { label: t('followUp'), value: v(current?.followUp) },
    { label: t('attestation'), value: v(current?.attestation) },
    { label: t('signedAt'), value: v(current?.signedAt), ltr: true },
    { label: t('templateVersion'), value: v(current?.templateVersion), ltr: true },
    { label: t('signer'), value: v(current?.signer) },
  ];
}

function hasAnyCriticalFinding(report: ImagingReport | undefined, draft: ReportDraft): boolean {
  if (hasCriticalFinding(draft)) {
    return true;
  }
  const latest = report === undefined ? undefined : currentRevision(report);
  return (
    latest !== undefined &&
    hasCriticalFinding({ findings: latest.findings ?? '', impression: latest.impression ?? '' })
  );
}

function CurrentReport({ report, t }: { report: ImagingReport | undefined; t: T }) {
  const { tokens } = useTheme();
  const signed = isSigned(report);
  return (
    <section aria-label={t('currentReport')} style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h3>{t('currentReport')}</h3>
      {report === undefined ? <p>{t('reportNotPublished')}</p> : (
        <>
          <p role="status">{signed ? t('signedReadOnly') : t('notSigned')}</p>
          {currentFields(report, t).map((field) => (
            <ReadOnlyField key={field.label} label={field.label} value={field.value} ltr={field.ltr ?? false} />
          ))}
        </>
      )}
    </section>
  );
}

function RevisionHistory({ revisions, t }: { revisions: readonly InterpretationRevision[]; t: T }) {
  const { tokens } = useTheme();
  return (
    <section aria-label={t('revisionHistory')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h3>{t('revisionHistory')}</h3>
      {revisions.length === 0 ? <p>{t('noRevisions')}</p> : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <caption style={{ textAlign: 'start' }}>{t('revisionHistory')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('version')}</th>
              <th scope="col">{t('kind')}</th>
              <th scope="col">{t('signer')}</th>
              <th scope="col">{t('signedAt')}</th>
              <th scope="col">{t('impression')}</th>
            </tr>
          </thead>
          <tbody>
            {revisions.map((rev) => (
              <tr key={`${rev.orderId}:${rev.version}`}>
                <td><bdi dir="ltr">v{rev.version}</bdi></td>
                <td>{rev.kind === 'INITIAL' ? t('initial') : t('addendum')}</td>
                <td>{rev.signer ?? ''}</td>
                <td><bdi dir="ltr">{rev.signedAt ?? ''}</bdi></td>
                <td>{rev.impression ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AddendaList({
  addenda,
  submitting,
  onAcknowledge,
  t,
}: {
  addenda: readonly AddendumReceiptView[];
  submitting: boolean;
  onAcknowledge: (version: number) => void;
  t: T;
}) {
  const { tokens } = useTheme();
  return (
    <section aria-label={t('addenda')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h3>{t('addenda')}</h3>
      {addenda.length === 0 ? <p>{t('noAddenda')}</p> : (
        <ul style={{ display: 'grid', gap: tokens.spacing.sm, paddingInlineStart: '1rem' }}>
          {addenda.map((item) => (
            <li key={`${item.orderId}:${item.version}`}>
              <span>
                {t('version')} {item.version} —{' '}
                {item.state === 'OPEN' ? t('openAddendum') : t('acknowledgedAddendum')}
                {item.overdue ? ` (${t('overdueAddendum')})` : ''}
              </span>
              <span> {t('notifiedAt')}: <bdi dir="ltr">{item.notifiedAt}</bdi></span>
              {item.state === 'OPEN' ? (
                <Button disabled={submitting} onClick={() => { onAcknowledge(item.version); }}>
                  {t('acknowledge')} <bdi dir="ltr">v{item.version}</bdi>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftFields({
  draft,
  onChange,
  showReason,
  t,
}: {
  draft: ReportDraft;
  onChange: (d: ReportDraft) => void;
  showReason: boolean;
  t: T;
}) {
  const set = <K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) => {
    onChange({ ...draft, [key]: value });
  };
  const signedAtInvalid = hasText(draft.signedAt) && !isValidIsoInstant(draft.signedAt);
  const signedAtError = signedAtInvalid ? { error: t('invalidSignedAt') } : {};
  return (
    <>
      {showReason ? null : (
        <FormField id="report-referrer" label={t('referrer')} value={draft.referrer} onChange={(val) => { set('referrer', val); }} />
      )}
      <FormField id="report-patient" label={t('patientId')} value={draft.patientId} onChange={(val) => { set('patientId', val); }} />
      <FormField id="report-study" label={t('studyInstanceUid')} value={draft.studyInstanceUid} onChange={(val) => { set('studyInstanceUid', val); }} />
      <FormField id="report-technique" label={t('technique')} value={draft.technique} onChange={(val) => { set('technique', val); }} />
      <FormField id="report-comparison" label={t('comparison')} value={draft.comparison} onChange={(val) => { set('comparison', val); }} />
      <FormField id="report-findings" label={t('findings')} value={draft.findings} onChange={(val) => { set('findings', val); }} />
      <FormField id="report-impression" label={t('impression')} value={draft.impression} onChange={(val) => { set('impression', val); }} />
      <FormField id="report-followup" label={t('followUp')} value={draft.followUp} onChange={(val) => { set('followUp', val); }} />
      <FormField id="report-attestation" label={t('attestation')} value={draft.attestation} onChange={(val) => { set('attestation', val); }} />
      <FormField id="report-signed-at" label={t('signedAt')} value={draft.signedAt} onChange={(val) => { set('signedAt', val); }} {...signedAtError} />
      <FormField id="report-template" label={t('templateVersion')} value={draft.templateVersion} onChange={(val) => { set('templateVersion', val); }} />
      {showReason ? (
        <FormField id="report-reason" label={t('reason')} value={draft.reason} onChange={(val) => { set('reason', val); }} />
      ) : null}
    </>
  );
}

/** Build the study context from a loaded report, or undefined when none exists. */
function reportStudyContext(report: ImagingReport | undefined) {
  if (report === undefined) {
    return undefined;
  }
  return {
    patientId: report.patientId,
    studyInstanceUid: currentRevision(report)?.studyInstanceUid ?? null,
  };
}

function StudyContextAlert({
  check,
  t,
}: {
  check: ReturnType<typeof checkStudyContext>;
  t: T;
}) {
  if (check.ok) {
    return null;
  }
  return (
    <p role="alert" data-testid="study-context-error">
      {t('wrongStudyContext')} {check.patientMatches ? '' : t('wrongPatient')}{' '}
      {check.studyMatches ? '' : t('wrongStudy')}
    </p>
  );
}

/**
 * Compose the report view: current signed report (read-only when signed),
 * revision history, addenda, and publish/addendum form.
 */
export function RadReportScreen(props: RadReportScreenProps) {
  const {
    orderId,
    report,
    revisions,
    addenda,
    draft,
    submitting = false,
    onDraftChange,
    onPublish,
    onAddAddendum,
    onAcknowledge,
    onOpenCriticalWorkflow,
  } = props;
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const t = (key: RadreportMessageKey) => radreportText(locale, key);

  const context = reportStudyContext(report);
  const studyCheck = checkStudyContext(draft, context);
  const publishAllowed = canPublish(report, draft, context);
  const addendumAllowed = canAddAddendum(report, draft);
  const showReason = report !== undefined;
  const criticalCue = hasAnyCriticalFinding(report, draft);
  const formHeading = report === undefined ? t('publishHeader') : t('addendumHeader');

  return (
    <section aria-label={t('title')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <h2>{t('title')}</h2>
      <p>{t('syntheticNotice')}</p>
      <p><strong>{t('orderId')}:</strong> <span data-testid="report-order-id"><bdi dir="ltr">{orderId}</bdi></span></p>
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <Button onClick={onOpenCriticalWorkflow}>{t('openCriticalWorkflow')}</Button>
        <span>{t('openCriticalWorkflowHint')}</span>
      </div>
      {criticalCue ? (
        <p role="alert" data-testid="critical-finding-cue">{t('criticalFindingAlert')}</p>
      ) : null}

      <CurrentReport report={report} t={t} />
      <RevisionHistory revisions={revisions} t={t} />
      <AddendaList addenda={addenda} submitting={submitting} onAcknowledge={onAcknowledge} t={t} />

      <section aria-label={formHeading} style={{ display: 'grid', gap: tokens.spacing.md }}>
        <h3>{formHeading}</h3>
        <StudyContextAlert check={studyCheck} t={t} />
        <DraftFields draft={draft} onChange={onDraftChange} showReason={showReason} t={t} />
        <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
          {report === undefined ? (
            <Button disabled={submitting || !publishAllowed} onClick={onPublish}>{t('publish')}</Button>
          ) : (
            <Button disabled={submitting || !addendumAllowed} onClick={() => { onAddAddendum(report.version); }}>{t('addAddendum')}</Button>
          )}
        </div>
      </section>
    </section>
  );
}
