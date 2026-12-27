import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { Button } from '../../components/Button';
import { MixedScriptText } from '../../components/MixedScriptText';
import { LoadingState, StateView } from '../../components/StateViews';
import { stateViewText } from '../../components/stateViewMessages';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { getInvoice, issueInvoice, postEntry, voidInvoice } from './api';
import type { EntryBody, EntryKind, VoidBody } from './api';
import { availableActions } from './domain';
import type { InvoiceView } from './domain';
import { InvoiceTables } from './InvoiceTables';
import { financeText, invoiceStateMessageKey } from './messages';
import { formatMoney } from './money';
import { PaymentForm } from './PaymentForm';
import type { PaymentDraft } from './PaymentForm';
import { ReversalForm } from './ReversalForm';
import type { ReversalDraft } from './ReversalForm';
import { VoidForm } from './VoidForm';
import type { VoidDraft } from './VoidForm';

/** Normalise an unexpected command rejection to a typed transport failure. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

/** True when the transport failure represents a stale-version conflict. */
function isConflict(error: TransportError): boolean {
  return error.kind === 'conflict' || error.kind === 'precondition-required';
}

/** Copy text to the clipboard when available. */
async function copyText(text: string): Promise<boolean> {
  try {
    await globalThis.navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface ConflictProps {
  error: TransportError;
  compareOpen: boolean;
  copyNotice: string | undefined;
  draftSummary: string;
  currentLabel: string;
  onReload: () => void;
  onCopy: () => void;
  onCompare: () => void;
}

/** Conflict recovery block: keeps typed work and offers compare/reload/copy. */
function ConflictBlock(props: ConflictProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const showCompare = props.compareOpen && isConflict(props.error);
  return (
    <>
      <div data-testid="finance-command-error">
        {StateView.forTransportError(props.error, { onReload: props.onReload, onCopy: props.onCopy, onCompare: props.onCompare, onRetry: props.onReload })}
      </div>
      {showCompare ? (
        <div data-testid="finance-compare-panel" style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md }}>
          <h3>{stateViewText(locale, 'compare')}</h3>
          <p><strong>{financeText(locale, 'currentRecord')}:</strong> <span data-testid="finance-compare-current">{props.currentLabel}</span></p>
          <p><strong>{financeText(locale, 'yourDraft')}:</strong> <span data-testid="finance-compare-draft">{props.draftSummary}</span></p>
        </div>
      ) : null}
      {props.copyNotice !== undefined ? <p data-testid="finance-copy-notice">{financeText(locale, 'yourDraft')}: <code>{props.copyNotice}</code></p> : null}
    </>
  );
}

interface CommandFormsProps {
  actions: ReturnType<typeof availableActions>;
  canVoid: boolean;
  version: number;
  currency: string;
  onIssue: (version: number) => Promise<boolean>;
  onPayment: (version: number, draft: PaymentDraft, key: string) => Promise<boolean>;
  onRefund: (version: number, draft: ReversalDraft, key: string) => Promise<boolean>;
  onCredit: (version: number, draft: ReversalDraft, key: string) => Promise<boolean>;
  onVoid: (version: number, draft: VoidDraft) => Promise<boolean>;
}

/** Renders only the commands allowed for the current invoice state. */
function CommandForms(props: CommandFormsProps) {
  const { locale } = useI18n();
  return (
    <>
      {props.actions.issue ? <Button onClick={() => void props.onIssue(props.version)}>{financeText(locale, 'issueInvoice')}</Button> : null}
      {props.actions.payment ? <PaymentForm currency={props.currency} onSubmit={(draft, key) => props.onPayment(props.version, draft, key)} /> : null}
      {props.actions.refund ? <ReversalForm mode="refund" currency={props.currency} onSubmit={(draft, key) => props.onRefund(props.version, draft, key)} /> : null}
      {props.actions.credit ? <ReversalForm mode="credit" currency={props.currency} onSubmit={(draft, key) => props.onCredit(props.version, draft, key)} /> : null}
      {props.canVoid ? <VoidForm onSubmit={(draft) => props.onVoid(props.version, draft)} /> : null}
    </>
  );
}

interface DetailContentProps {
  id: string;
  organizationId: string;
  current: InvoiceView;
  loadError: TransportError | undefined;
  reload: () => void;
}

/** Invoice detail content with command state; remounted on tenant/invoice change. */
function InvoiceDetailContent({ id, organizationId, current, loadError, reload }: DetailContentProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [lastDraftSummary, setLastDraftSummary] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);
  const [copyNotice, setCopyNotice] = useState<string | undefined>(undefined);

  async function run(command: () => Promise<unknown>): Promise<boolean> {
    try {
      await command();
      setCommandError(undefined);
      setCompareOpen(false);
      setCopyNotice(undefined);
      reload();
      return true;
    } catch (failure: unknown) {
      setCommandError(toTransportError(failure));
      return false;
    }
  }

  function rememberDraft(summary: string): void {
    setLastDraftSummary(summary);
    setCompareOpen(false);
    setCopyNotice(undefined);
  }

  function handleIssue(version: number): Promise<boolean> {
    rememberDraft(`issue invoice=${id} version=${String(version)}`);
    return run(() => issueInvoice(id, version, organizationId));
  }
  function handlePayment(version: number, draft: PaymentDraft, key: string): Promise<boolean> {
    rememberDraft(`payment invoice=${id} version=${String(version)} amountMinor=${String(draft.amountMinor)} reference=${draft.reference} reason=${draft.reason ?? ''}`);
    return run(() => postEntry({ invoiceId: id, kind: 'payments', version, body: { amountMinor: draft.amountMinor, reference: draft.reference, reason: draft.reason, approverSubject: null }, idempotencyKey: key }, organizationId));
  }
  function handleReversal(kind: Extract<EntryKind, 'refunds' | 'credits'>, version: number, draft: ReversalDraft, key: string): Promise<boolean> {
    const body: EntryBody = { amountMinor: draft.amountMinor, reference: draft.reference, reason: draft.reason, approverSubject: draft.approverSubject };
    rememberDraft(`${kind} invoice=${id} version=${String(version)} amountMinor=${String(draft.amountMinor)} reference=${draft.reference} reason=${draft.reason} approver=${draft.approverSubject}`);
    return run(() => postEntry({ invoiceId: id, kind, version, body, idempotencyKey: key }, organizationId));
  }
  function handleVoid(version: number, draft: VoidDraft): Promise<boolean> {
    const body: VoidBody = { reason: draft.reason, approverSubject: draft.approverSubject };
    rememberDraft(`void invoice=${id} version=${String(version)} reason=${draft.reason} approver=${draft.approverSubject}`);
    return run(() => voidInvoice(id, version, body, organizationId));
  }
  async function handleCopyDraft(): Promise<void> {
    const copied = await copyText(lastDraftSummary);
    setCopyNotice(copied ? undefined : lastDraftSummary);
  }

  const { invoice, entries } = current;
  const actions = availableActions(invoice);
  const canVoid = actions.void && entries.length === 0;

  return (
    <section aria-label={financeText(locale, 'finance')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <h2>{financeText(locale, 'invoice')} {invoice.id}</h2>
      <p>{financeText(locale, 'patient')}: <MixedScriptText text={invoice.patientId} lang="en" /></p>
      <p>{financeText(locale, 'state')}: <span data-testid="finance-state">{financeText(locale, invoiceStateMessageKey[invoice.state])}</span></p>
      {loadError !== undefined ? <div data-testid="finance-load-error">{StateView.forTransportError(loadError, { onRetry: reload })}</div> : null}
      {commandError !== undefined ? (
        <ConflictBlock
          error={commandError}
          compareOpen={compareOpen}
          copyNotice={copyNotice}
          draftSummary={lastDraftSummary}
          currentLabel={`${financeText(locale, invoiceStateMessageKey[invoice.state])} v${String(invoice.version)} ${formatMoney(invoice.balanceMinor, invoice.currency, locale)}`}
          onReload={() => { setCommandError(undefined); setCompareOpen(false); setCopyNotice(undefined); reload(); }}
          onCopy={() => void handleCopyDraft()}
          onCompare={() => setCompareOpen((value) => !value)}
        />
      ) : null}
      <dl>
        <dt>{financeText(locale, 'total')}</dt><dd>{formatMoney(invoice.totalMinor, invoice.currency, locale)}</dd>
        <dt>{financeText(locale, 'paid')}</dt><dd>{formatMoney(invoice.paidMinor, invoice.currency, locale)}</dd>
        <dt>{financeText(locale, 'refunded')}</dt><dd>{formatMoney(invoice.refundedMinor, invoice.currency, locale)}</dd>
        <dt>{financeText(locale, 'credited')}</dt><dd>{formatMoney(invoice.creditedMinor, invoice.currency, locale)}</dd>
        <dt>{financeText(locale, 'balance')}</dt><dd>{formatMoney(invoice.balanceMinor, invoice.currency, locale)}</dd>
      </dl>
      <InvoiceTables view={current} />
      <CommandForms
        actions={actions}
        canVoid={canVoid}
        version={invoice.version}
        currency={invoice.currency}
        onIssue={handleIssue}
        onPayment={handlePayment}
        onRefund={(version, draft, key) => handleReversal('refunds', version, draft, key)}
        onCredit={(version, draft, key) => handleReversal('credits', version, draft, key)}
        onVoid={handleVoid}
      />
    </section>
  );
}

/** Route-level invoice detail page: loads data and remounts content on context change. */
export function InvoiceDetailPage() {
  const { params } = useRoute();
  const id = params.id ?? '';
  const organizationId = useActiveOrganization();
  const [lastReady, setLastReady] = useState<InvoiceView | undefined>(undefined);
  const [lastReadyKey, setLastReadyKey] = useState('');
  const result = useApi<InvoiceView>(() => getInvoice(id, organizationId), [id, organizationId]);
  const key = `${organizationId}:${id}`;
  if (lastReadyKey !== key) {
    setLastReadyKey(key);
    setLastReady(undefined);
  } else if (result.status === 'ready' && result.data !== lastReady) {
    setLastReady(result.data);
  }

  const current = result.status === 'ready' ? result.data : lastReady;
  if (current === undefined) {
    if (result.status === 'error') {
      return <>{StateView.forTransportError(result.error)}</>;
    }
    return <LoadingState />;
  }
  const loadError = result.status === 'error' ? result.error : undefined;
  return <InvoiceDetailContent key={key} id={id} organizationId={organizationId} current={current} loadError={loadError} reload={result.reload} />;
}
