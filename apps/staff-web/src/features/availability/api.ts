/**
 * Real-API client for scheduling administration (CLN-01, ADM-01).
 *
 * Each call carries the active organization through the shared request builder.
 * No tenant, actor or secret is accepted from a caller-supplied body.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type {
  AvailabilityDraft,
  ResourceDraft,
  SchedulingResourceKind,
  VisitTypeDraft,
} from './domain';
import { normalizeCode, parseDurationMinutes, parseWeekday } from './domain';

/** Resource projection returned by the scheduling admin API. */
export interface SchedulingResourceResponse {
  id?: string;
  facilityCode?: string;
  kind?: SchedulingResourceKind;
  code?: string;
  displayName?: string;
}

/** Visit type projection returned by the scheduling admin API. */
export interface VisitTypeResponse {
  code?: string;
  durationMinutes?: number;
}

/** Availability window projection returned by the scheduling admin API. */
export interface AvailabilityResponse {
  facilityCode?: string;
  resourceCode?: string;
  weekday?: number;
  startLocal?: string;
  endLocal?: string;
}

/**
 * Normalize an unexpected rejection into a typed transport error.
 *
 * @param failure unknown thrown value
 * @returns a transport error safe for the shared state views
 */
export function asSchedulingTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

/**
 * Build a GET descriptor for listing protected resources of a facility.
 *
 * @param facilityCode tenant-local facility code
 * @param organizationId active organization header value
 * @returns request descriptor for the list endpoint
 */
export function listResourcesDescriptor(
  facilityCode: string,
  organizationId: string,
): RequestDescriptor {
  const base = buildRequestDescriptor('GET', '/api/v1/scheduling/resources', {
    activeOrganization: organizationId,
  });
  const params = new URLSearchParams({ facilityCode: normalizeCode(facilityCode) });
  return { ...base, url: `${base.url}?${params.toString()}` };
}

/**
 * List protected clinician/room resources for one facility.
 *
 * @param facilityCode tenant-local facility code
 * @param organizationId active organization header value
 * @returns the visible resources
 */
export async function listSchedulingResources(
  facilityCode: string,
  organizationId: string,
): Promise<readonly SchedulingResourceResponse[]> {
  return send<readonly SchedulingResourceResponse[]>(
    listResourcesDescriptor(facilityCode, organizationId),
  );
}

/**
 * Build a POST descriptor for creating a scheduling resource.
 *
 * @param organizationId active organization header value
 * @param idempotencyKey unique command key for this user action
 * @param body request body
 * @returns request descriptor for the create-resource command
 */
export function createResourceDescriptor(
  organizationId: string,
  idempotencyKey: string,
  body: Record<string, unknown>,
): RequestDescriptor {
  return buildRequestDescriptor(
    'POST',
    '/api/v1/scheduling/resources',
    { activeOrganization: organizationId, idempotencyKey },
    body,
  );
}

/**
 * Create a protected clinician or room resource.
 *
 * @param draft validated form draft
 * @param organizationId active organization header value
 * @returns the created resource
 */
export async function createSchedulingResource(
  draft: ResourceDraft,
  organizationId: string,
): Promise<SchedulingResourceResponse> {
  return send<SchedulingResourceResponse>(
    createResourceDescriptor(organizationId, crypto.randomUUID(), {
      facilityCode: normalizeCode(draft.facilityCode),
      kind: draft.kind,
      code: normalizeCode(draft.code),
      displayName: draft.displayName.trim(),
    }),
  );
}

/**
 * Build a POST descriptor for defining a visit type.
 *
 * @param organizationId active organization header value
 * @param idempotencyKey unique command key for this user action
 * @param body request body
 * @returns request descriptor for the create-visit-type command
 */
export function createVisitTypeDescriptor(
  organizationId: string,
  idempotencyKey: string,
  body: Record<string, unknown>,
): RequestDescriptor {
  return buildRequestDescriptor(
    'POST',
    '/api/v1/scheduling/visit-types',
    { activeOrganization: organizationId, idempotencyKey },
    body,
  );
}

/**
 * Create a visit type with the duration the API enforces at booking time.
 *
 * @param draft validated form draft
 * @param organizationId active organization header value
 * @returns the created visit type
 */
export async function createVisitType(
  draft: VisitTypeDraft,
  organizationId: string,
): Promise<VisitTypeResponse> {
  const durationMinutes = parseDurationMinutes(draft.durationMinutes);
  if (durationMinutes === undefined) {
    throw new TransportError('invalid', {
      correlationId: undefined,
      code: 'INVALID_DURATION',
      retryAfterSeconds: undefined,
    });
  }
  return send<VisitTypeResponse>(
    createVisitTypeDescriptor(organizationId, crypto.randomUUID(), {
      code: normalizeCode(draft.code),
      durationMinutes,
    }),
  );
}

/**
 * Build a POST descriptor for adding a weekly availability window.
 *
 * @param resourceCode tenant-local resource code
 * @param organizationId active organization header value
 * @param idempotencyKey unique command key for this user action
 * @param body request body
 * @returns request descriptor for the add-availability command
 */
export function addAvailabilityDescriptor(
  resourceCode: string,
  organizationId: string,
  idempotencyKey: string,
  body: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor(
    'POST',
    '/api/v1/scheduling/resources/{code}/availability',
    { activeOrganization: organizationId, idempotencyKey },
    body,
  );
  return {
    ...base,
    url: base.url.replace('{code}', encodeURIComponent(normalizeCode(resourceCode))),
  };
}

/**
 * Add one weekly local-time availability window to a resource.
 *
 * @param resourceCode tenant-local resource code
 * @param draft validated form draft
 * @param organizationId active organization header value
 * @returns the created availability window
 */
export async function addResourceAvailability(
  resourceCode: string,
  draft: AvailabilityDraft,
  organizationId: string,
): Promise<AvailabilityResponse> {
  const weekday = parseWeekday(draft.weekday);
  if (weekday === undefined) {
    throw new TransportError('invalid', {
      correlationId: undefined,
      code: 'INVALID_WEEKDAY',
      retryAfterSeconds: undefined,
    });
  }
  return send<AvailabilityResponse>(
    addAvailabilityDescriptor(resourceCode, organizationId, crypto.randomUUID(), {
      weekday,
      startLocal: draft.startLocal.trim(),
      endLocal: draft.endLocal.trim(),
    }),
  );
}
