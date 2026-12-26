/**
 * Page container for the structured imaging report. Loads report/revisions and
 * referrer addenda for the routed order, dispatches publish/addendum/acknowledge
 * commands, and preserves typed drafts across conflicts/errors (WEB-09).
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { navigate, useRoute } from '../../app/router';
import {
  ConflictState,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  SessionExpiredState,
} from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import {
  acknowledgeAddendum,
  addAddendum,
  getReport,
  listOpenAddenda,
  listOverdueAddenda,
  listRevisions,
  publishReport,
  toAddendumReceipt,
  toReport,
  toRevision,
} from './api';
import type { AddendumReceiptWire } from './api';
import type { AddendumReceiptView, ImagingReport, InterpretationRevision, ReportDraft } from './domain';
import { currentRevision, draftFromRevision, emptyDraft, overdueVersionSet } from './domain';
import { radreportText } from './labels';
import { RadReportScreen } from './RadReportScreen';

interface LoadedReport {
  report: ImagingReport | undefined;
  revisions: InterpretationRevision[];
  openAddenda: AddendumReceiptWire[];
  overdueAddenda: AddendumReceiptWire[];
  /** True when open/overdue addenda lookup failed; report remains visible with warning. */
  addendaLookupFailed: boolean;
}

/** Normalize unexpected rejection to a typed transport failure. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

/** True when a missing report is the expected "not published yet" case. */
function isMissingReport(error: TransportError): boolean {
  return error.kind === 'not-found';
}

interface FailureActions {
  retry: () => void;
  compare: () => void;
  reload: () => void;
  copy: () => void;
}

/** Map a typed failure to its WEB-09 state view. */
function failureView(error: TransportError, actions: FailureActions): ReactNode {
  if (error.kind === 'session-expired') {
    return <SessionExpiredState onSignIn={actions.reload} />;
  }
  if (error.kind === 'forbidden') {
    return <ForbiddenState />;
  }
  if (error.kind === 'conflict' || error.kind === 'precondition-required') {
    return <ConflictState onCompare={actions.compare} onReload={actions.reload} onCopy={actions.copy} />;
  }
  return <ErrorState correlationId={error.correlationId} onRetry={actions.retry} />;
}

/** Load report data; a 404 report means "not published yet", not a hard error. */
async function loadReport(orderId: string, organizationId: string): Promise<LoadedReport> {
  const [reportResult, revisionsResult, openResult, overdueResult] = await Promise.all([
    getReport(orderId, organizationId).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error: toTransportError(error) }),
    ),
    listRevisions(orderId, organizationId).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error: toTransportError(error) }),
    ),
    listOpenAddenda(organizationId).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: [] as AddendumReceiptWire[] }),
    ),
    listOverdueAddenda(organizationId).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: [] as AddendumReceiptWire[] }),
    ),
  ]);

  const open = openResult.ok ? openResult.value : [];
  const overdue = overdueResult.ok ? overdueResult.value : [];
  const addendaLookupFailed = !openResult.ok || !overdueResult.ok;
  if (!reportResult.ok) {
    if (isMissingReport(reportResult.error)) {
      return { report: undefined, revisions: [], openAddenda: open, overdueAddenda: overdue, addendaLookupFailed };
    }
    throw reportResult.error;
  }
  const overdueSet = overdueVersionSet(overdue.map((r) => ({ orderId: r.orderId, version: r.version })), orderId);
  const revisions = revisionsResult.ok ? revisionsResult.value.map(toRevision) : reportResult.value.revisions.map(toRevision);
  return { report: toReport(reportResult.value, overdueSet), revisions, openAddenda: open, overdueAddenda: overdue, addendaLookupFailed };
}

/** Draft snapshot kept for conflict compare/copy without losing typed work. */
function draftText(orderId: string, draft: ReportDraft): string {
  return JSON.stringify({ orderId, ...draft });
}

/** Scope addenda to the routed order and mark overdue membership. */
function scopeAddenda(loaded: LoadedReport | undefined, orderId: string): AddendumReceiptView[] {
  if (!loaded) {
    return [];
  }
  const overdueSet = overdueVersionSet(loaded.overdueAddenda.map((r) => ({ orderId: r.orderId, version: r.version })), orderId);
  const marked = (loaded.report?.addenda ?? []).map((r) => ({ ...r, overdue: overdueSet.has(r.version) }));
  const seen = new Set(marked.map((r) => r.version));
  for (const receipt of loaded.openAddenda) {
    if (receipt.orderId === orderId && !seen.has(receipt.version)) {
      marked.push(toAddendumReceipt(receipt, overdueSet.has(receipt.version)));
    }
  }
  return marked;
}

/** Pick the draft to seed from a loaded report (current revision or empty). */
function seededDraft(loaded: LoadedReport): ReportDraft {
  if (!loaded.report) {
    return emptyDraft();
  }
  const current = currentRevision(loaded.report);
  return current ? draftFromRevision(current, loaded.report.referrer) : emptyDraft();
}

type DraftView = 'none' | 'compare' | 'copy';

interface CommandState {
  error: TransportError | undefined;
  announcement: string;
  lastDraft: string;
  draftView: DraftView;
}

const emptyCommandState: CommandState = { error: undefined, announcement: '', lastDraft: '', draftView: 'none' };

function useRadReportPage() {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { params } = useRoute();
  const orderId = params.orderId ?? '';
  const [draft, setDraft] = useState<ReportDraft>(() => emptyDraft());
  const [cmd, setCmd] = useState<CommandState>(emptyCommandState);

  const result = useApi<LoadedReport>(
    () =>
      orderId === ''
        ? Promise.resolve({ report: undefined, revisions: [], openAddenda: [], overdueAddenda: [], addendaLookupFailed: false })
        : loadReport(orderId, organizationId),
    [orderId, organizationId],
  );

  const [scope, setScope] = useState({ organizationId, orderId });
  if (scope.organizationId !== organizationId || scope.orderId !== orderId) {
    setScope({ organizationId, orderId });
    setDraft(emptyDraft());
    setCmd(emptyCommandState);
  }

  const loaded = result.status === 'ready' ? result.data : undefined;
  const loadedVersion = loaded?.report?.version;
  const [seed, setSeed] = useState<{ orderId: string; version: number | undefined }>({ orderId, version: undefined });
  if (loaded && (seed.orderId !== orderId || seed.version !== loadedVersion)) {
    setSeed({ orderId, version: loadedVersion });
    setDraft(seededDraft(loaded));
  }

  const { reload } = result;
  function reloadAndClear(): void {
    setCmd((s) => ({ ...s, error: undefined, draftView: 'none' }));
    reload();
  }
  const actions: FailureActions = {
    retry: reloadAndClear,
    reload: reloadAndClear,
    compare: () => {
      setCmd((s) => ({ ...s, draftView: 'compare' }));
    },
    copy: () => {
      setCmd((s) => ({ ...s, draftView: 'copy' }));
    },
  };

  async function runCommand(command: () => Promise<unknown>) {
    setCmd((s) => ({ ...s, error: undefined, draftView: 'none', lastDraft: draftText(orderId, draft) }));
    try {
      await command();
      setCmd({ error: undefined, announcement: radreportText(locale, 'commandSent'), lastDraft: draftText(orderId, draft), draftView: 'none' });
      reload();
    } catch (failure: unknown) {
      setCmd((s) => ({ ...s, error: toTransportError(failure) }));
    }
  }

  function publishBody() {
    return { orderId, referrer: draft.referrer, patientId: draft.patientId, studyInstanceUid: draft.studyInstanceUid, technique: draft.technique, comparison: draft.comparison, findings: draft.findings, impression: draft.impression, followUp: draft.followUp, attestation: draft.attestation, signedAt: draft.signedAt, templateVersion: draft.templateVersion };
  }
  function addendumBody(expectedVersion: number) {
    return { expectedVersion, patientId: draft.patientId, studyInstanceUid: draft.studyInstanceUid, technique: draft.technique, comparison: draft.comparison, findings: draft.findings, impression: draft.impression, followUp: draft.followUp, attestation: draft.attestation, signedAt: draft.signedAt, templateVersion: draft.templateVersion, reason: draft.reason };
  }

  const scopedAddenda = useMemo(() => scopeAddenda(loaded, orderId), [loaded, orderId]);
  const addendaLookupFailed = loaded?.addendaLookupFailed ?? false;
  return { locale, orderId, draft, setDraft, cmd, result, actions, scopedAddenda, addendaLookupFailed, publishBody, addendumBody, runCommand, organizationId };
}

function DraftDisclosure({ locale, draftView, value }: { locale: 'en' | 'ar'; draftView: DraftView; value: string }) {
  const { tokens } = useTheme();
  const draftLabel = draftView === 'compare' ? 'compareDraft' : 'copyDraft';
  return (
    <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
      {radreportText(locale, draftLabel)}
      <textarea data-testid="draft-disclosure" aria-label={radreportText(locale, draftLabel)} readOnly value={value} rows={4} />
    </label>
  );
}

/** Render the imaging report workflow for the route's order id. */
export function RadReportPage() {
  const { tokens } = useTheme();
  const s = useRadReportPage();
  const { locale, orderId, draft, setDraft, cmd, result, actions, scopedAddenda, addendaLookupFailed } = s;
  const ready = result.status === 'ready';

  function onPublish(): void {
    void s.runCommand(() => publishReport(s.publishBody(), s.organizationId));
  }
  function onAddAddendum(expectedVersion: number): void {
    void s.runCommand(() => addAddendum(orderId, s.addendumBody(expectedVersion), s.organizationId));
  }

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <p role="status" data-testid="radreport-announcement">{cmd.announcement}</p>
      {cmd.error ? <div data-testid="radreport-command-error">{failureView(cmd.error, actions)}</div> : null}
      {addendaLookupFailed ? <p role="alert" data-testid="addenda-lookup-warning">{radreportText(locale, 'addendaLookupFailed')}</p> : null}
      {cmd.draftView !== 'none' ? <DraftDisclosure locale={locale} draftView={cmd.draftView} value={cmd.lastDraft} /> : null}
      {result.status === 'loading' ? <LoadingState /> : null}
      {result.status === 'error' ? failureView(result.error, actions) : null}
      {ready && orderId === '' ? <EmptyState /> : null}
      {ready && orderId !== '' ? (
        <RadReportScreen
          orderId={orderId}
          report={result.data.report}
          revisions={result.data.revisions}
          addenda={scopedAddenda}
          draft={draft}
          onDraftChange={setDraft}
          onPublish={onPublish}
          onAddAddendum={onAddAddendum}
          onAcknowledge={(version) => { void s.runCommand(() => acknowledgeAddendum(orderId, version, s.organizationId)); }}
          onOpenCriticalWorkflow={() => { navigate('/results/critical'); }}
        />
      ) : null}
    </div>
  );
}
