import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { useApi } from '../../api/useApi';
import type { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useRole } from '../../app/useRole';
import {
  asPrescriberTransportError,
  answerClarification,
  approveSubstitution,
  declineSubstitution,
  getClarificationThread,
  getSubstitutionProposal,
} from '../prescriberstatus/api';
import { ClarificationReply } from '../prescriberstatus/ClarificationReply';
import { PharmacyStatusTimeline } from '../prescriberstatus/PharmacyStatusTimeline';
import { SubstitutionReview } from '../prescriberstatus/SubstitutionReview';
import {
  syntheticStatus,
  syntheticPendingProposalView,
  syntheticOpenThreadView,
} from '../prescriberstatus/fixtures';
import type { AnswerDraft, DecisionDraft, ProposalViewResponse, ThreadViewResponse } from '../prescriberstatus/types';
import type { StatusViewResponse } from '../pharmacyinbox/types';
import { chartText } from './messages';

function err(error: TransportError | undefined): { error?: TransportError } {
  return error === undefined ? {} : { error };
}

/** Props for the routed chart Prescriptions workspace. */
export interface PrescriptionsWorkspacePanelProps {
  threadId?: string;
  proposalId?: string;
  status?: StatusViewResponse;
}

/**
 * Prescriptions workspace for the routed chart (RX-02, WEB-09). Loads the
 * clarification thread and substitution proposal on demand and mounts the
 * prescriber review components. Actions are rendered only for clinicians.
 */
export default function PrescriptionsWorkspacePanel({
  threadId = syntheticOpenThreadView.thread.id,
  proposalId = syntheticPendingProposalView.proposal.id,
  status = syntheticStatus,
}: PrescriptionsWorkspacePanelProps) {
  const organizationId = useActiveOrganization();
  const role = useRole();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [threadError, setThreadError] = useState<TransportError | undefined>(undefined);
  const [proposalError, setProposalError] = useState<TransportError | undefined>(undefined);
  const [thread, setThread] = useState<ThreadViewResponse | null>(null);
  const [proposal, setProposal] = useState<ProposalViewResponse | null>(null);
  const threadResult = useApi(
    () => getClarificationThread(threadId, organizationId),
    [threadId, organizationId],
  );
  const proposalResult = useApi(
    () => getSubstitutionProposal(proposalId, organizationId),
    [proposalId, organizationId],
  );
  const currentThread = thread ?? (threadResult.status === 'ready' ? threadResult.data : null);
  const currentProposal =
    proposal ?? (proposalResult.status === 'ready' ? proposalResult.data : null);

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <section
        aria-label={chartText(locale, 'prescriptions')}
        style={{ display: 'grid', gap: tokens.spacing.md }}
      >
        <h3>{chartText(locale, 'prescriptions')}</h3>
        <PharmacyStatusTimeline status={status} locale={locale} timeZone="UTC" />
        {currentThread !== null && role === 'clinician' ? (
          <ClarificationReply
            thread={currentThread}
            locale={locale}
            timeZone="UTC"
            {...err(threadError)}
            onSend={(draft: AnswerDraft) => {
              void answerClarification(
                currentThread.thread.id,
                currentThread.thread.version,
                draft,
                organizationId,
              )
                .then((next) => {
                  setThread(next);
                  setThreadError(undefined);
                })
                .catch((error: unknown) => {
                  setThreadError(asPrescriberTransportError(error));
                });
            }}
          />
        ) : null}
        {currentProposal !== null && role === 'clinician' ? (
          <SubstitutionReview
            view={currentProposal}
            locale={locale}
            timeZone="UTC"
            {...err(proposalError)}
            onApprove={(draft: DecisionDraft) => {
              void approveSubstitution(
                currentProposal.proposal.id,
                currentProposal.proposal.version,
                draft,
                organizationId,
              )
                .then((next) => {
                  setProposal(next);
                  setProposalError(undefined);
                })
                .catch((error: unknown) => {
                  setProposalError(asPrescriberTransportError(error));
                });
            }}
            onDecline={(draft: DecisionDraft) => {
              void declineSubstitution(
                currentProposal.proposal.id,
                currentProposal.proposal.version,
                draft.note,
                organizationId,
              )
                .then((next) => {
                  setProposal(next);
                  setProposalError(undefined);
                })
                .catch((error: unknown) => {
                  setProposalError(asPrescriberTransportError(error));
                });
            }}
          />
        ) : null}
      </section>
    </div>
  );
}
