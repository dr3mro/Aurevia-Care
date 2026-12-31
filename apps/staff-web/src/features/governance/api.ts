/**
 * Real-API client for emergency access and messaging governance (IAM-06, MSG-07, OPS-07).
 *
 * Every call carries the active organization through the shared request builder and
 * returns the synthetic projection (`Record<string, unknown>`) without logging or
 * copying response bodies into errors. Path parameters are encoded before use.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
import { TransportError, send } from '../../api/transport';

/** Synthetic API projection view; OpenAPI models these as unknown-key records. */
export type GovernanceView = Record<string, unknown>;

/** Command body for governance POST endpoints (ApiCommand). */
export type GovernanceCommand = Record<string, unknown>;

/** Normalize an unexpected rejection to a typed transport error for UI state. */
export function asGovernanceTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

/** Read a string field from an unknown projection for safe display. */
export function readString(view: GovernanceView, key: string): string | undefined {
  const value = view[key];
  return typeof value === 'string' ? value : undefined;
}

/** Read a string array-like field from an unknown projection. */
export function readArray(view: GovernanceView, key: string): GovernanceView[] {
  const value = view[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is GovernanceView => typeof item === 'object' && item !== null);
}

/** Pick a stable display identifier from an unknown projection. */
export function viewId(view: GovernanceView): string {
  return (
    readString(view, 'id') ??
    readString(view, 'requestId') ??
    readString(view, 'holdId') ??
    readString(view, 'exportId') ??
    readString(view, 'resourceId') ??
    readString(view, 'conversationId') ??
    ''
  );
}

/** Build a GET descriptor for an exact path. */
function getDescriptor(path: string, organizationId: string): RequestDescriptor {
  const base = buildRequestDescriptor('GET', '/api/v1/audit-events', {
    activeOrganization: organizationId,
  });
  return { ...base, url: path };
}

/** Build a POST descriptor for an exact path with a fresh idempotency key. */
function postDescriptor(
  path: string,
  meta: RequestMeta,
  body?: GovernanceCommand,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', '/api/v1/facilities', meta, body);
  return { ...base, url: path };
}

/** Build a command descriptor (POST) with a fresh idempotency key. */
function commandDescriptor(
  path: string,
  organizationId: string,
  body: GovernanceCommand,
): RequestDescriptor {
  return postDescriptor(
    path,
    { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
    body,
  );
}

/** GET /api/v1/access/emergency/active. */
export async function listActiveEmergencyAccess(organizationId: string): Promise<GovernanceView> {
  return send<GovernanceView>(getDescriptor('/api/v1/access/emergency/active', organizationId));
}

/** GET /api/v1/access/emergency/review-queue. */
export async function listEmergencyReviewQueue(organizationId: string): Promise<GovernanceView> {
  return send<GovernanceView>(getDescriptor('/api/v1/access/emergency/review-queue', organizationId));
}

/** POST /api/v1/access/emergency. */
export async function grantEmergencyAccess(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(commandDescriptor('/api/v1/access/emergency', organizationId, body));
}

/** POST /api/v1/access/emergency/{id}/review. */
export async function reviewEmergencyAccess(
  id: string,
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor(`/api/v1/access/emergency/${encodeURIComponent(id)}/review`, organizationId, body),
  );
}

/** POST /api/v1/access/emergency/{id}/revoke. */
export async function revokeEmergencyAccess(
  id: string,
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor(`/api/v1/access/emergency/${encodeURIComponent(id)}/revoke`, organizationId, body),
  );
}

/** GET /api/v1/messaging-governance/retention/{resourceId}. */
export async function getMessagingRetention(
  resourceId: string,
  organizationId: string,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    getDescriptor(`/api/v1/messaging-governance/retention/${encodeURIComponent(resourceId)}`, organizationId),
  );
}

/** POST /api/v1/messaging-governance/copy-requests. */
export async function requestMessagingCopy(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor('/api/v1/messaging-governance/copy-requests', organizationId, body),
  );
}

/** POST /api/v1/messaging-governance/legal-holds. */
export async function placeMessagingLegalHold(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor('/api/v1/messaging-governance/legal-holds', organizationId, body),
  );
}

/** POST /api/v1/messaging-governance/legal-holds/{id}/release. */
export async function releaseMessagingLegalHold(
  id: string,
  organizationId: string,
  body: GovernanceCommand,
  reason?: string,
): Promise<GovernanceView> {
  const suffix = reason === undefined || reason.trim() === '' ? '' : `?reason=${encodeURIComponent(reason.trim())}`;
  return send<GovernanceView>(
    commandDescriptor(`/api/v1/messaging-governance/legal-holds/${encodeURIComponent(id)}/release${suffix}`, organizationId, body),
  );
}

/** POST /api/v1/messaging-governance/exports. */
export async function createMessagingExport(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor('/api/v1/messaging-governance/exports', organizationId, body),
  );
}

/** GET /api/v1/messaging-governance/audit. */
export async function getMessagingGovernanceAudit(
  organizationId: string,
  resourceId?: string,
): Promise<GovernanceView> {
  const suffix = resourceId === undefined || resourceId.trim() === '' ? '' : `?resourceId=${encodeURIComponent(resourceId.trim())}`;
  return send<GovernanceView>(getDescriptor(`/api/v1/messaging-governance/audit${suffix}`, organizationId));
}

/** GET /api/v1/staff-messages/governance/search. */
export async function searchStaffMessageGovernance(organizationId: string): Promise<GovernanceView> {
  return send<GovernanceView>(getDescriptor('/api/v1/staff-messages/governance/search', organizationId));
}

/** GET /api/v1/staff-messages/governance/audit. */
export async function getStaffMessageAudit(
  organizationId: string,
  resourceId?: string,
): Promise<GovernanceView> {
  const suffix = resourceId === undefined || resourceId.trim() === '' ? '' : `?resourceId=${encodeURIComponent(resourceId.trim())}`;
  return send<GovernanceView>(
    getDescriptor(`/api/v1/staff-messages/governance/audit${suffix}`, organizationId),
  );
}

/** GET /api/v1/staff-messages/governance/retention/{conversationId}. */
export async function getStaffMessageRetention(
  conversationId: string,
  organizationId: string,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    getDescriptor(
      `/api/v1/staff-messages/governance/retention/${encodeURIComponent(conversationId)}`,
      organizationId,
    ),
  );
}

/** POST /api/v1/staff-messages/governance/legal-holds. */
export async function placeStaffMessageLegalHold(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor('/api/v1/staff-messages/governance/legal-holds', organizationId, body),
  );
}

/** POST /api/v1/staff-messages/governance/legal-holds/{id}/release. */
export async function releaseStaffMessageLegalHold(
  id: string,
  organizationId: string,
  body: GovernanceCommand,
  reason?: string,
): Promise<GovernanceView> {
  const suffix = reason === undefined || reason.trim() === '' ? '' : `?reason=${encodeURIComponent(reason.trim())}`;
  return send<GovernanceView>(
    commandDescriptor(
      `/api/v1/staff-messages/governance/legal-holds/${encodeURIComponent(id)}/release${suffix}`,
      organizationId,
      body,
    ),
  );
}

/** POST /api/v1/staff-messages/governance/exports. */
export async function createStaffMessageExport(
  organizationId: string,
  body: GovernanceCommand,
): Promise<GovernanceView> {
  return send<GovernanceView>(
    commandDescriptor('/api/v1/staff-messages/governance/exports', organizationId, body),
  );
}
