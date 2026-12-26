/**
 * Laboratory result-entry route/page container.
 *
 * Loads a real report (or accession context) from the API and wires
 * enter/verify/correct/enter-in-error actions. Draft values are kept as strings
 * so qualified values such as "<5" are never coerced (LAB-02, WEB-09).
 */
import { useCallback, useMemo, useState } from 'react';

import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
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
  toResultReport,
  type ResultReport,
} from './domain';
import { labMessage, labText } from './labResultMessages';
import { ResultEntryScreen } from './ResultEntryScreen';

/** Props for the result-entry page. */
export interface ResultEntryPageProps {
  /** Subject of the signed-in user; empty means unknown (backend enforces). */
  currentUser?: string | undefined;
  /** Optional fixed id for tests; defaults to route param. */
  reportId?: string | undefined;
}

/** Normalize unknown failures to a typed transport error. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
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
    queue: 'critical-queue',
    reason,
  };
}

/** Convert a draft row back to an observation input, preserving qualifier. */
function toObservationInput(row: ResultReport['rows'][number], draft: string): ObservationInput {
  const numeric = row.kind !== 'text' && row.kind !== 'coded';
  const parsed = numeric ? parseQualifiedDraft(draft) : { qualifier: null, value: null };
  const textValue = row.kind === 'text' && draft.trim() !== '' ? draft : row.textValue;
  const codedValue = row.kind === 'coded' && draft.trim() !== '' ? draft : row.codedValue;
  return {
    code: row.id,
    kind: row.kind,
    presence: row.presence === '' ? 'present' : row.presence,
    value: numeric ? parsed.value : null,
    qualifier: numeric ? parsed.qualifier : null,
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

interface LoadedData {
  report: ReportView;
  accession: AccessionDetailResponse | null;
}

/**
 * Load and manage one result report. Drafts are local state and are never
 * discarded by a failed action (WEB-09).
 */
export function ResultEntryPage({ currentUser = '', reportId: reportIdProp }: ResultEntryPageProps) {
  const organizationId = useActiveOrganization();
  return <ResultEntryContent key={organizationId} organizationId={organizationId} currentUser={currentUser} reportIdProp={reportIdProp} />;
}

function ResultEntryContent({
  organizationId,
  currentUser,
  reportIdProp,
}: {
  organizationId: string;
  currentUser: string;
  reportIdProp: string | undefined;
}) {
  const { locale } = useI18n();
  const { params } = useRoute();
  const reportId = reportIdProp ?? params.id ?? '';
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editsKey, setEditsKey] = useState('');
  const [reason, setReason] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overrideReport, setOverrideReport] = useState<ReportView | null>(null);

  const result = useApi<LoadedData>(
    async () => {
      const report = await readReport(reportId, organizationId);
      const accession = await readAccession(report.specimenId, organizationId);
      return { report, accession };
    },
    [reportId],
  );

  const reportView = overrideReport ?? (result.status === 'ready' ? result.data.report : null);
  const accession = result.status === 'ready' ? result.data.accession : null;

  const report = useMemo(() => {
    if (!reportView) {
      return null;
    }
    const label = accession?.accession.accessionNo ?? reportView.specimenId;
    return toResultReport(reportView, label);
  }, [reportView, accession]);

  const reportKey = report ? `${report.id}:${report.version}` : '';
  const baseDrafts = useMemo(() => {
    if (!report) {
      return {};
    }
    const next: Record<string, string> = {};
    for (const row of report.rows) {
      next[row.id] = draftValueForRow(row);
    }
    return next;
  }, [report]);
  const drafts = editsKey === reportKey ? { ...baseDrafts, ...edits } : baseDrafts;

  const handleValueChange = useCallback((rowId: string, value: string) => {
    setEdits((current) => ({ ...current, [rowId]: value }));
    setEditsKey(reportKey);
    setStatusMessage(null);
  }, [reportKey]);

  const handleReasonChange = useCallback((value: string) => {
    setReason(value);
  }, []);

  function accessionInfo(r: ResultReport): { accessionNo: string; accessionIssuer: string } {
    const acc = accession?.accession;
    return { accessionNo: acc?.accessionNo ?? r.accession, accessionIssuer: acc?.accessionIssuer ?? 'UNKNOWN' };
  }

  async function runAction(action: () => Promise<ReportView>, successMessage: string): Promise<void> {
    try {
      const updated = await action();
      setOverrideReport(updated);
      // Clear local edits so a post-success edit does not resurrect stale values
      // over the fresh server revision.
      setEdits({});
      setEditsKey('');
      setErrorMessage(null);
      setStatusMessage(successMessage);
    } catch (failure: unknown) {
      const err = toTransportError(failure);
      setErrorMessage(err.kind === 'conflict' || err.kind === 'precondition-required' ? labText(locale, 'conflictDetail') : labText(locale, 'saveFailed'));
      setStatusMessage(null);
    }
  }

  async function handleSave(r: ResultReport) {
    const body = {
      patientId: r.patientId, accessionNo: accessionInfo(r).accessionNo, accessionIssuer: accessionInfo(r).accessionIssuer,
      expectedVersion: r.version, owner: r.enteredBy, queue: 'critical-queue', dueAfter: null, escalation: null,
      observations: r.rows.map((row) => {
        const edited = editsKey === reportKey ? edits[row.id] : undefined;
        return toObservationInput(row, edited ?? draftValueForRow(row));
      }),
    };
    await runAction(() => enterResults(r.specimenId, body, organizationId), labText(locale, 'saveStatus'));
  }

  async function handleVerify(r: ResultReport) {
    const verifierLabel = currentUser.trim() !== '' ? currentUser : r.enteredBy;
    await runAction(() => verifyReport(r.id, decisionBody(r, accessionInfo(r), null), organizationId), labMessage(locale, 'verifiedStatus', { subject: verifierLabel }));
  }

  async function handleDecision(r: ResultReport, kind: 'correct' | 'error') {
    const trimmed = reason.trim();
    const body = decisionBody(r, accessionInfo(r), trimmed);
    if (kind === 'correct') {
      await runAction(() => correctReport(r.id, body, organizationId), labText(locale, 'correctStatus'));
      return;
    }
    await runAction(() => enterReportInError(r.id, body, organizationId), labMessage(locale, 'enteredInErrorStatus', { reason: trimmed }));
  }

  if (result.status === 'loading') {
    return <LoadingState />;
  }
  if (result.status === 'error') {
    return StateView.forTransportError(result.error, { onRetry: result.reload });
  }
  if (!report || report.rows.length === 0) {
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
      onValueChange={handleValueChange}
      onSave={() => {
        void handleSave(report);
      }}
      onVerify={() => {
        void handleVerify(report);
      }}
      onReasonChange={handleReasonChange}
      onCorrect={() => {
        void handleDecision(report, 'correct');
      }}
      onEnterInError={() => {
        void handleDecision(report, 'error');
      }}
    />
  );
}
