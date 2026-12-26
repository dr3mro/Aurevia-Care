import { useCallback, useMemo, useState } from 'react';

import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { correctRelease, readRelease, withdrawRelease } from './api';
import type { ReleasedReportView } from './api';
import type { CorrectionValues, ReleaseState, ReportRevision, WithdrawalDetail } from './domain';
import { releaseMessage } from './labReleaseMessages';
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
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

function mapState(view: ReleasedReportView): ReleaseState {
  if (view.releaseState === 'WITHDRAWN') {
    return 'withdrawn';
  }
  if (view.correctionContext !== null && view.correctionContext !== '') {
    return 'corrected';
  }
  return 'final';
}

function toRevision(view: ReleasedReportView, version: number): ReportRevision {
  return {
    id: view.revisionId,
    accession: view.releaseId,
    version,
    state: mapState(view),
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
  if (view.releaseState !== 'WITHDRAWN') {
    return null;
  }
  return {
    reason: view.withdrawalNotice ?? '',
    actor,
    recordedAt: view.effectiveFrom,
  };
}

/**
 * Load a real report release and wire correct/withdraw actions to the API.
 * Drafts are kept on failure (WEB-09).
 */
export function ReleasePage({ releaseId: releaseIdProp, actor = '' }: ReleasePageProps) {
  const organizationId = useActiveOrganization();
  return <ReleaseContent key={organizationId} organizationId={organizationId} releaseIdProp={releaseIdProp} actor={actor} />;
}

function ReleaseContent({
  organizationId,
  releaseIdProp,
  actor,
}: {
  organizationId: string;
  releaseIdProp: string | undefined;
  actor: string;
}) {
  const { locale } = useI18n();
  const { params } = useRoute();
  const releaseId = releaseIdProp ?? params.id ?? '';
  const [correction, setCorrection] = useState<CorrectionValues>({ changeSummary: '', reason: '' });
  const [withdrawReason, setWithdrawReason] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overrideView, setOverrideView] = useState<ReleasedReportView | null>(null);

  const result = useApi<ReleasedReportView>(() => readRelease(releaseId, organizationId), [releaseId]);
  const view = overrideView ?? (result.status === 'ready' ? result.data : null);
  // No prior-revision observation payload is available from the release API; do
  // not fabricate a before/after diff.
  const before: ReportRevision | null = null;
  const after = useMemo(() => (view ? toRevision(view, view.revisionVersion) : null), [view]);
  const actorName = actor !== '' ? actor : 'system';

  const handleCorrectionChange = useCallback((values: CorrectionValues) => {
    setCorrection(values);
    setStatusMessage(null);
  }, []);

  const handleWithdrawReasonChange = useCallback((value: string) => {
    setWithdrawReason(value);
    setStatusMessage(null);
  }, []);

  function handleFailure(failure: unknown) {
    const err = toTransportError(failure);
    if (err.kind === 'conflict' || err.kind === 'precondition-required') {
      setErrorMessage('This release was changed by someone else. Your typed values are kept so you can review and try again.');
    } else {
      setErrorMessage('The release action could not be saved. Your typed values are still here.');
    }
    setStatusMessage(null);
  }

  async function handleCorrect(current: ReleasedReportView) {
    const reason = correction.reason.trim();
    const summary = correction.changeSummary.trim();
    const fullReason = summary !== '' ? `${summary}\n${reason}` : reason;
    try {
      const updated = await correctRelease(
        current.releaseId,
        { correctedRevisionId: current.revisionId, correctedRevisionVersion: current.revisionVersion + 1, reason: fullReason },
        current.revisionVersion,
        organizationId,
      );
      setOverrideView(updated);
      setErrorMessage(null);
      setStatusMessage(releaseMessage(locale, 'correctedStatus', { subject: actorName, reason: fullReason }));
    } catch (failure: unknown) {
      handleFailure(failure);
    }
  }

  async function handleWithdraw(current: ReleasedReportView) {
    const reason = withdrawReason.trim();
    try {
      const updated = await withdrawRelease(current.releaseId, { reason }, current.revisionVersion, organizationId);
      setOverrideView(updated);
      setErrorMessage(null);
      setStatusMessage(null);
    } catch (failure: unknown) {
      handleFailure(failure);
    }
  }

  if (result.status === 'loading') {
    return <LoadingState />;
  }
  if (result.status === 'error') {
    return StateView.forTransportError(result.error, { onRetry: result.reload });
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
        state={mapState(view)}
        withdrawal={toWithdrawal(view, actorName)}
        locale={locale}
        correction={correction}
        withdrawReason={withdrawReason}
        correctionNotice={statusMessage}
        onCorrectionChange={handleCorrectionChange}
        onWithdrawReasonChange={handleWithdrawReasonChange}
        onCorrect={() => {
          void handleCorrect(view);
        }}
        onWithdraw={() => {
          void handleWithdraw(view);
        }}
      />
    </div>
  );
}
