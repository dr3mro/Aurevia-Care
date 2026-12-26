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
import { canAddAddendum, canPublish, checkStudyContext, isSigned } from './domain';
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
  onDraftChange: (draft: ReportDraft) => void;
  onPublish: () => void;
  onAddAddendum: (expectedVersion: number) => void;
  onAcknowledge: (version: number) => void;
  onOpenCriticalWorkflow: () => void;
}

type T = (key: RadreportMessageKey) => string;

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  const { tokens } = useTheme();
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <span>{value === '' ? '—' : value}</span>
    </div>
  );
}

function v(value: string | null | undefined): string {
  return value ?? '';
}

function currentFields(report: ImagingReport, t: T): { label: string; value: string }[] {
  const current = report.revisions[report.revisions.length - 1];
  return [
    { label: t('referrer'), value: report.referrer },
    { label: t('patientId'), value: v(report.patientId) },
    { label: t('studyInstanceUid'), value: v(current?.studyInstanceUid) },
    { label: t('technique'), value: v(current?.technique) },
    { label: t('comparison'), value: v(current?.comparison) },
    { label: t('findings'), value: v(current?.findings) },
    { label: t('impression'), value: v(current?.impression) },
    { label: t('followUp'), value: v(current?.followUp) },
    { label: t('attestation'), value: v(current?.attestation) },
    { label: t('signedAt'), value: v(current?.signedAt) },
    { label: t('templateVersion'), value: v(current?.templateVersion) },
    { label: t('signer'), value: v(current?.signer) },
  ];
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
            <ReadOnlyField key={field.label} label={field.label} value={field.value} />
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
          <thead><tr><th scope="col">{t('version')}</th><th scope="col">{t('kind')}</th><th scope="col">{t('signer')}</th><th scope="col">{t('signedAt')}</th><th scope="col">{t('impression')}</th></tr></thead>
          <tbody>
            {revisions.map((rev) => (
              <tr key={`${rev.orderId}:${rev.version}`}>
                <td>{rev.version}</td>
                <td>{rev.kind === 'INITIAL' ? t('initial') : t('addendum')}</td>
                <td>{rev.signer ?? ''}</td>
                <td>{rev.signedAt ?? ''}</td>
                <td>{rev.impression ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AddendaList({ addenda, onAcknowledge, t }: { addenda: readonly AddendumReceiptView[]; onAcknowledge: (v: number) => void; t: T }) {
  const { tokens } = useTheme();
  return (
    <section aria-label={t('addenda')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h3>{t('addenda')}</h3>
      {addenda.length === 0 ? <p>{t('noAddenda')}</p> : (
        <ul style={{ display: 'grid', gap: tokens.spacing.sm, paddingInlineStart: '1rem' }}>
          {addenda.map((item) => (
            <li key={`${item.orderId}:${item.version}`}>
              <span>{t('version')} {item.version} — {item.state === 'OPEN' ? t('openAddendum') : t('acknowledgedAddendum')}{item.overdue ? ` (${t('overdueAddendum')})` : ''}</span>
              <span> {t('notifiedAt')}: {item.notifiedAt}</span>
              {item.state === 'OPEN' ? <Button onClick={() => { onAcknowledge(item.version); }}>{t('acknowledge')} v{item.version}</Button> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftFields({ draft, onChange, showReason, t }: { draft: ReportDraft; onChange: (d: ReportDraft) => void; showReason: boolean; t: T }) {
  const set = <K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) => { onChange({ ...draft, [key]: value }); };
  function onReason(v: string): void { set('reason', v); }
  return (
    <>
      <FormField id="report-referrer" label={t('referrer')} value={draft.referrer} onChange={(v) => { set('referrer', v); }} />
      <FormField id="report-patient" label={t('patientId')} value={draft.patientId} onChange={(v) => { set('patientId', v); }} />
      <FormField id="report-study" label={t('studyInstanceUid')} value={draft.studyInstanceUid} onChange={(v) => { set('studyInstanceUid', v); }} />
      <FormField id="report-technique" label={t('technique')} value={draft.technique} onChange={(v) => { set('technique', v); }} />
      <FormField id="report-comparison" label={t('comparison')} value={draft.comparison} onChange={(v) => { set('comparison', v); }} />
      <FormField id="report-findings" label={t('findings')} value={draft.findings} onChange={(v) => { set('findings', v); }} />
      <FormField id="report-impression" label={t('impression')} value={draft.impression} onChange={(v) => { set('impression', v); }} />
      <FormField id="report-followup" label={t('followUp')} value={draft.followUp} onChange={(v) => { set('followUp', v); }} />
      <FormField id="report-attestation" label={t('attestation')} value={draft.attestation} onChange={(v) => { set('attestation', v); }} />
      <FormField id="report-signed-at" label={t('signedAt')} value={draft.signedAt} onChange={(v) => { set('signedAt', v); }} />
      <FormField id="report-template" label={t('templateVersion')} value={draft.templateVersion} onChange={(v) => { set('templateVersion', v); }} />
      {showReason ? <FormField id="report-reason" label={t('reason')} value={draft.reason} onChange={onReason} /> : null}
    </>
  );
}

/**
 * Compose the report view: current signed report (read-only when signed),
 * revision history, addenda, and publish/addendum form.
 */
export function RadReportScreen(props: RadReportScreenProps) {
  const { orderId, report, revisions, addenda, draft, onDraftChange, onPublish, onAddAddendum, onAcknowledge, onOpenCriticalWorkflow } = props;
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const t = (key: RadreportMessageKey) => radreportText(locale, key);

  const context = report === undefined ? undefined : { patientId: report.patientId, studyInstanceUid: report.revisions[report.revisions.length - 1]?.studyInstanceUid ?? null };
  const studyCheck = checkStudyContext(draft, context);
  const publishAllowed = canPublish(report, draft, context);
  const addendumAllowed = canAddAddendum(report, draft);
  const showReason = report !== undefined;

  return (
    <section aria-label={t('title')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <h2>{t('title')}</h2>
      <p>{t('syntheticNotice')}</p>
      <p><strong>{t('orderId')}:</strong> <span data-testid="report-order-id">{orderId}</span></p>
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <Button onClick={onOpenCriticalWorkflow}>{t('openCriticalWorkflow')}</Button>
        <span>{t('openCriticalWorkflowHint')}</span>
      </div>

      <CurrentReport report={report} t={t} />
      <RevisionHistory revisions={revisions} t={t} />
      <AddendaList addenda={addenda} onAcknowledge={onAcknowledge} t={t} />

      <section aria-label={report === undefined ? t('publishHeader') : t('addendumHeader')} style={{ display: 'grid', gap: tokens.spacing.md }}>
        <h3>{report === undefined ? t('publishHeader') : t('addendumHeader')}</h3>
        {!studyCheck.ok ? (
          <p role="alert" data-testid="study-context-error">
            {t('wrongStudyContext')} {!studyCheck.patientMatches ? t('wrongPatient') : ''} {!studyCheck.studyMatches ? t('wrongStudy') : ''}
          </p>
        ) : null}
        <DraftFields draft={draft} onChange={onDraftChange} showReason={showReason} t={t} />
        <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
          {report === undefined ? (
            <Button disabled={!publishAllowed} onClick={onPublish}>{t('publish')}</Button>
          ) : (
            <Button disabled={!addendumAllowed} onClick={() => { onAddAddendum(report.version); }}>{t('addAddendum')}</Button>
          )}
        </div>
      </section>
    </section>
  );
}
