/**
 * Contract-shaped request descriptors for the staff web. This module builds
 * transport-free metadata (tenant, correlation, idempotency, version precondition)
 * but never performs a network call; the real HTTP transport lives in `transport.ts`.
 */
import type { components, paths } from './generated/openapi';

/** The only route prefix used by the V1 contract (ARC-03). */
export const API_PREFIX = '/api/v1';

/** A concrete path declared in the authoritative contract. */
export type ApiPath = keyof paths;

/** Server-derived facility shape used by synthetic fixtures. */
export type Facility = components['schemas']['Facility'];
/** Server-derived staff-member shape used by synthetic fixtures. */
export type StaffMember = components['schemas']['StaffMember'];

/** Metadata for a request descriptor; no value here is sent anywhere. */
export interface RequestMeta {
  /** Active tenant/organization id sent as `X-Active-Organization` on every request. */
  activeOrganization: string;
  /** Optional caller-supplied correlation id; transport generates one when absent. */
  correlationId?: string;
  /** Optional idempotency key for write commands that must not be applied twice. */
  idempotencyKey?: string;
  /** Optional optimistic-concurrency version sent as `If-Match`. */
  ifMatch?: number;
}

/** A transport-free description of a versioned API request (ARC-03). */
export interface RequestDescriptor {
  /** Versioned contract path (for example `/api/v1/facilities`). */
  url: string;
  /** HTTP method; only GET and POST are used by this foundation. */
  method: 'GET' | 'POST';
  /** Request headers including tenant/correlation/idempotency metadata. */
  headers: Record<string, string>;
  /** JSON body for write requests; omitted for reads. */
  body?: Record<string, unknown>;
}

/**
 * Build a descriptor for a contract path with explicit tenant, correlation,
 * idempotency and version-precondition metadata. This visual foundation never
 * hands the descriptor to a transport.
 */
export function buildRequestDescriptor(
  method: 'GET' | 'POST',
  path: ApiPath,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const headers: Record<string, string> = {
    'X-Active-Organization': meta.activeOrganization,
  };
  if (meta.correlationId !== undefined && meta.correlationId !== '') {
    headers['X-Correlation-Id'] = meta.correlationId;
  }
  if (meta.idempotencyKey !== undefined && meta.idempotencyKey !== '') {
    headers['Idempotency-Key'] = meta.idempotencyKey;
  }
  if (meta.ifMatch !== undefined) {
    headers['If-Match'] = String(meta.ifMatch);
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const descriptor: RequestDescriptor = { url: path, method, headers };
  if (body !== undefined) {
    descriptor.body = body;
  }
  return descriptor;
}

/** Fail closed if any future code tries to make a real application call. */
export function refuseNetworkCall(): never {
  throw new Error('staff-web foundation never calls application endpoints');
}
