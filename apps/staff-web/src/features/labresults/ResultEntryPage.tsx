/**
 * Laboratory result-entry route/page container.
 *
 * Loads a real report (or a freshly collected specimen when no report exists
 * yet) from the API and wires enter/verify/correct/enter-in-error/release
 * actions with fail-closed patient-safety checks and WEB-09 resilience.
 * Draft values are kept as strings so qualified values such as "<5" are never
 * coerced (LAB-02, WEB-09).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { useSession } from '../../components/SessionContext';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { authorizeRelease } from '../labrelease/api';
import {
  correctReport,
  enterReportInError,
  enterResults,
  readAccession,
  readReport,
  verifyReport,
} from './api';
import type { AccessionDetailResponse, ObservationInput, ReportView, ResultDecisionRequest } from './api';
import {
  draftValueForRow,
  parseQualifiedDraft,
  syncObservationKind,
  toResultReport,
  toWireQualifier,
  type ResultReport,
} from './domain';
import { labMessage, labText } from './labResultMessages';
import { InitialCaptureForm, ResultEntryScreen } from './ResultEntryScreen';

const DEFAULT_QUEUE = 'critical-queue';
const DEFAULT_ESCALATION = 'PHONE';

/** Props for the result-entry page. */
export interface ResultEntryPageProps {
  /** Subject of the signed-in user; empty means unknown (backend enforces). */
  currentUser?: string | undefined;
  /** Optional fixed id for tests; defaults to route param. */
  reportId?: string | undefined;
}

type LoadedState =
  | { mode: 'report'; report: ReportView; accession: AccessionDetailResponse }
  | { mode: 'initial'; accession: AccessionDetailResponse };

/** Normalize unknown failures to a typed transport error. */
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

/** Map a mutation transport failure to a distinct localized message. */
function errorMessageFor(locale: Locale, err: TransportError): string {
  if (err.kind === 'session-expired') {
    return labText(locale, 'sessionExpiredAction');
  }
  if (err.kind === 'forbidden') {
    return labText(locale, 'forbiddenAction');
  }
  if (err.kind === 'conflict' || err.kind === 'precondition-required') {
    return labText(locale, 'conflictDetail');
  }
  if (err.kind === 'invalid') {
    if (err.code === 'SELF_VERIFICATION') {
      return labText(locale, 'selfVerificationError');
    }
    if (err.code === 'PATIENT_ACCESSION_MISMATCH') {
      return labText(locale, 'patientMismatchError');
    }
    return labText(locale, 'invalidAction');
  }
  return labText(locale, 'saveFailed');
}

/**
 * Ask before leaving while edits or reasons are unsaved. The listener is
 * attached only when dirty and detached after save or unmount.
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

/** Build decision request payload from current report context. */
function decisionBody(
  report: ResultReport,
  accession: { accessionNo: string; accessionIssuer: string },
  reason: string | null,
): ResultDecisionRequest {
  return {
    patientId: report.patientId,
    accessionNo: accession.accessionNo,
    accessionIssuer: accession.accessionIssuer,
    expectedVersion: report.version,
    owner: report.enteredBy,
    queue: DEFAULT_QUEUE,
    reason,
  };
}

/** Convert a draft row back to an observation input with backend wire qualifier and synced kind. */
function toObservationInput(row: ResultReport['rows'][number], draft: string): ObservationInput {
  const numeric = row.kind !== 'text' && row.kind !== 'coded';
  const parsed = numeric ? parseQualifiedDraft(draft) : { qualifier: null, value: null };
  const wireQualifier = numeric ? toWireQualifier(parsed.qualifier) : null;
  const kind = numeric ? syncObservationKind(row.kind, wireQualifier) : row.kind;
  const textValue = row.kind === 'text' && draft.trim() !== '' ? draft : row.textValue;
  const codedValue = row.kind === 'coded' && draft.trim() !== '' ? draft : row.codedValue;
  return {
    code: row.id,
    kind,
    presence: row.presence === '' ? 'present' : row.presence,
    value: numeric ? parsed.value : null,
    qualifier: wireQualifier,
    unit: row.unit === '' ? null : row.unit,
    textValue,
    codedValue,
    method: row.method,
    instrument: row.instrument,
    referenceLow: null,
    referenceHigh: null,
    criticalLow: null,
    criticalHigh: null,
  };
}

/**
 * Load and manage one result report or initial specimen capture. Drafts are
 * local state and are never discarded by a failed action (WEB-09).
 */
export function ResultEntryPage({ currentUser = '', reportId: reportIdProp }: ResultEntryPageProps) {
  const organizationId = useActiveOrganization();
  const { params } = useRoute();
  const reportId = (reportIdProp ?? params.id ?? '').trim();
  if (reportId === '') {
    return <EmptyState />;
  }
  return (
    <ResultEntryLoader
      key={`${organizationId}:${reportId}`}
      organizationId={organizationId}
      currentUser={currentUser}
      reportId={reportId}
    />
  );
}

function ResultEntryLoader({
  organizationId,
  currentUser,
  reportId,
}: {
  organizationId: string;
  currentUser: string;
  reportId: string;
}) {
  const session = useSession();
  const [captured, setCaptured] = useState<LoadedState | null>(null);
  const reportedRef = useRef<TransportError | null>(null);

  const result = useApi<LoadedState>(
    async (signal) => {
      let report: ReportView;
      try {
        report = await readReport(reportId, organizationId, signal);
      } catch (failure: unknown) {
        const err = toTransportError(failure);
        if (err.kind === 'not-found' && !signal.aborted) {
          const accession = await readAccession(reportId, organizationId, signal);
          return { mode: 'initial', accession };
        }
        throw err;
      }
      const accession = await readAccession(report.specimenId, organizationId, signal);
      return { mode: 'report', report, accession };
    },
    [reportId],
  );

  const expiredError =
    result.status === 'error' && result.error.kind === 'session-expired' ? result.error : null;

  useEffect(() => {
    if (expiredError !== null && reportedRef.current !== expiredError) {
      reportedRef.current = expiredError;
      session.onSessionExpired();
    }
  }, [expiredError, session]);

  if (result.status === 'loading') {
    return <LoadingState />;
  }
  if (result.status === 'error') {
    return StateView.forTransportError(result.error, {
      onRetry: result.reload,
      onSignIn: session.onSignIn,
    });
  }
  const active = captured ?? result.data;
  if (active.mode === 'initial') {
    return (
      <InitialCaptureContent
        organizationId={organizationId}
        currentUser={currentUser}
        accession={active.accession}
        onCaptured={(report) =>
          setCaptured({ mode: 'report', report, accession: active.accession })
        }
      />
    );
  }
  return (
    <ResultEntryContent
      key={`${active.report.reportId}:${active.report.version}`}
      organizationId={organizationId}
      currentUser={currentUser}
      initialReport={active.report}
      accessionDetail={active.accession}
    />
  );
}

function useSingleFlightAction(
  locale: Locale,
  onFailure: (message: string) => void,
): {
  busy: boolean;
  run: <T>(action: () => Promise<T>, onSuccess: (value: T) => void) => Promise<void>;
} {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function run<T>(
    action: () => Promise<T>,
    onSuccess: (value: T) => void,
  ): Promise<void> {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    try {
      const updated = await action();
      if (mountedRef.current) {
        onSuccess(updated);
      }
    } catch (failure: unknown) {
      const err = toTransportError(failure);
      if (err.kind === 'session-expired') {
        session.onSessionExpired();
      }
      if (mountedRef.current) {
        onFailure(errorMessageFor(locale, err));
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  }

  return { busy, run };
}

function InitialCaptureContent({
  organizationId,
  currentUser,
  accession,
  onCaptured,
}: {
  organizationId: string;
  currentUser: string;
  accession: AccessionDetailResponse;
  onCaptured: (report: ReportView) => void;
}) {
  const { locale } = useI18n();
  const [code, setCode] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { busy, run } = useSingleFlightAction(locale, setErrorMessage);

  const dirty = code.trim() !== '' || value.trim() !== '' || unit.trim() !== '';
  useUnsavedGuard(dirty);

  if (accession.accession.state !== 'collected') {
    return (
      <p role="alert" data-testid="specimen-not-collected">
        {labText(locale, 'specimenNotCollectedError')}
      </p>
    );
  }

  async function handleSubmit(): Promise<void> {
    const trimmedCode = code.trim();
    const trimmedValue = value.trim();
    const trimmedUnit = unit.trim();
    const parsed = parseQualifiedDraft(trimmedValue);
    if (trimmedCode === '' || parsed.value === null || trimmedUnit === '') {
      setErrorMessage(labText(locale, 'initialCaptureRequiredError'));
      return;
    }
    const wireQualifier = toWireQualifier(parsed.qualifier);
    const acc = accession.accession;
    const owner = currentUser.trim() !== '' ? currentUser.trim() : acc.accessionIssuer;
    await run(
      () =>
        enterResults(
          acc.id,
          {
            patientId: acc.patientId,
            accessionNo: acc.accessionNo,
            accessionIssuer: acc.accessionIssuer,
            expectedVersion: acc.version,
            owner,
            queue: DEFAULT_QUEUE,
            dueAfter: null,
            escalation: DEFAULT_ESCALATION,
            observations: [
              {
                code: trimmedCode,
                kind: syncObservationKind('numeric', wireQualifier),
                presence: 'present',
                value: parsed.value,
                qualifier: wireQualifier,
                unit: trimmedUnit,
                textValue: null,
                codedValue: null,
                method: null,
                instrument: null,
                referenceLow: null,
                referenceHigh: null,
                criticalLow: null,
                criticalHigh: null,
              },
            ],
          },
          organizationId,
        ),
      onCaptured,
    );
  }

  return (
    <InitialCaptureForm
      accessionNo={accession.accession.accessionNo}
      locale={locale}
      code={code}
      value={value}
      unit={unit}
      busy={busy}
      errorMessage={errorMessage}
      onCodeChange={setCode}
      onValueChange={setValue}
      onUnitChange={setUnit}
      onSubmit={() => {
        void handleSubmit();
      }}
    />
  );
}

function ResultEntryContent({
  organizationId,
  currentUser,
  initialReport,
  accessionDetail,
}: {
  organizationId: string;
  currentUser: string;
  initialReport: ReportView;
  accessionDetail: AccessionDetailResponse;
}) {
  const { locale } = useI18n();
  const [reportView, setReportView] = useState<ReportView>(initialReport);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { busy, run } = useSingleFlightAction(locale, (message) => {
    setErrorMessage(message);
    setStatusMessage(null);
  });

  const dirty = Object.keys(edits).length > 0 || reason.trim() !== '';
  useUnsavedGuard(dirty);

  const report = useMemo(
    () => toResultReport(reportView, accessionDetail.accession.accessionNo),
    [reportView, accessionDetail.accession.accessionNo],
  );
  const mismatchBlocked = accessionDetail.accession.patientId !== reportView.patientId;
  const baseDrafts = useMemo(() => {
    const next: Record<string, string> = {};
    for (const row of report.rows) {
      next[row.id] = draftValueForRow(row);
    }
    return next;
  }, [report]);
  const drafts = { ...baseDrafts, ...edits };

  const handleValueChange = useCallback((rowId: string, value: string) => {
    setEdits((current) => ({ ...current, [rowId]: value }));
    setStatusMessage(null);
  }, []);

  const accession = {
    accessionNo: accessionDetail.accession.accessionNo,
    accessionIssuer: accessionDetail.accession.accessionIssuer,
  };

  function applyReportUpdate(updated: ReportView, message: string, clearReason: boolean): void {
    setReportView(updated);
    // Clear local edits so a post-success edit does not resurrect stale values.
    setEdits({});
    if (clearReason) {
      setReason('');
    }
    setErrorMessage(null);
    setStatusMessage(message);
  }

  async function handleSave(r: ResultReport): Promise<void> {
    const body = {
      patientId: r.patientId,
      accessionNo: accession.accessionNo,
      accessionIssuer: accession.accessionIssuer,
      expectedVersion: accessionDetail.accession.version,
      owner: r.enteredBy,
      queue: DEFAULT_QUEUE,
      dueAfter: null,
      escalation: DEFAULT_ESCALATION,
      observations: r.rows.map((row) => toObservationInput(row, edits[row.id] ?? draftValueForRow(row))),
    };
    await run(
      () => enterResults(r.specimenId, body, organizationId),
      (updated) => applyReportUpdate(updated, labText(locale, 'saveStatus'), false),
    );
  }

  async function handleVerify(r: ResultReport): Promise<void> {
    await run(
      () => verifyReport(r.id, decisionBody(r, accession, null), organizationId),
      (updated) =>
        applyReportUpdate(updated, labMessage(locale, 'verifiedStatus', { subject: updated.verifier ?? '—' }), false),
    );
  }

  async function handleDecision(r: ResultReport, kind: 'correct' | 'error'): Promise<void> {
    const trimmed = reason.trim();
    const body = decisionBody(r, accession, trimmed);
    if (kind === 'correct') {
      await run(
        () => correctReport(r.id, body, organizationId),
        (updated) => applyReportUpdate(updated, labText(locale, 'correctStatus'), true),
      );
      return;
    }
    await run(
      () => enterReportInError(r.id, body, organizationId),
      (updated) => applyReportUpdate(updated, labMessage(locale, 'enteredInErrorStatus', { reason: trimmed }), true),
    );
  }

  async function handleRelease(r: ResultReport): Promise<void> {
    await run(
      () =>
        authorizeRelease(
          {
            reportId: r.id,
            revisionId: `${r.id}:v${r.version}`,
            revisionVersion: r.version,
            patientId: r.patientId,
            policy: { policyVersion: 1, patientKind: 'IMMEDIATE', patientDelay: 'PT0S' },
          },
          organizationId,
        ),
      (released) => {
        setErrorMessage(null);
        setStatusMessage(labMessage(locale, 'releasedStatus', { state: released.releaseState }));
      },
    );
  }

  if (report.rows.length === 0) {
    return <EmptyState />;
  }

  return (
    <ResultEntryScreen
      report={report}
      drafts={drafts}
      verifier={currentUser}
      locale={locale}
      statusMessage={statusMessage}
      errorMessage={errorMessage}
      reason={reason}
      busy={busy}
      mismatchBlocked={mismatchBlocked}
      onValueChange={handleValueChange}
      onSave={() => { void handleSave(report); }}
      onVerify={() => { void handleVerify(report); }}
      onRelease={() => { void handleRelease(report); }}
      onReasonChange={setReason}
      onCorrect={() => { void handleDecision(report, 'correct'); }}
      onEnterInError={() => { void handleDecision(report, 'error'); }}
    />
  );
}
