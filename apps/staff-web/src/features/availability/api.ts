/**
 * Tenant-scoped API client for scheduling administration (CLN-01, ADM-01).
 * Builds request descriptors through the shared client so tenant header,
 * correlation id, and idempotency keys are owned in one place. This module
 * never stores PHI and only sends the fields the scheduling contract accepts.
 */
import { buildRequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import type { components } from '../../api/generated/openapi';

/** Request body for defining a visit type. */
export type SchedulingVisitTypeRequest = components['schemas']['SchedulingVisitTypeRequest'];
/** Visit type returned by the API. */
export type SchedulingVisitType = components['schemas']['SchedulingVisitType'];
/** Request body for defining a protected resource. */
export type SchedulingResourceRequest = components['schemas']['SchedulingResourceRequest'];
/** Protected resource returned by the API. */
export type SchedulingResource = components['schemas']['SchedulingResource'];
/** Facility resource list returned by the API. */
export type SchedulingResourceList = components['schemas']['SchedulingResourceList'];
/** Request body for adding weekly availability. */
export type SchedulingAvailabilityRequest = components['schemas']['SchedulingAvailabilityRequest'];
/** Availability window returned by the API. */
export type SchedulingAvailability = components['schemas']['SchedulingAvailability'];

/**
 * List protected resources for one facility in the active organization.
 *
 * @throws TransportError on non-ok, offline, or timed-out responses.
 */
export async function listResources(
  facilityCode: string,
  organizationId: string,
): Promise<SchedulingResourceList> {
  const base = buildRequestDescriptor('GET', '/api/v1/scheduling/resources', {
    activeOrganization: organizationId,
  });
  const params = new URLSearchParams({ facilityCode });
  return send<SchedulingResourceList>({ ...base, url: `${base.url}?${params.toString()}` });
}

/** Create a protected clinician or room resource. */
export async function createResource(
  body: SchedulingResourceRequest,
  organizationId: string,
): Promise<SchedulingResource> {
  return send<SchedulingResource>(
    buildRequestDescriptor('POST', '/api/v1/scheduling/resources', {
      activeOrganization: organizationId,
      idempotencyKey: crypto.randomUUID(),
    }, { ...body }),
  );
}

/** Create a tenant-local visit type with its booking duration. */
export async function createVisitType(
  body: SchedulingVisitTypeRequest,
  organizationId: string,
): Promise<SchedulingVisitType> {
  return send<SchedulingVisitType>(
    buildRequestDescriptor('POST', '/api/v1/scheduling/visit-types', {
      activeOrganization: organizationId,
      idempotencyKey: crypto.randomUUID(),
    }, { ...body }),
  );
}

/** Add a weekly local-wall-clock availability window to a resource. */
export async function addAvailability(
  resourceCode: string,
  body: SchedulingAvailabilityRequest,
  organizationId: string,
): Promise<SchedulingAvailability> {
  const base = buildRequestDescriptor('POST', '/api/v1/scheduling/resources/{code}/availability', {
    activeOrganization: organizationId,
    idempotencyKey: crypto.randomUUID(),
  }, { ...body });
  return send<SchedulingAvailability>({
    ...base,
    url: base.url.replace('{code}', encodeURIComponent(resourceCode)),
  });
}
