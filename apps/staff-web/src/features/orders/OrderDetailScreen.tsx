import { Link } from '../../app/router';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { formatInstant } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import type { ActionKind, OrderDetail, TaskEvent, TextAction } from './domain';
import { isTextAction } from './domain';
import {
  orderStateKey,
  orderStateLabel,
  ordersText,
  priorityMessageKey,
  timelineActionLabel,
} from './messages';

/** Props for the presentational order detail and response screen. */
export interface OrderDetailScreenProps {
  detail: OrderDetail;
  events: readonly TaskEvent[];
  actions: readonly ActionKind[];
  activeAction: TextAction | undefined;
  reason: string;
  issue: boolean;
  status: string;
  onAction: (action: ActionKind) => void;
  onStartTextAction: (action: TextAction) => void;
  onCancelReason: () => void;
  onReasonChange: (value: string) => void;
  onSubmitReason: (action: TextAction) => void;
}

function textActionLabel(action: TextAction): 'reject' | 'clarify' | 'proposeChange' | 'rejectChange' | 'requestCancellation' | 'declineCancellation' {
  switch (action) {
    case 'reject':
      return 'reject';
    case 'clarify':
      return 'clarify';
    case 'propose-change':
      return 'proposeChange';
    case 'reject-change':
      return 'rejectChange';
    case 'request-cancellation':
      return 'requestCancellation';
    case 'decline-cancellation':
      return 'declineCancellation';
  }
}

function textFieldLabel(action: TextAction): 'reason' | 'question' | 'changeSummary' {
  switch (action) {
    case 'clarify':
      return 'question';
    case 'propose-change':
      return 'changeSummary';
    case 'reject':
    case 'reject-change':
    case 'request-cancellation':
    case 'decline-cancellation':
      return 'reason';
  }
}

function noTextActionLabel(action: ActionKind): 'accept' | 'acceptChange' | 'confirmCancellation' {
  if (action === 'accept') {
    return 'accept';
  }
  if (action === 'accept-change') {
    return 'acceptChange';
  }
  return 'confirmCancellation';
}

function StatesSection({ detail }: { detail: OrderDetail }) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  return (
    <section aria-label={ordersText(locale, 'orderStates')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h3>{ordersText(locale, 'workflowState')}</h3>
      <p data-testid="orders-workflow-state">{ordersText(locale, orderStateKey[detail.state])}</p>
      <h3>{ordersText(locale, 'transmissionState')}</h3>
      <p data-testid="orders-transmission-state">{ordersText(locale, 'stateNotAvailable')}</p>
      <h3>{ordersText(locale, 'clinicalReviewState')}</h3>
      <p data-testid="orders-clinical-review-state">{ordersText(locale, 'stateNotAvailable')}</p>
    </section>
  );
}

function Timeline({ events }: { events: readonly TaskEvent[] }) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  return (
    <section aria-label={ordersText(locale, 'timeline')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h3>{ordersText(locale, 'timeline')}</h3>
      {events.length === 0 ? (
        <p>{ordersText(locale, 'noHistory')}</p>
      ) : (
        <ol>
          {events.map((event) => (
            <li key={event.id} style={{ display: 'grid', gap: tokens.spacing.sm }}>
              <span><b>{ordersText(locale, 'eventTransition')}:</b> {orderStateLabel(locale, event.fromState)} → {orderStateLabel(locale, event.toState)}</span>
              <span><b>{ordersText(locale, 'eventAction')}:</b> {timelineActionLabel(locale, event.action)}</span>
              <span><b>{ordersText(locale, 'eventActor')}:</b> {event.actorId}</span>
              <span><b>{ordersText(locale, 'eventTime')}:</b> {formatInstant(event.occurredAt, 'UTC', locale)}</span>
              <span><b>{ordersText(locale, 'eventReason')}:</b> {event.reason ?? ordersText(locale, 'noEventReason')}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * Render the released order, its XCH-02 states (workflow/transmission/clinical
 * review shown separately), append-only timeline, and only the recipient
 * responses the API allows for the signed-in role. Text-bearing actions collect
 * a durable value in a form with a linked error summary; the typed value is
 * owned by the page so a conflict never discards it.
 */
export function OrderDetailScreen({
  detail,
  events,
  actions,
  activeAction,
  reason,
  issue,
  status,
  onAction,
  onStartTextAction,
  onCancelReason,
  onReasonChange,
  onSubmitReason,
}: OrderDetailScreenProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  return (
    <section aria-label={ordersText(locale, 'orders')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2>{ordersText(locale, 'orderFields')}</h2>
        <p style={{ marginBlock: 0 }}>
          <b>{ordersText(locale, 'order')}:</b> <code dir="ltr">{detail.orderCode}</code>
          {' · '}<b>{ordersText(locale, 'version')}:</b> {detail.version}
        </p>
        <Link to="/orders">{ordersText(locale, 'orders')}</Link>
      </header>
      <dl style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <div><dt>{ordersText(locale, 'patient')}</dt><dd><code dir="ltr">{detail.patientId}</code></dd></div>
        <div><dt>{ordersText(locale, 'encounterRef')}</dt><dd>{detail.encounterRef}</dd></div>
        <div><dt>{ordersText(locale, 'priority')}</dt><dd>{ordersText(locale, priorityMessageKey[detail.priority])}</dd></div>
        <div><dt>{ordersText(locale, 'clinicalQuestion')}</dt><dd>{detail.clinicalQuestion}</dd></div>
        <div><dt>{ordersText(locale, 'destination')}</dt><dd><code dir="ltr">{detail.destinationOrg}</code></dd></div>
        <div><dt>{ordersText(locale, 'workQueue')}</dt><dd>{detail.workQueue}</dd></div>
        <div><dt>{ordersText(locale, 'sourceActor')}</dt><dd>{detail.sourceActor}</dd></div>
        <div><dt>{ordersText(locale, 'responsibleClinician')}</dt><dd>{detail.responsibleClinician}</dd></div>
        <div><dt>{ordersText(locale, 'createdAt')}</dt><dd>{formatInstant(detail.createdAt, 'UTC', locale)}</dd></div>
      </dl>

      <StatesSection detail={detail} />
      <Timeline events={events} />

      {status !== '' ? (
        <p role="status" data-testid="orders-action-status">{status}</p>
      ) : null}

      <section aria-label={ordersText(locale, 'actions')} style={{ display: 'grid', gap: tokens.spacing.md }}>
        <h3>{ordersText(locale, 'actions')}</h3>
        <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
          {actions.map((action) =>
            isTextAction(action) ? (
              <Button key={action} onClick={() => onStartTextAction(action)}>{ordersText(locale, textActionLabel(action))}</Button>
            ) : (
              <Button key={action} onClick={() => onAction(action)}>{ordersText(locale, noTextActionLabel(action))}</Button>
            ),
          )}
        </div>
        {actions.length === 0 ? <p>{ordersText(locale, 'noActions')}</p> : null}

        {activeAction !== undefined ? (
          <Form label={ordersText(locale, textActionLabel(activeAction))} submitLabel={ordersText(locale, 'submit')} onSubmit={() => onSubmitReason(activeAction)}>
            {issue ? (
              <div role="alert" aria-label={ordersText(locale, 'errorSummaryTitle')}>
                <h4>{ordersText(locale, 'errorSummaryTitle')}</h4>
                <ul><li><a href="#orders-reason">{ordersText(locale, 'reasonRequired')}</a></li></ul>
              </div>
            ) : null}
            <label htmlFor="orders-reason">{ordersText(locale, textFieldLabel(activeAction))}</label>
            <textarea
              id="orders-reason"
              value={reason}
              aria-invalid={issue}
              aria-describedby={issue ? 'orders-reason-error' : undefined}
              onChange={(event) => onReasonChange(event.target.value)}
            />
            {issue ? <p id="orders-reason-error">{ordersText(locale, 'reasonRequired')}</p> : null}
            <Button variant="secondary" onClick={onCancelReason}>{ordersText(locale, 'cancel')}</Button>
          </Form>
        ) : null}
      </section>
    </section>
  );
}
