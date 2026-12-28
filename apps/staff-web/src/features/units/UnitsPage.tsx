import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useBreakpoint } from '../../theme/useBreakpoint';
import { useSession } from '../../components/SessionContext';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import type { StateViewActions } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { approveServiceProfile, getUnitAdminData, publishServiceProfile } from './api';
import {
  initialPublishDraft,
  isUnitAdminEmpty,
  validateApprovalNote,
  validatePublishDraft,
} from './domain';
import type { PublishProfileDraft, UnitAdminData } from './domain';
import { unitsText } from './messages';
import { UnitsScreen } from './UnitsScreen';

/** Synthetic placeholder until a real unit directory is published. */
const DEFAULT_UNIT_ID = 'synthetic-unit-001';

/** Props for the care-unit administration page. */
export interface UnitsPageProps {
  /** Care unit to administer; defaults to a synthetic placeholder. */
  unitId?: string;
}

/** Normalise an unexpected rejection to a typed transport failure. */
function asTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

function publishErrorKey(reason: 'missing-time-zone' | 'missing-windows' | 'invalid-response-target' | 'missing-queue-owner' | 'missing-escalation' | 'missing-urgent-channel' | 'missing-downtime-channel' | 'missing-effective-from') {
  const map = {
    'missing-time-zone': 'missingTimeZone',
    'missing-windows': 'missingWindows',
    'invalid-response-target': 'invalidResponseTarget',
    'missing-queue-owner': 'missingQueueOwner',
    'missing-escalation': 'missingEscalation',
    'missing-urgent-channel': 'missingUrgentChannel',
    'missing-downtime-channel': 'missingDowntimeChannel',
    'missing-effective-from': 'missingEffectiveFrom',
  } as const;
  return map[reason];
}

function formatDraftCopy(draft: PublishProfileDraft): string {
  return [
    `timeZone=${draft.timeZone}`,
    `windows=${draft.windowsText}`,
    `responseTargetMinutes=${draft.responseTargetMinutes}`,
    `queueOwner=${draft.queueOwner}`,
    `backupCoverage=${draft.backupCoverageText}`,
    `escalationChannel=${draft.escalationChannel}`,
    `urgentChannel=${draft.urgentChannel}`,
    `downtimeChannel=${draft.downtimeChannel}`,
    `topics=${draft.topicsText}`,
    `urgentInstructions=${draft.urgentInstructionsText}`,
    `effectiveFrom=${draft.effectiveFrom}`,
    `expectedVersion=${draft.expectedVersion ?? ''}`,
  ].join('\n');
}

/**
 * Tenant-scoped care-unit administration page (MSG-06, WEB-09).
 * Loads profile history, availability and supervisor snapshot; dispatches
 * publish/approve commands while keeping the typed draft on command failures.
 */
export function UnitsPage({ unitId = DEFAULT_UNIT_ID }: UnitsPageProps) {
  const organizationId = useActiveOrganization();
  // Tenant switch remounts the content, clearing drafts and command state.
  return <UnitsPageContent key={organizationId} organizationId={organizationId} unitId={unitId} />;
}

interface UnitsPageContentProps {
  organizationId: string;
  unitId: string;
}

function UnitsPageContent({ organizationId, unitId }: UnitsPageContentProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const breakpoint = useBreakpoint();
  const session = useSession();
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [statusMessage, setStatusMessage] = useState('');
  const [draft, setDraft] = useState<PublishProfileDraft>(() => initialPublishDraft(undefined, null));
  const [draftDirty, setDraftDirty] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [approvalError, setApprovalError] = useState<string | undefined>(undefined);
  const [publishError, setPublishError] = useState<string | undefined>(undefined);
  const [copiedNotice, setCopiedNotice] = useState('');
  const load = useCallback((signal: AbortSignal) => getUnitAdminData(unitId, organizationId, signal), [unitId, organizationId]);
  const result = useApi<UnitAdminData>(load, useMemo(() => [unitId], [unitId]));
  const { reload } = result;
  const effectiveDraft = useMemo(() => {
    if (draftDirty || result.status !== 'ready' || draft.expectedVersion !== null) { return draft; }
    const latest = result.data.history.versions[result.data.history.versions.length - 1];
    return initialPublishDraft(latest, latest?.version ?? 0);
  }, [draft, draftDirty, result]);
  function updateDraft(next: PublishProfileDraft): void { setDraft(next); setDraftDirty(true); setPublishError(undefined); }
  function updateApprovalNote(profileId: string, value: string): void { setApprovalNotes((current) => ({ ...current, [profileId]: value })); setApprovalError(undefined); }
  function resetCommandState(): void { setCommandError(undefined); setCopiedNotice(''); }
  function copyDraft(): void {
    const text = formatDraftCopy(effectiveDraft);
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (clipboard !== undefined) { void clipboard.writeText(text).then(() => { setCopiedNotice(unitsText(locale, 'copyDraft')); }, () => { setCopiedNotice(text); }); return; }
    setCopiedNotice(text);
  }
  async function handlePublish(): Promise<void> {
    const validation = validatePublishDraft(effectiveDraft);
    if (!validation.ok) { setPublishError(unitsText(locale, publishErrorKey(validation.reason))); return; }
    try {
      await publishServiceProfile(unitId, effectiveDraft, organizationId, crypto.randomUUID());
      setCommandError(undefined); setPublishError(undefined); setStatusMessage(unitsText(locale, 'publishSuccess')); setDraftDirty(false); reload();
    } catch (failure: unknown) { setStatusMessage(''); setCommandError(asTransportError(failure)); }
  }
  async function handleApprove(profileId: string, version: number): Promise<void> {
    const note = approvalNotes[profileId] ?? '';
    const validation = validateApprovalNote(note);
    if (!validation.ok) { setApprovalError(unitsText(locale, 'missingApprovalNote')); return; }
    try {
      await approveServiceProfile({ unitId, profileId, version, note, organizationId, idempotencyKey: crypto.randomUUID() });
      setCommandError(undefined); setApprovalError(undefined); setStatusMessage(unitsText(locale, 'approveSuccess')); reload();
    } catch (failure: unknown) { setStatusMessage(''); setCommandError(asTransportError(failure)); }
  }
  const label = unitsText(locale, 'unitsAdmin');
  const commandActions: StateViewActions = {
    onReload: () => { resetCommandState(); reload(); },
    onCopy: copyDraft,
    onCompare: copyDraft,
    onRetry: () => { resetCommandState(); reload(); },
    onSignIn: session.onSignIn,
  };
  let content: ReactNode;
  if (result.status === 'loading') { content = <LoadingState />; }
  else if (result.status === 'error') { content = StateView.forTransportError(result.error, { onReload: reload, onRetry: reload, onSignIn: session.onSignIn }); }
  else {
    const data = result.data;
    const showEmpty = isUnitAdminEmpty(data);
    const screen = (
      <UnitsScreen
        unitId={unitId} data={data} draft={effectiveDraft} publishError={publishError}
        approvalNotes={approvalNotes} approvalError={approvalError} statusMessage={statusMessage}
        commandError={commandError} commandActions={commandActions} copiedNotice={copiedNotice}
        onDraftChange={updateDraft} onApprovalNoteChange={updateApprovalNote}
        onPublish={() => { void handlePublish(); }}
        onApprove={(profileId, version) => { void handleApprove(profileId, version); }}
        onCopyDraft={copyDraft}
        onResetDraft={() => {
          const latest = data.history.versions[data.history.versions.length - 1];
          setDraft(initialPublishDraft(latest, latest?.version ?? 0));
          setDraftDirty(false); setPublishError(undefined);
        }}
      />
    );
    content = showEmpty ? <div style={{ display: 'grid', gap: tokens.spacing.lg }}><EmptyState />{screen}</div> : screen;
  }
  return <section className="page" data-breakpoint={breakpoint} aria-label={label}>{content}</section>;
}
