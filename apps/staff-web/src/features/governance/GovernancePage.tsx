/**
 * Governance page for emergency access review and messaging governance (IAM-06, MSG-07, OPS-07).
 *
 * Renders emergency access active requests and review queue, and provides audited
 * actions for grant/review/revoke and messaging/staff-message governance (retention,
 * legal holds, copy requests, exports). All data comes from the real API; errors are
 * surfaced through the shared transport state views with no PHI in messages.
 */
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { ApiPage } from '../../components/ApiPage';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { StateView } from '../../components/StateViews';
import type { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useBreakpoint } from '../../theme/useBreakpoint';
import { FieldErrorSummary } from '../admin/FieldErrorSummary';
import type { FieldErrorLink } from '../admin/FieldErrorSummary';
import {
  asGovernanceTransportError,
  createMessagingExport,
  createStaffMessageExport,
  getMessagingRetention,
  getMessagingGovernanceAudit,
  getStaffMessageAudit,
  getStaffMessageRetention,
  grantEmergencyAccess,
  listActiveEmergencyAccess,
  listEmergencyReviewQueue,
  placeMessagingLegalHold,
  placeStaffMessageLegalHold,
  readArray,
  readString,
  releaseMessagingLegalHold,
  releaseStaffMessageLegalHold,
  requestMessagingCopy,
  reviewEmergencyAccess,
  revokeEmergencyAccess,
  searchStaffMessageGovernance,
  viewId,
} from './api';
import type { GovernanceView } from './api';
import { governanceMessage, governanceText } from './messages';
import type { GovernanceMessageKey } from './messages';

/** Combined emergency-access payload loaded for the page. */
export interface EmergencyAccessData {
  active: GovernanceView;
  queue: GovernanceView;
}

/** Load active emergency access and the review queue together. */
export async function loadEmergencyAccess(organizationId: string): Promise<EmergencyAccessData> {
  const [active, queue] = await Promise.all([
    listActiveEmergencyAccess(organizationId),
    listEmergencyReviewQueue(organizationId),
  ]);
  return { active, queue };
}

/** Extract display rows from an unknown projection (items/requests/events array or the object itself). */
export function extractRows(view: GovernanceView): GovernanceView[] {
  for (const key of ['items', 'requests', 'events', 'results', 'holds', 'exports']) {
    const rows = readArray(view, key);
    if (rows.length > 0) {
      return rows;
    }
  }
  return [];
}

/** True when a view has no display rows and no meaningful scalar fields. */
export function isEmptyView(view: GovernanceView): boolean {
  if (extractRows(view).length > 0) {
    return false;
  }
  const values = Object.values(view);
  if (values.length === 0) {
    return true;
  }
  return values.every((v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0));
}

/** Compact safe detail string for an unknown projection row. */
export function summarizeView(view: GovernanceView): string {
  const parts: string[] = [];
  for (const key of ['id', 'requestId', 'subject', 'actor', 'status', 'reason', 'scope', 'timeLimit', 'requestedAt', 'reviewer', 'resourceId', 'conversationId', 'outcome', 'action', 'holdId', 'exportId']) {
    const value = readString(view, key);
    if (value !== undefined && value !== '') {
      parts.push(`${key}=${value}`);
    }
  }
  if (parts.length > 0) {
    return parts.join(' | ');
  }
  const entries = Object.entries(view)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    .slice(0, 4)
    .map(([k, v]) => `${k}=${String(v)}`);
  return entries.join(' | ');
}

interface ActionState {
  status: 'idle' | 'running' | 'success' | 'error';
  message?: string;
  error?: TransportError;
}

/** Return an error prop only when present (exactOptionalPropertyTypes safe). */
type ErrProp = { error: string } | Record<string, never>;

function errProp(errors: FieldErrorLink[], id: string): ErrProp {
  const message = errors.find((e) => e.id === id)?.message;
  return message !== undefined && message !== '' ? { error: message } : {};
}

const IDLE: ActionState = { status: 'idle' };

function successState(message: string): ActionState {
  return { status: 'success', message };
}

function errorState(error: TransportError): ActionState {
  return { status: 'error', error };
}

interface ConfirmActionProps {
  label: string;
  confirmLabel: string;
  cancelLabel: string;
  detail: string;
  warning?: string;
  onConfirm: () => void;
  disabled?: boolean;
}

/** Small confirmation block for audited actions. */
function ConfirmAction({ label, confirmLabel, cancelLabel, detail, warning, onConfirm, disabled }: ConfirmActionProps) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)} disabled={disabled === true}>
        {label}
      </Button>
    );
  }
  return (
    <div className="stack" data-part="confirm">
      <p>{detail}</p>
      {warning !== undefined && warning !== '' ? <p role="note">{warning}</p> : null}
      <div className="cluster">
        <Button
          onClick={() => {
            setOpen(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

interface RowListProps {
  label: string;
  rows: GovernanceView[];
  emptyLabel: string;
  renderAction: (row: GovernanceView) => ReactNode;
}

/** Renders a list of unknown projection rows safely. */
function RowList({ label, rows, emptyLabel, renderAction }: RowListProps) {
  if (rows.length === 0) {
    return <p role="status">{emptyLabel}</p>;
  }
  return (
    <ul aria-label={label} className="stack">
      {rows.map((row, index) => {
        const id = viewId(row);
        const key = id === '' ? `${label}-${index}` : `${label}-${id}-${index}`;
        return (
          <li key={key} className="stack">
            <span>{summarizeView(row)}</span>
            {renderAction(row)}
          </li>
        );
      })}
    </ul>
  );
}

interface GovernanceContentProps {
  organizationId: string;
}

function useAction(refresh: () => void) {
  const [action, setAction] = useState<ActionState>(IDLE);
  const runningRef = useRef(false);
  async function runAction(message: string, op: () => Promise<unknown>): Promise<void> {
    if (runningRef.current) {
      return;
    }
    runningRef.current = true;
    setAction({ status: 'running' });
    try {
      await op();
      setAction(successState(message));
      refresh();
    } catch (failure: unknown) {
      setAction(errorState(asGovernanceTransportError(failure)));
    } finally {
      runningRef.current = false;
    }
  }
  return { action, setAction, runAction };
}

function ActionFeedback({ action }: { action: ActionState }) {
  if (action.status === 'success' && action.message !== undefined && action.message !== '') {
    return <p role="status">{action.message}</p>;
  }
  if (action.status === 'error' && action.error) {
    return StateView.forTransportError(action.error);
  }
  return null;
}

function EmergencySection({ organizationId, refreshKey, runAction, running }: { organizationId: string; refreshKey: number; runAction: (message: string, op: () => Promise<unknown>) => Promise<void>; running: boolean }) {
  const { locale } = useI18n();
  const [grantSubject, setGrantSubject] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [grantScope, setGrantScope] = useState('');
  const [grantTimeLimit, setGrantTimeLimit] = useState('');
  const [grantErrors, setGrantErrors] = useState<FieldErrorLink[]>([]);

  function submitGrant(): void {
    const errors = [
      requiredField(grantSubject, 'grant-subject', 'subject', locale),
      requiredField(grantReason, 'grant-reason', 'reason', locale),
    ].filter((e): e is FieldErrorLink => e !== null);
    setGrantErrors(errors);
    if (errors.length > 0) {
      return;
    }
    void runAction(governanceText(locale, 'accessGranted'), () =>
      grantEmergencyAccess(organizationId, {
        subject: grantSubject.trim(),
        reason: grantReason.trim(),
        ...(grantScope.trim() === '' ? {} : { scope: grantScope.trim() }),
        ...(grantTimeLimit.trim() === '' ? {} : { timeLimit: grantTimeLimit.trim() }),
      }),
    );
  }

  function doReview(id: string): void {
    void runAction(governanceText(locale, 'accessReviewed'), () => reviewEmergencyAccess(id, organizationId, {}));
  }
  function doRevoke(id: string): void {
    void runAction(governanceText(locale, 'accessRevoked'), () => revokeEmergencyAccess(id, organizationId, {}));
  }

  const confirmLabel = governanceText(locale, 'confirm');
  const cancelLabel = governanceText(locale, 'cancel');
  const selfReviewWarning = governanceText(locale, 'selfReviewWarning');

  return (
    <section className="stack" aria-labelledby="emergency-access-heading">
      <h2 id="emergency-access-heading">{governanceText(locale, 'emergencyAccess')}</h2>
      <p role="note">{selfReviewWarning}</p>
      <ApiPage
        resource={{ label: governanceText(locale, 'emergencyAccess'), load: () => loadEmergencyAccess(organizationId), deps: [organizationId, refreshKey] }}
      >
        {(data) => {
          const activeRows = extractRows(data.active);
          const queueRows = extractRows(data.queue);
          return (
            <div className="stack">
              <section className="stack" aria-label={governanceText(locale, 'activeRequests')}>
                <h3>{governanceText(locale, 'activeRequests')}</h3>
                <RowList label={governanceText(locale, 'activeRequests')} rows={activeRows} emptyLabel={governanceText(locale, 'noActiveRequests')} renderAction={(row) => {
                  const id = viewId(row);
                  if (id.length === 0) { return null; }
                  return <div className="cluster"><ConfirmAction label={governanceText(locale, 'revoke')} confirmLabel={confirmLabel} cancelLabel={cancelLabel} detail={governanceMessage(locale, 'confirmRevokeDetail')} onConfirm={() => doRevoke(id)} disabled={running} /></div>;
                }} />
                {!isEmptyView(data.active) && activeRows.length === 0 ? <p data-testid="active-raw">{summarizeView(data.active)}</p> : null}
              </section>
              <section className="stack" aria-label={governanceText(locale, 'reviewQueue')}>
                <h3>{governanceText(locale, 'reviewQueue')}</h3>
                <RowList label={governanceText(locale, 'reviewQueue')} rows={queueRows} emptyLabel={governanceText(locale, 'noReviewQueue')} renderAction={(row) => {
                  const id = viewId(row);
                  if (id.length === 0) { return null; }
                  return <div className="cluster"><ConfirmAction label={governanceText(locale, 'review')} confirmLabel={confirmLabel} cancelLabel={cancelLabel} detail={governanceMessage(locale, 'confirmReviewDetail')} warning={selfReviewWarning} onConfirm={() => doReview(id)} disabled={running} /></div>;
                }} />
                {!isEmptyView(data.queue) && queueRows.length === 0 ? <p data-testid="queue-raw">{summarizeView(data.queue)}</p> : null}
              </section>
            </div>
          );
        }}
      </ApiPage>
      <section className="stack" aria-label={governanceText(locale, 'grantAccess')}>
        <h3>{governanceText(locale, 'grantAccess')}</h3>
        <FieldErrorSummary title={governanceText(locale, 'errorSummary')} errors={grantErrors} />
        <Form label={governanceText(locale, 'grantAccess')} submitLabel={governanceText(locale, 'requestAccess')} onSubmit={submitGrant}>
          <FormField id="grant-subject" label={governanceText(locale, 'subject')} value={grantSubject} onChange={setGrantSubject} {...errProp(grantErrors, 'grant-subject')} />
          <FormField id="grant-reason" label={governanceText(locale, 'reason')} value={grantReason} onChange={setGrantReason} {...errProp(grantErrors, 'grant-reason')} />
          <FormField id="grant-scope" label={governanceText(locale, 'scope')} value={grantScope} onChange={setGrantScope} />
          <FormField id="grant-time-limit" label={governanceText(locale, 'timeLimit')} value={grantTimeLimit} onChange={setGrantTimeLimit} />
        </Form>
      </section>
    </section>
  );
}
/** Build a required-field validation error. */
function requiredField(value: string, id: string, key: GovernanceMessageKey, locale: 'en' | 'ar'): FieldErrorLink | null {
  if (value.trim() !== '') {
    return null;
  }
  return { id, label: governanceText(locale, key), message: governanceText(locale, 'errorRequired') };
}

function MessagingSection({ organizationId, runAction, setAction }: { organizationId: string; runAction: (message: string, op: () => Promise<unknown>) => Promise<void>; setAction: (s: ActionState) => void }) {
  const { locale } = useI18n();
  const [msgResourceId, setMsgResourceId] = useState('');
  const [msgRetention, setMsgRetention] = useState<GovernanceView | null>(null);
  const [msgAudit, setMsgAudit] = useState<GovernanceView | null>(null);
  const [msgAuditResource, setMsgAuditResource] = useState('');
  const [msgHoldResource, setMsgHoldResource] = useState('');
  const [msgHoldReason, setMsgHoldReason] = useState('');
  const [msgReleaseId, setMsgReleaseId] = useState('');
  const [msgReleaseReason, setMsgReleaseReason] = useState('');
  const [msgCopyResource, setMsgCopyResource] = useState('');
  const [msgCopyReason, setMsgCopyReason] = useState('');
  const [msgExportResource, setMsgExportResource] = useState('');
  const [msgExportReason, setMsgExportReason] = useState('');
  const [msgErrors, setMsgErrors] = useState<FieldErrorLink[]>([]);

  function requireValue(value: string, id: string, key: GovernanceMessageKey): FieldErrorLink | null {
    return requiredField(value, id, key, locale);
  }
  function loadMsgRetention(): void {
    const err = requireValue(msgResourceId, 'msg-retention-resource', 'resourceId');
    setMsgErrors(err ? [err] : []);
    if (err) { return; }
    setAction({ status: 'running' });
    void getMessagingRetention(msgResourceId.trim(), organizationId).then((view) => { setMsgRetention(view); setAction(IDLE); }).catch((failure: unknown) => setAction(errorState(asGovernanceTransportError(failure))));
  }
  function loadMsgAudit(): void {
    setMsgErrors([]);
    setAction({ status: 'running' });
    void getMessagingGovernanceAudit(organizationId, msgAuditResource.trim() === '' ? undefined : msgAuditResource.trim()).then((view) => { setMsgAudit(view); setAction(IDLE); }).catch((failure: unknown) => setAction(errorState(asGovernanceTransportError(failure))));
  }
  function submitMsgHold(): void {
    const errors = [requireValue(msgHoldResource, 'msg-hold-resource', 'holdResource'), requireValue(msgHoldReason, 'msg-hold-reason', 'reason')].filter((e): e is FieldErrorLink => e !== null);
    setMsgErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'holdPlaced'), () => placeMessagingLegalHold(organizationId, { resourceId: msgHoldResource.trim(), reason: msgHoldReason.trim() }));
  }
  function submitMsgRelease(): void {
    const errors = [requireValue(msgReleaseId, 'msg-release-id', 'holdId'), requireValue(msgReleaseReason, 'msg-release-reason', 'releaseReason')].filter((e): e is FieldErrorLink => e !== null);
    setMsgErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'holdReleased'), () => releaseMessagingLegalHold(msgReleaseId.trim(), organizationId, {}, msgReleaseReason.trim()));
  }
  function submitMsgCopy(): void {
    const errors = [requireValue(msgCopyResource, 'msg-copy-resource', 'copyResource'), requireValue(msgCopyReason, 'msg-copy-reason', 'reason')].filter((e): e is FieldErrorLink => e !== null);
    setMsgErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'copyRequested'), () => requestMessagingCopy(organizationId, { resourceId: msgCopyResource.trim(), reason: msgCopyReason.trim() }));
  }
  function submitMsgExport(): void {
    const errors = [requireValue(msgExportResource, 'msg-export-resource', 'exportResource'), requireValue(msgExportReason, 'msg-export-reason', 'reason')].filter((e): e is FieldErrorLink => e !== null);
    setMsgErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'exportCreated'), () => createMessagingExport(organizationId, { resourceId: msgExportResource.trim(), reason: msgExportReason.trim() }));
  }

  return (
    <section className="stack" aria-labelledby="messaging-governance-heading">
      <h2 id="messaging-governance-heading">{governanceText(locale, 'messagingGovernance')}</h2>
      <FieldErrorSummary title={governanceText(locale, 'errorSummary')} errors={msgErrors} />
      <section className="stack" aria-label={governanceText(locale, 'retentionLookup')}>
        <h3>{governanceText(locale, 'retentionLookup')}</h3>
        <Form label={governanceText(locale, 'retentionLookup')} submitLabel={governanceText(locale, 'loadRetention')} onSubmit={loadMsgRetention}>
          <FormField id="msg-retention-resource" label={governanceText(locale, 'messagingResourceId')} value={msgResourceId} onChange={(v) => { setMsgResourceId(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-retention-resource')} />
        </Form>
        {msgRetention ? <p data-testid="msg-retention">{summarizeView(msgRetention).length > 0 ? summarizeView(msgRetention) : governanceText(locale, 'retentionState')}</p> : <p>{governanceText(locale, 'noRetention')}</p>}
      </section>
      <section className="stack" aria-label={governanceText(locale, 'legalHolds')}>
        <h3>{governanceText(locale, 'legalHolds')}</h3>
        <Form label={governanceText(locale, 'placeHold')} submitLabel={governanceText(locale, 'placeHold')} onSubmit={submitMsgHold}>
          <FormField id="msg-hold-resource" label={governanceText(locale, 'holdResource')} value={msgHoldResource} onChange={(v) => { setMsgHoldResource(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-hold-resource')} />
          <FormField id="msg-hold-reason" label={governanceText(locale, 'reason')} value={msgHoldReason} onChange={(v) => { setMsgHoldReason(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-hold-reason')} />
        </Form>
        <Form label={governanceText(locale, 'releaseHold')} submitLabel={governanceText(locale, 'releaseHold')} onSubmit={submitMsgRelease}>
          <FormField id="msg-release-id" label={governanceText(locale, 'holdId')} value={msgReleaseId} onChange={(v) => { setMsgReleaseId(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-release-id')} />
          <FormField id="msg-release-reason" label={governanceText(locale, 'releaseReason')} value={msgReleaseReason} onChange={(v) => { setMsgReleaseReason(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-release-reason')} />
        </Form>
      </section>
      <section className="stack" aria-label={governanceText(locale, 'copyRequests')}>
        <h3>{governanceText(locale, 'copyRequests')}</h3>
        <Form label={governanceText(locale, 'requestCopy')} submitLabel={governanceText(locale, 'requestCopy')} onSubmit={submitMsgCopy}>
          <FormField id="msg-copy-resource" label={governanceText(locale, 'copyResource')} value={msgCopyResource} onChange={(v) => { setMsgCopyResource(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-copy-resource')} />
          <FormField id="msg-copy-reason" label={governanceText(locale, 'reason')} value={msgCopyReason} onChange={(v) => { setMsgCopyReason(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-copy-reason')} />
        </Form>
      </section>
      <section className="stack" aria-label={governanceText(locale, 'exports')}>
        <h3>{governanceText(locale, 'exports')}</h3>
        <Form label={governanceText(locale, 'createExport')} submitLabel={governanceText(locale, 'createExport')} onSubmit={submitMsgExport}>
          <FormField id="msg-export-resource" label={governanceText(locale, 'exportResource')} value={msgExportResource} onChange={(v) => { setMsgExportResource(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-export-resource')} />
          <FormField id="msg-export-reason" label={governanceText(locale, 'reason')} value={msgExportReason} onChange={(v) => { setMsgExportReason(v); setMsgErrors([]); }} {...errProp(msgErrors, 'msg-export-reason')} />
        </Form>
      </section>
      <section className="stack" aria-label={governanceText(locale, 'auditResults')}>
        <h3>{governanceText(locale, 'auditResults')}</h3>
        <Form label={governanceText(locale, 'auditResults')} submitLabel={governanceText(locale, 'runAudit')} onSubmit={loadMsgAudit}>
          <FormField id="msg-audit-resource" label={governanceText(locale, 'auditResourceId')} value={msgAuditResource} onChange={(v) => { setMsgAuditResource(v); setMsgErrors([]); }} />
        </Form>
        {msgAudit ? (extractRows(msgAudit).length > 0 ? <RowList label={governanceText(locale, 'auditResults')} rows={extractRows(msgAudit)} emptyLabel={governanceText(locale, 'noAuditResults')} renderAction={() => null} /> : <p data-testid="msg-audit-result">{summarizeView(msgAudit).length > 0 ? summarizeView(msgAudit) : governanceText(locale, 'noAuditResults')}</p>) : <p>{governanceText(locale, 'noAuditResults')}</p>}
      </section>
    </section>
  );
}
function StaffSection({ organizationId, runAction, setAction }: { organizationId: string; runAction: (message: string, op: () => Promise<unknown>) => Promise<void>; setAction: (s: ActionState) => void }) {
  const { locale } = useI18n();
  const [staffConversationId, setStaffConversationId] = useState('');
  const [staffRetention, setStaffRetention] = useState<GovernanceView | null>(null);
  const [staffSearch, setStaffSearch] = useState<GovernanceView | null>(null);
  const [staffAudit, setStaffAudit] = useState<GovernanceView | null>(null);
  const [staffAuditResource, setStaffAuditResource] = useState('');
  const [staffHoldConversation, setStaffHoldConversation] = useState('');
  const [staffHoldReason, setStaffHoldReason] = useState('');
  const [staffReleaseId, setStaffReleaseId] = useState('');
  const [staffReleaseReason, setStaffReleaseReason] = useState('');
  const [staffExportConversation, setStaffExportConversation] = useState('');
  const [staffExportReason, setStaffExportReason] = useState('');
  const [staffErrors, setStaffErrors] = useState<FieldErrorLink[]>([]);
  const req = (value: string, id: string, key: GovernanceMessageKey): FieldErrorLink | null => requiredField(value, id, key, locale);

  function loadStaffRetention(): void {
    const err = req(staffConversationId, 'staff-retention-conversation', 'conversationId');
    setStaffErrors(err ? [err] : []);
    if (err) { return; }
    setAction({ status: 'running' });
    void getStaffMessageRetention(staffConversationId.trim(), organizationId).then((view) => { setStaffRetention(view); setAction(IDLE); }).catch((failure: unknown) => setAction(errorState(asGovernanceTransportError(failure))));
  }
  function runStaffSearch(): void {
    setStaffErrors([]);
    setAction({ status: 'running' });
    void searchStaffMessageGovernance(organizationId).then((view) => { setStaffSearch(view); setAction(IDLE); }).catch((failure: unknown) => setAction(errorState(asGovernanceTransportError(failure))));
  }
  function runStaffAudit(): void {
    setStaffErrors([]);
    setAction({ status: 'running' });
    void getStaffMessageAudit(organizationId, staffAuditResource.trim() === '' ? undefined : staffAuditResource.trim()).then((view) => { setStaffAudit(view); setAction(IDLE); }).catch((failure: unknown) => setAction(errorState(asGovernanceTransportError(failure))));
  }
  function submitStaffHold(): void {
    const errors = [req(staffHoldConversation, 'staff-hold-conversation', 'conversationId'), req(staffHoldReason, 'staff-hold-reason', 'reason')].filter((e): e is FieldErrorLink => e !== null);
    setStaffErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'holdPlaced'), () => placeStaffMessageLegalHold(organizationId, { conversationId: staffHoldConversation.trim(), reason: staffHoldReason.trim() }));
  }
  function submitStaffRelease(): void {
    const errors = [req(staffReleaseId, 'staff-release-id', 'holdId'), req(staffReleaseReason, 'staff-release-reason', 'releaseReason')].filter((e): e is FieldErrorLink => e !== null);
    setStaffErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'holdReleased'), () => releaseStaffMessageLegalHold(staffReleaseId.trim(), organizationId, {}, staffReleaseReason.trim()));
  }
  function submitStaffExport(): void {
    const errors = [req(staffExportConversation, 'staff-export-conversation', 'conversationId'), req(staffExportReason, 'staff-export-reason', 'reason')].filter((e): e is FieldErrorLink => e !== null);
    setStaffErrors(errors);
    if (errors.length > 0) { return; }
    void runAction(governanceText(locale, 'exportCreated'), () => createStaffMessageExport(organizationId, { conversationId: staffExportConversation.trim(), reason: staffExportReason.trim() }));
  }

  return (
    <section className="stack" aria-labelledby="staff-governance-heading">
      <h2 id="staff-governance-heading">{governanceText(locale, 'staffMessageGovernance')}</h2>
      <FieldErrorSummary title={governanceText(locale, 'errorSummary')} errors={staffErrors} />
      <section className="stack" aria-label={governanceText(locale, 'staffSearch')}>
        <h3>{governanceText(locale, 'staffSearch')}</h3>
        <div className="cluster"><Button variant="secondary" onClick={runStaffSearch}>{governanceText(locale, 'runSearch')}</Button></div>
        {staffSearch ? (extractRows(staffSearch).length > 0 ? <RowList label={governanceText(locale, 'searchResults')} rows={extractRows(staffSearch)} emptyLabel={governanceText(locale, 'noSearchResults')} renderAction={() => null} /> : <p data-testid="staff-search-result">{summarizeView(staffSearch).length > 0 ? summarizeView(staffSearch) : governanceText(locale, 'noSearchResults')}</p>) : <p>{governanceText(locale, 'noSearchResults')}</p>}
      </section>
      <section className="stack" aria-label={governanceText(locale, 'staffAudit')}>
        <h3>{governanceText(locale, 'staffAudit')}</h3>
        <Form label={governanceText(locale, 'staffAudit')} submitLabel={governanceText(locale, 'runAudit')} onSubmit={runStaffAudit}>
          <FormField id="staff-audit-resource" label={governanceText(locale, 'auditResourceId')} value={staffAuditResource} onChange={(v) => { setStaffAuditResource(v); setStaffErrors([]); }} />
        </Form>
        {staffAudit ? (extractRows(staffAudit).length > 0 ? <RowList label={governanceText(locale, 'auditResults')} rows={extractRows(staffAudit)} emptyLabel={governanceText(locale, 'noAuditResults')} renderAction={() => null} /> : <p data-testid="staff-audit-result">{summarizeView(staffAudit).length > 0 ? summarizeView(staffAudit) : governanceText(locale, 'noAuditResults')}</p>) : <p>{governanceText(locale, 'noAuditResults')}</p>}
      </section>
      <section className="stack" aria-label={governanceText(locale, 'retentionLookup')}>
        <h3>{governanceText(locale, 'retentionLookup')}</h3>
        <Form label={governanceText(locale, 'retentionLookup')} submitLabel={governanceText(locale, 'loadRetention')} onSubmit={loadStaffRetention}>
          <FormField id="staff-retention-conversation" label={governanceText(locale, 'staffConversationId')} value={staffConversationId} onChange={(v) => { setStaffConversationId(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-retention-conversation')} />
        </Form>
        {staffRetention ? <p data-testid="staff-retention">{summarizeView(staffRetention).length > 0 ? summarizeView(staffRetention) : governanceText(locale, 'retentionState')}</p> : <p>{governanceText(locale, 'noRetention')}</p>}
      </section>
      <section className="stack" aria-label={governanceText(locale, 'legalHolds')}>
        <h3>{governanceText(locale, 'legalHolds')}</h3>
        <Form label={governanceText(locale, 'placeHold')} submitLabel={governanceText(locale, 'placeHold')} onSubmit={submitStaffHold}>
          <FormField id="staff-hold-conversation" label={governanceText(locale, 'staffConversationId')} value={staffHoldConversation} onChange={(v) => { setStaffHoldConversation(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-hold-conversation')} />
          <FormField id="staff-hold-reason" label={governanceText(locale, 'reason')} value={staffHoldReason} onChange={(v) => { setStaffHoldReason(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-hold-reason')} />
        </Form>
        <Form label={governanceText(locale, 'releaseHold')} submitLabel={governanceText(locale, 'releaseHold')} onSubmit={submitStaffRelease}>
          <FormField id="staff-release-id" label={governanceText(locale, 'holdId')} value={staffReleaseId} onChange={(v) => { setStaffReleaseId(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-release-id')} />
          <FormField id="staff-release-reason" label={governanceText(locale, 'releaseReason')} value={staffReleaseReason} onChange={(v) => { setStaffReleaseReason(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-release-reason')} />
        </Form>
      </section>
      <section className="stack" aria-label={governanceText(locale, 'exports')}>
        <h3>{governanceText(locale, 'exports')}</h3>
        <Form label={governanceText(locale, 'createExport')} submitLabel={governanceText(locale, 'createExport')} onSubmit={submitStaffExport}>
          <FormField id="staff-export-conversation" label={governanceText(locale, 'staffConversationId')} value={staffExportConversation} onChange={(v) => { setStaffExportConversation(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-export-conversation')} />
          <FormField id="staff-export-reason" label={governanceText(locale, 'reason')} value={staffExportReason} onChange={(v) => { setStaffExportReason(v); setStaffErrors([]); }} {...errProp(staffErrors, 'staff-export-reason')} />
        </Form>
      </section>
    </section>
  );
}

/** Tenant-keyed governance content. */
function GovernanceContent({ organizationId }: GovernanceContentProps) {
  const { locale } = useI18n();
  const breakpoint = useBreakpoint();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => { setRefreshKey((k) => k + 1); }, []);
  const { action, setAction, runAction } = useAction(refresh);

  return (
    <div className="page" data-breakpoint={breakpoint} data-governance-page="root">
      <header className="stack">
        <h1>{governanceText(locale, 'pageTitle')}</h1>
        <p>{governanceText(locale, 'pageIntro')}</p>
      </header>
      <ActionFeedback action={action} />
      <EmergencySection organizationId={organizationId} refreshKey={refreshKey} runAction={runAction} running={action.status === 'running'} />
      <MessagingSection organizationId={organizationId} runAction={runAction} setAction={setAction} />
      <StaffSection organizationId={organizationId} runAction={runAction} setAction={setAction} />
      <div className="cluster">
        <Button variant="secondary" onClick={refresh}>{governanceText(locale, 'refresh')}</Button>
      </div>
    </div>
  );
}

/** Governance page entry point keyed by active organization. */
export function GovernancePage() {
  const organizationId = useActiveOrganization();
  return <GovernanceContent key={organizationId} organizationId={organizationId} />;
}
