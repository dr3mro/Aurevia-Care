/**
 * Page container for the structured imaging report. Loads report/revisions and
 * referrer addenda for the routed order, dispatches publish/addendum/acknowledge
 * commands, and preserves typed drafts across conflicts/errors (WEB-09).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { navigate, useRoute } from '../../app/router';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import type { StateViewActions } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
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
import type { AddendumBody, AddendumReceiptWire, PublishBody } from './api';
import type { AddendumReceiptView, ImagingReport, InterpretationRevision, ReportDraft } from './domain';
import {
  currentRevision,
  draftFromRevision,
  emptyDraft,
  isDraftDirty,
  overdueVersionSet,
} from './domain';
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

type DraftView = 'none' | 'compare' | 'copy';

interface CommandState {
  error: TransportError | undefined;
  announcement: string;
  lastDraft: string;
  draftView: DraftView;
}

interface SeedState {
  organizationId: string;
  orderId: string;
  version: number | undefined;
  seeded: boolean;
}

const emptyCommandState: CommandState = {
  error: undefined,
  announcement: '',
  lastDraft: '',
  draftView: 'none',
};

const emptyLoadedReport: LoadedReport = {
  report: undefined,
  revisions: [],
  openAddenda: [],
  overdueAddenda: [],
  addendaLookupFailed: false,
};

/** Normalize unexpected rejection to a typed transport failure. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

/**
 * Ask before leaving while edits are unsaved. The listener is installed only
 * while the form is dirty, so a clean, saved, or reloaded form never blocks navigation.
 */
function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // Legacy browsers still require the returnValue assignment.
      Reflect.set(event, 'returnValue', '');
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

/** Load report data; a 404 report means "not published yet", not a hard error. */
async function loadReport(
  orderId: string,
  organizationId: string,
  signal: AbortSignal,
): Promise<LoadedReport> {
  const [reportResult, revisionsResult, openResult, overdueResult] = await Promise.all([
    getReport(orderId, organizationId, signal).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error: toTransportError(error) }),
    ),
    listRevisions(orderId, organizationId, signal).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error: toTransportError(error) }),
    ),
    listOpenAddenda(organizationId, signal).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: [] as AddendumReceiptWire[] }),
    ),
    listOverdueAddenda(organizationId, signal).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: [] as AddendumReceiptWire[] }),
    ),
  ]);

  const open = openResult.ok ? openResult.value : [];
  const overdue = overdueResult.ok ? overdueResult.value : [];
  const addendaLookupFailed = !openResult.ok || !overdueResult.ok;
  if (!reportResult.ok) {
    if (reportResult.error.kind === 'not-found') {
      return {
        report: undefined,
        revisions: [],
        openAddenda: open,
        overdueAddenda: overdue,
        addendaLookupFailed,
      };
    }
    throw reportResult.error;
  }
  const overdueSet = overdueVersionSet(
    overdue.map((r) => ({ orderId: r.orderId, version: r.version })),
    orderId,
  );
  const revisions = revisionsResult.ok
    ? revisionsResult.value.map(toRevision)
    : reportResult.value.revisions.map(toRevision);
  return {
    report: toReport(reportResult.value, overdueSet),
    revisions,
    openAddenda: open,
    overdueAddenda: overdue,
    addendaLookupFailed,
  };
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
  const overdueSet = overdueVersionSet(
    loaded.overdueAddenda.map((r) => ({ orderId: r.orderId, version: r.version })),
    orderId,
  );
  const marked = (loaded.report?.addenda ?? []).map((r) => ({
    ...r,
    overdue: overdueSet.has(r.version),
  }));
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

/** Build a trimmed publish request body. */
function buildPublishBody(orderId: string, draft: ReportDraft): PublishBody {
  return {
    orderId: orderId.trim(),
    referrer: draft.referrer.trim(),
    patientId: draft.patientId.trim(),
    studyInstanceUid: draft.studyInstanceUid.trim(),
    technique: draft.technique.trim(),
    comparison: draft.comparison.trim(),
    findings: draft.findings.trim(),
    impression: draft.impression.trim(),
    followUp: draft.followUp.trim(),
    attestation: draft.attestation.trim(),
    signedAt: draft.signedAt.trim(),
    templateVersion: draft.templateVersion.trim(),
  };
}

/** Build a trimmed addendum request body. */
function buildAddendumBody(expectedVersion: number, draft: ReportDraft): AddendumBody {
  return {
    expectedVersion,
    patientId: draft.patientId.trim(),
    studyInstanceUid: draft.studyInstanceUid.trim(),
    technique: draft.technique.trim(),
    comparison: draft.comparison.trim(),
    findings: draft.findings.trim(),
    impression: draft.impression.trim(),
    followUp: draft.followUp.trim(),
    attestation: draft.attestation.trim(),
    signedAt: draft.signedAt.trim(),
    templateVersion: draft.templateVersion.trim(),
    reason: draft.reason.trim(),
  };
}

/** Summarize the server's current revision for conflict comparison. */
function serverSummaryText(report: ImagingReport | undefined, locale: Locale): string {
  if (report === undefined) {
    return radreportText(locale, 'reportNotPublished');
  }
  const current = currentRevision(report);
  const impression = current?.impression ?? '';
  return `${radreportText(locale, 'version')} ${report.version} — ${radreportText(locale, 'impression')}: ${impression}`;
}

function DraftDisclosure({
  locale,
  draftView,
  value,
  serverSummary,
}: {
  locale: Locale;
  draftView: DraftView;
  value: string;
  serverSummary: string;
}) {
  const { tokens } = useTheme();
  const draftLabel = draftView === 'compare' ? 'compareDraft' : 'copyDraft';
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
      {draftView === 'compare' ? (
        <p data-testid="server-revision-summary">
          <strong>{radreportText(locale, 'currentReport')}:</strong> {serverSummary}
        </p>
      ) : null}
      <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
        {radreportText(locale, draftLabel)}
        <textarea
          data-testid="draft-disclosure"
          aria-label={radreportText(locale, draftLabel)}
          readOnly
          value={value}
          rows={4}
        />
      </label>
    </div>
  );
}

/** True when the active organization or order differs from the last rendered scope. */
function isDifferentScope(
  previous: { organizationId: string; orderId: string },
  next: { organizationId: string; orderId: string },
): boolean {
  return previous.organizationId !== next.organizationId || previous.orderId !== next.orderId;
}

/** True when freshly loaded report data should re-seed the draft and baseline. */
function shouldSeedDraft(
  seed: SeedState,
  organizationId: string,
  orderId: string,
  loaded: LoadedReport | undefined,
): loaded is LoadedReport {
  if (loaded === undefined) {
    return false;
  }
  const loadedVersion = loaded.report?.version;
  return (
    !seed.seeded ||
    seed.organizationId !== organizationId ||
    seed.orderId !== orderId ||
    seed.version !== loadedVersion
  );
}

function useRadReportPage() {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { params } = useRoute();
  const orderId = params.orderId ?? '';
  const [draft, setDraft] = useState<ReportDraft>(() => emptyDraft());
  const [baseline, setBaseline] = useState<ReportDraft>(() => emptyDraft());
  const [cmd, setCmd] = useState<CommandState>(emptyCommandState);
  const [submitting, setSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const scopeSeqRef = useRef(0);
  const nextTokenRef = useRef(0);
  const inFlightRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    scopeSeqRef.current += 1;
    inFlightRef.current = 0;
  }, [organizationId, orderId]);

  const result = useApi<LoadedReport>(
    (signal) =>
      orderId === ''
        ? Promise.resolve(emptyLoadedReport)
        : loadReport(orderId, organizationId, signal),
    [orderId, organizationId],
  );

  const [scope, setScope] = useState({ organizationId, orderId });
  const [seed, setSeed] = useState<SeedState>({
    organizationId,
    orderId,
    version: undefined,
    seeded: false,
  });

  if (isDifferentScope(scope, { organizationId, orderId })) {
    const fresh = emptyDraft();
    setScope({ organizationId, orderId });
    setSeed({ organizationId, orderId, version: undefined, seeded: false });
    setDraft(fresh);
    setBaseline(fresh);
    setCmd(emptyCommandState);
    setSubmitting(false);
  }

  const loaded = result.status === 'ready' ? result.data : undefined;
  if (shouldSeedDraft(seed, organizationId, orderId, loaded)) {
    const nextDraft = seededDraft(loaded);
    setSeed({ organizationId, orderId, version: loaded.report?.version, seeded: true });
    setDraft(nextDraft);
    setBaseline(nextDraft);
  }

  useUnsavedGuard(isDraftDirty(draft, baseline));

  const { reload } = result;
  function clearErrorAndReload(resetSeed: boolean): void {
    setCmd((s) => ({ ...s, error: undefined, draftView: 'none' }));
    if (resetSeed) {
      setSeed({ organizationId, orderId, version: undefined, seeded: false });
    }
    reload();
  }
  const actions: StateViewActions = {
    onRetry: () => { clearErrorAndReload(false); },
    onReload: () => { clearErrorAndReload(true); },
    onSignIn: () => { clearErrorAndReload(false); },
    onCompare: () => { setCmd((s) => ({ ...s, draftView: 'compare' })); },
    onCopy: () => { setCmd((s) => ({ ...s, draftView: 'copy' })); },
  };

  async function runCommand(
    command: () => Promise<unknown>,
    submittedDraft?: ReportDraft,
  ): Promise<void> {
    if (inFlightRef.current !== 0) {
      return;
    }
    const token = nextTokenRef.current + 1;
    nextTokenRef.current = token;
    inFlightRef.current = token;
    const seq = scopeSeqRef.current;
    const snapshot = draftText(orderId, draft);
    setSubmitting(true);
    setCmd((s) => ({ ...s, error: undefined, draftView: 'none', lastDraft: snapshot }));
    try {
      await command();
      if (mountedRef.current && scopeSeqRef.current === seq) {
        if (submittedDraft !== undefined) {
          setBaseline(submittedDraft);
        }
        setCmd({
          error: undefined,
          announcement: radreportText(locale, 'commandSent'),
          lastDraft: snapshot,
          draftView: 'none',
        });
        reload();
      }
    } catch (failure: unknown) {
      if (mountedRef.current && scopeSeqRef.current === seq) {
        setCmd((s) => ({ ...s, error: toTransportError(failure) }));
      }
    } finally {
      if (inFlightRef.current === token) {
        inFlightRef.current = 0;
      }
      if (mountedRef.current && scopeSeqRef.current === seq) {
        setSubmitting(false);
      }
    }
  }

  const scopedAddenda = useMemo(() => scopeAddenda(loaded, orderId), [loaded, orderId]);
  const addendaLookupFailed = loaded?.addendaLookupFailed ?? false;
  const serverSummary = serverSummaryText(loaded?.report, locale);
  return {
    locale,
    orderId,
    draft,
    setDraft,
    cmd,
    submitting,
    result,
    actions,
    scopedAddenda,
    addendaLookupFailed,
    serverSummary,
    runCommand,
    organizationId,
  };
}

/** Render the imaging report workflow for the route's order id. */
export function RadReportPage() {
  const { tokens } = useTheme();
  const s = useRadReportPage();
  const { locale, orderId, draft, setDraft, cmd, submitting, result, actions, scopedAddenda, addendaLookupFailed, serverSummary } = s;
  const ready = result.status === 'ready';

  function onPublish(): void {
    const submitted = draft;
    void s.runCommand(() => publishReport(buildPublishBody(orderId, submitted), s.organizationId), submitted);
  }
  function onAddAddendum(expectedVersion: number): void {
    const submitted = draft;
    void s.runCommand(
      () => addAddendum(orderId, buildAddendumBody(expectedVersion, submitted), s.organizationId),
      submitted,
    );
  }

  return (
    <div aria-busy={submitting} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <p role="status" data-testid="radreport-announcement">{cmd.announcement}</p>
      {cmd.error ? <div data-testid="radreport-command-error">{StateView.forTransportError(cmd.error, actions)}</div> : null}
      {addendaLookupFailed ? <p role="alert" data-testid="addenda-lookup-warning">{radreportText(locale, 'addendaLookupFailed')}</p> : null}
      {cmd.draftView !== 'none' ? (
        <DraftDisclosure locale={locale} draftView={cmd.draftView} value={cmd.lastDraft} serverSummary={serverSummary} />
      ) : null}
      {result.status === 'loading' ? <LoadingState /> : null}
      {result.status === 'error' ? StateView.forTransportError(result.error, actions) : null}
      {ready && orderId === '' ? <EmptyState /> : null}
      {ready && orderId !== '' ? (
        <RadReportScreen
          orderId={orderId}
          report={result.data.report}
          revisions={result.data.revisions}
          addenda={scopedAddenda}
          draft={draft}
          submitting={submitting}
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
