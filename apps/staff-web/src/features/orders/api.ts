/**
 * Real-API client for the order worklist, order detail, XCH-02/03 history and
 * recipient responses (XCH-01/02/03, ARC-03/04).
 *
 * Every descriptor carries the active organization through the shared request
 * builder. Commands carry a caller-owned idempotency key and the version read
 * by the user, so a retry is deduplicated and a stale read is rejected by the
 * server. Response text is never copied into an error or a log.
 */

import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
import type { components } from '../../api/generated/openapi';
import { TransportError, send } from '../../api/transport';
import type { OrderDetail, OrderRow, OrderState, TaskEvent } from './domain';

/** Order projection returned by `GET /api/v1/orders` (generated contract). */
export type OrderWire = components['schemas']['OrderView'];

/** One cursor-paginated page of released orders (generated contract). */
export type OrderPageResponse = components['schemas']['OrderPage'];

/** One append-only XCH-03 response-history entry (unknown-keyed in contract). */
export interface ExchangeEventWire {
  id: string;
  orderVersion: number;
  action: string;
  fromState: string;
  toState: string;
  reason: string | null;
  actorId: string;
  occurredAt: string;
}

/** Current recipient projection returned by a response command. */
export interface ExchangeOrderWire {
  id: string;
  version: number;
  orderCode: string;
  state: OrderState;
  revision: number;
  localPatientId: string;
  assignee: string | null;
  reason: string | null;
  question: string | null;
  permittedPurpose: string | null;
  retentionPolicy: string | null;
}

/** Query supported by `GET /api/v1/orders` (READY-16). */
export interface OrderListQuery {
  status?: string | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
}

const PERMITTED_PURPOSE = 'TREATMENT';
const RETENTION_POLICY = 'STANDARD';

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
}
function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
function asNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return asString(value);
}

const ORDER_STATE_VALUES: readonly OrderState[] = [
  'requested',
  'accepted',
  'rejected',
  'clarification_requested',
  'change_pending',
  'cancellation_pending',
  'cancelled',
  'revoked',
];

function isOrderState(value: unknown): value is OrderState {
  return typeof value === 'string' && (ORDER_STATE_VALUES as readonly string[]).includes(value);
}

function readOrderState(value: unknown): OrderState {
  return isOrderState(value) ? value : 'requested';
}

/** Normalise an unknown xch03 history payload to typed events. */
export function toExchangeEvents(value: unknown): readonly ExchangeEventWire[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: ExchangeEventWire[] = [];
  for (const item of value) {
    const r = asRecord(item);
    if (!r) {
      continue;
    }
    const id = asString(r.id);
    const orderVersion = asNumber(r.orderVersion);
    const action = asString(r.action);
    const fromState = asString(r.fromState);
    const toState = asString(r.toState);
    const actorId = asString(r.actorId);
    const occurredAt = asString(r.occurredAt);
    if (
      id === undefined ||
      orderVersion === undefined ||
      action === undefined ||
      fromState === undefined ||
      toState === undefined ||
      actorId === undefined ||
      occurredAt === undefined
    ) {
      continue;
    }
    out.push({
      id,
      orderVersion,
      action,
      fromState,
      toState,
      reason: asNullableString(r.reason) ?? null,
      actorId,
      occurredAt,
    });
  }
  return out;
}

/** Normalise an unknown xch03 order/command payload. */
export function toExchangeOrderWire(value: unknown): ExchangeOrderWire {
  const r = asRecord(value) ?? {};
  return {
    id: asString(r.id) ?? '',
    version: asNumber(r.version) ?? 0,
    orderCode: asString(r.orderCode) ?? '',
    state: readOrderState(r.state),
    revision: asNumber(r.revision) ?? 0,
    localPatientId: asString(r.localPatientId) ?? '',
    assignee: asNullableString(r.assignee) ?? null,
    reason: asNullableString(r.reason) ?? null,
    question: asNullableString(r.question) ?? null,
    permittedPurpose: asNullableString(r.permittedPurpose) ?? null,
    retentionPolicy: asNullableString(r.retentionPolicy) ?? null,
  };
}

/** Build a GET descriptor with only the query parameters that were supplied. */
function listDescriptor(query: OrderListQuery, organizationId: string): RequestDescriptor {
  const base = buildRequestDescriptor('GET', '/api/v1/orders', {
    activeOrganization: organizationId,
  });
  const params = new URLSearchParams();
  if (query.status !== undefined) {
    params.set('status', query.status);
  }
  if (query.cursor !== undefined) {
    params.set('cursor', query.cursor);
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const suffix = params.toString();
  return suffix === '' ? base : { ...base, url: `${base.url}?${suffix}` };
}

/**
 * Build a descriptor for a path not yet published in the generated contract.
 * Tenant, correlation, version and idempotency headers stay owned by the
 * shared request builder; only the URL is substituted.
 */
function substitutedDescriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>  ,
): RequestDescriptor {
  const base = buildRequestDescriptor(method, '/api/v1/orders', meta, body);
  return { ...base, url: path };
}

/** Fetch one page of released orders in the active organization. */
export async function listOrders(
  query: OrderListQuery,
  organizationId: string,
): Promise<OrderPageResponse> {
  return send<OrderPageResponse>(listDescriptor(query, organizationId));
}

/** Read one released order by its opaque identifier. */
export async function getOrder(id: string, organizationId: string): Promise<OrderWire> {
  return send<OrderWire>(
    substitutedDescriptor('GET', `/api/v1/orders/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
}

/** Read the append-only XCH-02/03 response history of one order. */
export async function getOrderHistory(
  id: string,
  organizationId: string,
): Promise<readonly ExchangeEventWire[]> {
  const raw = await send(
    substitutedDescriptor('GET', `/api/v1/xch03/orders/${encodeURIComponent(id)}/history`, {
      activeOrganization: organizationId,
    }),
  );
  return toExchangeEvents(raw);
}

/** Accept a requested order against the locally verified patient association. */
export interface AcceptCommand {
  id: string;
  version: number;
  organizationId: string;
  idempotencyKey: string;
  localPatientId: string;
}

/** Accept a requested order against the locally verified patient association. */
export async function acceptOrder(command: AcceptCommand): Promise<ExchangeOrderWire> {
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/accept`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      { localPatientId: command.localPatientId, permittedPurpose: PERMITTED_PURPOSE, retentionPolicy: RETENTION_POLICY },
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Reject a requested order with a durable reason. */
export interface ReasonCommand {
  id: string;
  version: number;
  organizationId: string;
  idempotencyKey: string;
  value: string;
}

/** Reject a requested order with a durable reason. */
export async function rejectOrder(command: ReasonCommand): Promise<ExchangeOrderWire> {
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/reject`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      { reason: command.value },
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Request clarification from the sender with a durable question. */
/** Request clarification from the sender with a durable question. */
export async function clarifyOrder(command: ReasonCommand): Promise<ExchangeOrderWire> {
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/clarify`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      { question: command.value },
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Propose a linked change revision after acceptance (XCH-03). */
export interface ProposeChangeCommand {
  id: string;
  version: number;
  organizationId: string;
  idempotencyKey: string;
  changeSummary: string;
  contentChecksum: string;
}

/** Propose a linked change revision after acceptance (XCH-03). */
export async function proposeChange(command: ProposeChangeCommand): Promise<ExchangeOrderWire> {
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/propose-change`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      { changeSummary: command.changeSummary, contentChecksum: command.contentChecksum },
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Respond to a proposed linked change (accept or reject). */
export interface DecisionCommand {
  id: string;
  version: number;
  organizationId: string;
  idempotencyKey: string;
  decision: 'accept' | 'reject' | 'confirm' | 'decline';
  reason: string | undefined;
}

/** Respond to a proposed linked change (accept or reject). */
export async function respondToChange(command: DecisionCommand): Promise<ExchangeOrderWire> {
  const body: Record<string, unknown> = { decision: command.decision };
  if (command.reason !== undefined) {
    body.reason = command.reason;
  }
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/change-response`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      body,
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Request cancellation after acceptance (XCH-03). */
/** Request cancellation after acceptance (XCH-03). */
export async function requestCancellation(command: ReasonCommand): Promise<ExchangeOrderWire> {
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/request-cancellation`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      { reason: command.value },
    ),
  );
  return toExchangeOrderWire(raw);
}

/** Respond to a cancellation request (confirm or decline). */
/** Respond to a cancellation request (confirm or decline). */
export async function respondToCancellation(command: DecisionCommand): Promise<ExchangeOrderWire> {
  const body: Record<string, unknown> = { decision: command.decision };
  if (command.reason !== undefined) {
    body.reason = command.reason;
  }
  const raw = await send(
    substitutedDescriptor(
      'POST',
      `/api/v1/xch03/orders/${encodeURIComponent(command.id)}/cancellation-response`,
      { activeOrganization: command.organizationId, ifMatch: command.version, idempotencyKey: command.idempotencyKey },
      body,
    ),
  );
  return toExchangeOrderWire(raw);
}

function requireString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}
function requireNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function readPriority(value: unknown): 'routine' | 'urgent' | 'stat' {
  return value === 'urgent' || value === 'stat' ? value : 'routine';
}

/** Project one wire order into the list-row display type. */
export function toOrderRow(wire: OrderWire): OrderRow {
  return {
    id: requireString(wire.id, ''),
    orderCode: requireString(wire.orderCode, ''),
    patientId: requireString(wire.patientId, ''),
    priority: readPriority(wire.priority),
    destinationOrg: requireString(wire.destinationOrg, ''),
    createdAt: requireString(wire.createdAt, ''),
    version: requireNumber(wire.version, 0),
  };
}

/** Project one wire order and its resolved state into the detail display type. */
export function toOrderDetail(
  wire: OrderWire,
  state: OrderState,
  organizationId: string,
): OrderDetail {
  return {
    ...toOrderRow(wire),
    organizationId,
    encounterRef: requireString(wire.encounterRef, ''),
    clinicalQuestion: requireString(wire.clinicalQuestion, ''),
    sourceActor: requireString(wire.sourceActor, ''),
    responsibleClinician: requireString(wire.responsibleClinician, ''),
    workQueue: requireString(wire.workQueue, ''),
    state,
  };
}

/** Project one history event into the timeline display type. */
export function toTaskEvent(wire: ExchangeEventWire): TaskEvent {
  return {
    id: wire.id,
    orderVersion: wire.orderVersion,
    action: wire.action,
    fromState: wire.fromState,
    toState: wire.toState,
    reason: wire.reason,
    actorId: wire.actorId,
    occurredAt: wire.occurredAt,
  };
}

/** Normalise an unexpected rejection to the typed error the state views show. */
export function asOrdersTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}
