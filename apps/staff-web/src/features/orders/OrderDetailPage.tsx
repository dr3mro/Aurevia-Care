import { useEffect, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import type { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import type { Role } from '../../app/navigation';
import { useRole } from '../../app/useRole';
import { useSession } from '../../components/SessionContext';
import { ConflictState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import {
  acceptOrder,
  asOrdersTransportError,
  clarifyOrder,
  getOrder,
  getOrderHistory,
  proposeChange,
  rejectOrder,
  requestCancellation,
  respondToCancellation,
  respondToChange,
  toOrderDetail,
  toTaskEvent,
} from './api';
import type { ExchangeEventWire, OrderWire } from './api';
import {
  availableActions,
  currentState,
  idempotencyKeyFor,
  isConflict,
  sha256Hex,
  validateReason,
  versionFor,
} from './domain';
import type { ActionKey, ActionKind, TextAction } from './domain';
import { ordersText } from './messages';
import { OrderDetailScreen } from './OrderDetailScreen';

/** One order and its append-only response history. */
interface DetailData { order: OrderWire; history: readonly ExchangeEventWire[] }


interface CommandBase { id: string; version: number; organizationId: string; idempotencyKey: string }

async function executeAction(next: ActionKind, base: CommandBase, payload: string, patientId: string): Promise<void> {
  if (next === 'accept') { await acceptOrder({ ...base, localPatientId: patientId }); }
  else if (next === 'reject') { await rejectOrder({ ...base, value: payload }); }
  else if (next === 'clarify') { await clarifyOrder({ ...base, value: payload }); }
  else if (next === 'propose-change') { await proposeChange({ ...base, changeSummary: payload, contentChecksum: await sha256Hex(payload) }); }
  else if (next === 'accept-change') { await respondToChange({ ...base, decision: 'accept', reason: undefined }); }
  else if (next === 'reject-change') { await respondToChange({ ...base, decision: 'reject', reason: payload }); }
  else if (next === 'request-cancellation') { await requestCancellation({ ...base, value: payload }); }
  else if (next === 'confirm-cancellation') { await respondToCancellation({ ...base, decision: 'confirm', reason: undefined }); }
  else { await respondToCancellation({ ...base, decision: 'decline', reason: payload }); }
}

function compareField(action: TextAction | undefined): 'question' | 'changeSummary' | 'reason' {
  if (action === 'clarify') { return 'question'; }
  if (action === 'propose-change') { return 'changeSummary'; }
  return 'reason';
}
/** Props for the API-backed order detail page. */
export interface OrderDetailPageProps {
  /** Role used by previews and tests; production uses the session role. */
  roleOverride?: Role | undefined;
}

/**
 * API-backed detail for `/orders/:id`. The order and its XCH-02/03 history are
 * loaded together; the newest transition supplies the current task state. Each
 * response carries the read version as `If-Match` and a key that is stable for
 * retries of the same action and fresh for a different action. A 409/412 shows
 * the conflict state without clearing the typed text.
 */
export function OrderDetailPage({ roleOverride }: OrderDetailPageProps) {
  const organizationId = useActiveOrganization();
  const session = useSession();
  const sessionRole = useRole();
  const role = roleOverride ?? sessionRole;
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const { params } = useRoute();
  const id = params.id ?? '';

  const result = useApi<DetailData>(
    () =>
      Promise.all([getOrder(id, organizationId), getOrderHistory(id, organizationId)]).then(
        ([order, history]) => ({ order, history }),
      ),
    [id, organizationId],
  );

  const [activeAction, setActiveAction] = useState<TextAction | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [issue, setIssue] = useState(false);
  const [keyState, setKeyState] = useState<ActionKey | undefined>(undefined);
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [conflict, setConflict] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [status, setStatus] = useState('');
  const [prevOrg, setPrevOrg] = useState(organizationId);  
  // A tenant switch invalidates local draft state and any command result.
  if (organizationId !== prevOrg) {
    setPrevOrg(organizationId);
    setActiveAction(undefined);
    setReason('');
    setIssue(false);
    setKeyState(undefined);
    setCommandError(undefined);
    setConflict(false);
    setComparing(false);
    setStatus('');
  }

  useEffect(() => {
    if (result.status === 'error' && result.error.kind === 'session-expired') {
      session.onSessionExpired();
    }
  });

  const detail =
    result.status === 'ready'
      ? toOrderDetail(result.data.order, currentState(result.data.history), organizationId)
      : undefined;
  const events = result.status === 'ready' ? result.data.history.map(toTaskEvent) : [];
  // A typed reason is unsaved work (WEB-09). The in-app "Orders" link cannot be
  // intercepted from this feature, but the browser-level navigation guard keeps
  // a back/close/reload from silently discarding it.
  useEffect(() => {
    if (reason.trim().length === 0) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [reason]);

  async function runCommand(current: NonNullable<typeof detail>, next: ActionKind, typed: string | undefined): Promise<void> {
    const payload = typed ?? '';
    const key = idempotencyKeyFor(keyState, next, payload, () => crypto.randomUUID());
    setKeyState(key); setStatus(''); setCommandError(undefined); setConflict(false);
    try {
      const version = versionFor(events, current.version);
      const base = { id, version, organizationId, idempotencyKey: key.key };
      await executeAction(next, base, payload, current.patientId);
      setActiveAction(undefined); setReason(''); setIssue(false);
      setStatus(ordersText(locale, 'commandSent'));
      result.reload();
    } catch (failure: unknown) {
      const error = asOrdersTransportError(failure);
      setCommandError(error); setConflict(isConflict(error.kind));
    }
  }

  function clearCommandState(): void {
    setComparing(false); setStatus(''); setConflict(false); setCommandError(undefined);
  }
  function handleStartTextAction(next: TextAction): void {
    setActiveAction(next); setReason(''); setIssue(false); setKeyState(undefined); clearCommandState();
  }
  function handleCopy(): void {
    try { void navigator.clipboard.writeText(reason).catch(() => undefined); } catch { /* clipboard unavailable */ }
  }
  function handleCancelReason(): void {
    setActiveAction(undefined); setReason(''); setIssue(false); clearCommandState();
  }
  function handleReloadAfterConflict(): void { clearCommandState(); result.reload(); }

  if (detail === undefined) {
    if (result.status === 'error') {
      return <div>{StateView.forTransportError(result.error, { onRetry: result.reload, onReload: result.reload, onSignIn: session.onSignIn })}</div>;
    }
    return <LoadingState />;
  }
  const currentDetail = detail;
  function handleSubmitReasonBound(action: TextAction): void {
    if (!validateReason(reason)) { setIssue(true); return; }
    void runCommand(currentDetail, action, reason);
  }
  function handleActionBound(action: ActionKind): void { void runCommand(currentDetail, action, undefined); }
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      {commandError !== undefined && !conflict ? <div>{StateView.forTransportError(commandError)}</div> : null}
      {conflict ? <ConflictState onCompare={() => setComparing(true)} onReload={handleReloadAfterConflict} onCopy={handleCopy} /> : null}
      {comparing ? (
        <section data-testid="orders-compare" style={{ display: 'grid', gap: tokens.spacing.sm }}>
          <h3>{ordersText(locale, 'compareTitle')}</h3>
          <p><b>{ordersText(locale, compareField(activeAction))}:</b> {reason}</p>
          <p>{ordersText(locale, 'compareHint')}</p>
        </section>
      ) : null}
      <OrderDetailScreen
        detail={currentDetail}
        events={events}
        actions={availableActions(currentDetail.state, role)}
        activeAction={activeAction}
        reason={reason}
        issue={issue}
        status={status}
        onAction={handleActionBound}
        onStartTextAction={handleStartTextAction}
        onCancelReason={handleCancelReason}
        onReasonChange={(value) => {
          setReason(value);
          setIssue(false);
        }}
        onSubmitReason={handleSubmitReasonBound}
      />
    </div>
  );
}
