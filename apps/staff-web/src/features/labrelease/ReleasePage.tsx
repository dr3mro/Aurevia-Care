/**
 * Laboratory report release route/page container.
 *
 * Loads a release projection from the API and wires state-gated correction and
 * withdrawal commands with WEB-09 resilience, cross-release isolation, and
 * localized error messages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { useSession } from '../../components/SessionContext';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { correctRelease, readRelease, withdrawRelease } from './api';
import type { ReleasedReportView } from './api';
import {
  normalizeReleaseState,
  type CorrectionValues,
  type ReleaseState,
  type ReportRevision,
  type WithdrawalDetail,
} from './domain';
import { releaseMessage, releaseText, type ReleaseMessageKey } from './labReleaseMessages';
import { ReleaseScreen } from './ReleaseScreen';

/** Props for the release page. */
export interface ReleasePageProps {
  /** Optional fixed id for tests; defaults to route param. */
  releaseId?: string | undefined;
  /** Actor label shown in notices (session subject when available). */
  actor?: string | undefined;
}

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

function errorKeyFor(err: TransportError): ReleaseMessageKey {
  if (err.kind === 'session-expired') {
    return 'sessionExpiredError';
  }
  if (err.kind === 'forbidden') {
    return 'forbiddenError';
  }
  if (err.kind === 'conflict' || err.kind === 'precondition-required') {
    return 'conflictError';
  }
  if (err.kind === 'invalid') {
    return 'invalidError';
  }
  return 'saveFailedError';
}

function mapDisplayState(view: ReleasedReportView): ReleaseState {
  const lifecycle = normalizeReleaseState(view.releaseState);
  if (lifecycle === 'WITHDRAWN') {
    return 'withdrawn';
  }
  if (
    lifecycle === 'CORRECTED' ||
    (view.correctionContext !== null && view.correctionContext !== '')
  ) {
    return 'corrected';
  }
  if (lifecycle === 'HELD') {
    return 'preliminary';
  }
  return 'final';
}

function toRevision(view: ReleasedReportView, version: number): ReportRevision {
  return {
    id: view.revisionId,
    accession: view.releaseId,
    version,
    state: mapDisplayState(view),
    observations: [
      {
        testId: 'revision',
        testName: 'Revision',
        value: view.revisionVersion,
        unit: '',
      },
    ],
  };
}

function toWithdrawal(view: ReleasedReportView, actor: string): WithdrawalDetail | null {
  if (normalizeReleaseState(view.releaseState) !== 'WITHDRAWN') {
    return null;
  }
  return {
    reason: view.withdrawalNotice ?? '',
    actor,
    recordedAt: view.effectiveFrom,
  };
}

/**
 * Ask before leaving while release edits or reasons are unsaved. The listener
 * is installed only when dirty and cleaned up on save or unmount.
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

/**
 * Load a real report release and wire correct/withdraw actions to the API.
 * Keyed by `${organizationId}:${releaseId}` so switching releases never leaks
 * prior patient or release state (WEB-09).
 */
export function ReleasePage({ releaseId: releaseIdProp, actor = '' }: ReleasePageProps) {
  const organizationId = useActiveOrganization();
  const { params } = useRoute();
  const releaseId = (releaseIdProp ?? params.id ?? '').trim();
  if (releaseId === '') {
    return <EmptyState />;
  }
  return (
    <ReleaseContent
      key={`${organizationId}:${releaseId}`}
      organizationId={organizationId}
      releaseId={releaseId}
      actor={actor}
    />
  );
}

function isReleaseDirty(
  correction: CorrectionValues,
  correctedRevisionId: string,
  withdrawReason: string,
): boolean {
  return (
    correction.changeSummary.trim() !== '' ||
    correction.reason.trim() !== '' ||
    correctedRevisionId.trim() !== '' ||
    withdrawReason.trim() !== ''
  );
}

function useReleaseAction(
  onFailure: (message: string) => void,
): {
  busy: boolean;
  run: (
    action: () => Promise<ReleasedReportView>,
    onSuccess: (updated: ReleasedReportView) => void,
  ) => Promise<void>;
} {
  const { locale } = useI18n();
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

  async function run(
    action: () => Promise<ReleasedReportView>,
    onSuccess: (updated: ReleasedReportView) => void,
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
        onFailure(releaseText(locale, errorKeyFor(err)));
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

function ReleaseContent({
  organizationId,
  releaseId,
  actor,
}: {
  organizationId: string;
  releaseId: string;
  actor: string;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const [correction, setCorrection] = useState<CorrectionValues>({ changeSummary: '', reason: '' });
  const [correctedRevisionId, setCorrectedRevisionId] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overrideView, setOverrideView] = useState<ReleasedReportView | null>(null);
  const reportedRef = useRef<TransportError | null>(null);
  const { busy, run } = useReleaseAction((message) => {
    setErrorMessage(message);
    setStatusMessage(null);
  });

  const result = useApi<ReleasedReportView>(
    (signal) => readRelease(releaseId, organizationId, signal),
    [releaseId],
  );

  const expiredError =
    result.status === 'error' && result.error.kind === 'session-expired' ? result.error : null;

  useEffect(() => {
    if (expiredError !== null && reportedRef.current !== expiredError) {
      reportedRef.current = expiredError;
      session.onSessionExpired();
    }
  }, [expiredError, session]);

  useUnsavedGuard(isReleaseDirty(correction, correctedRevisionId, withdrawReason));

  const view = overrideView ?? (result.status === 'ready' ? result.data : null);
  // No prior-revision observation payload is available from the release API; do
  // not fabricate a before/after diff.
  const before: ReportRevision | null = null;
  const after = useMemo(() => (view ? toRevision(view, view.revisionVersion) : null), [view]);
  const actorName = actor.trim() !== '' ? actor.trim() : '—';

  const handleCorrectionChange = useCallback((values: CorrectionValues) => {
    setCorrection(values);
    setStatusMessage(null);
  }, []);

  const handleCorrectedRevisionIdChange = useCallback((value: string) => {
    setCorrectedRevisionId(value);
    setStatusMessage(null);
  }, []);

  const handleWithdrawReasonChange = useCallback((value: string) => {
    setWithdrawReason(value);
    setStatusMessage(null);
  }, []);

  async function handleCorrect(current: ReleasedReportView): Promise<void> {
    const reason = correction.reason.trim();
    const summary = correction.changeSummary.trim();
    const fullReason = summary !== '' ? `${summary}\n${reason}` : reason;
    await run(
      () =>
        correctRelease(
          current.releaseId,
          {
            correctedRevisionId: correctedRevisionId.trim(),
            correctedRevisionVersion: current.revisionVersion + 1,
            reason: fullReason,
          },
          current.releaseVersion ?? 1,
          organizationId,
        ),
      (updated) => {
        setOverrideView(updated);
        setCorrection({ changeSummary: '', reason: '' });
        setCorrectedRevisionId('');
        setErrorMessage(null);
        setStatusMessage(
          releaseMessage(locale, 'correctedStatus', { subject: actorName, reason: fullReason }),
        );
      },
    );
  }

  async function handleWithdraw(current: ReleasedReportView): Promise<void> {
    await run(
      () =>
        withdrawRelease(
          current.releaseId,
          { reason: withdrawReason.trim() },
          current.releaseVersion ?? 1,
          organizationId,
        ),
      (updated) => {
        setOverrideView(updated);
        setWithdrawReason('');
        setErrorMessage(null);
        setStatusMessage(null);
      },
    );
  }

  if (result.status === 'loading') {
    return <LoadingState />;
  }
  if (result.status === 'error') {
    return StateView.forTransportError(result.error, {
      onRetry: result.reload,
      onSignIn: session.onSignIn,
    });
  }
  if (!view || !after) {
    return <EmptyState />;
  }

  return (
    <div>
      {errorMessage !== null ? (
        <p role="alert" data-testid="release-error">
          {errorMessage}
        </p>
      ) : null}
      <ReleaseScreen
        before={before}
        after={after}
        state={mapDisplayState(view)}
        releaseState={normalizeReleaseState(view.releaseState)}
        patientVisibleNow={view.patientVisibleNow}
        withdrawal={toWithdrawal(view, actorName)}
        locale={locale}
        correction={correction}
        currentRevisionId={view.revisionId}
        correctedRevisionId={correctedRevisionId}
        busy={busy}
        withdrawReason={withdrawReason}
        correctionNotice={statusMessage}
        onCorrectionChange={handleCorrectionChange}
        onCorrectedRevisionIdChange={handleCorrectedRevisionIdChange}
        onWithdrawReasonChange={handleWithdrawReasonChange}
        onCorrect={() => { void handleCorrect(view); }}
        onWithdraw={() => { void handleWithdraw(view); }}
      />
    </div>
  );
}
