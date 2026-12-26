/**
 * Versioned API calls for patient release decisions (XCH-06).
 *
 * Each function builds a transport-free descriptor via the shared client, so
 * tenant, correlation, idempotency and version-precondition headers stay owned
 * by {@link buildRequestDescriptor}. Responses are parsed defensively into
 * domain objects; malformed payloads fail as a typed transport error rather
 * than leaking into the UI.
 */
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { buildRequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import { TransportError } from '../../api/transport';
import {
  parsePatientRelease,
  parseReleaseHistory,
  type PatientRelease,
  type ReleaseEvent,
  type ReleaseKind,
} from './domain';

/** A contract path used only to source shared header construction. */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/** Build a descriptor for a releases route without widening the ApiPath union. */
function descriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', HEADER_SOURCE_PATH, meta, body);
  return { ...base, url: path, method };
}

/** Raise a typed error when a response cannot be mapped to the expected shape. */
function invalidShape(correlationId?: string): TransportError {
  return new TransportError('server', {
    correlationId,
    code: 'INVALID_RESPONSE',
    retryAfterSeconds: undefined,
  });
}

/** Command body for authorizing a patient release. */
export interface AuthorizeReleaseBody {
  revisionId: string;
  revisionVersion: number;
  patientId: string;
  policyVersion: number;
  kind: ReleaseKind;
  effectiveFrom: string | null;
  holdReason: string | null;
  holdExpiresAt: string | null;
}

/** Command body for lifting a hold. */
export interface LiftHoldBody {
  note: string;
}

/** Command body for withdrawing a release. */
export interface WithdrawBody {
  reason: string;
}

/** Command body for correcting a release with a replacement revision. */
export interface CorrectBody {
  correctedRevisionId: string;
  correctedRevisionVersion: number;
  reason: string;
}

/**
 * Authorize a report revision for patient release (POST /api/v1/releases).
 *
 * @param body - authorization command
 * @param organizationId - active tenant
 * @param idempotencyKey - caller-supplied key so a retry does not create two releases
 * @returns the created release projection
 * @throws TransportError on network/server failure or invalid response shape
 */
export async function authorizeRelease(
  body: AuthorizeReleaseBody,
  organizationId: string,
  idempotencyKey: string,
): Promise<PatientRelease> {
  const payload = await send(
    descriptor(
      'POST',
      '/api/v1/releases',
      { activeOrganization: organizationId, idempotencyKey },
      { ...body },
    ),
  );
  const parsed = parsePatientRelease(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/**
 * Lift a hold on a release (POST /api/v1/releases/{id}/lift-hold).
 *
 * @param id - release identifier
 * @param version - optimistic-concurrency version (If-Match)
 * @param body - review note
 * @param meta - active tenant and caller-supplied idempotency key so a retry does not apply twice
 * @returns the updated release projection
 * @throws TransportError on network/server failure or invalid response shape
 */
export async function liftReleaseHold(
  id: string,
  version: number,
  body: LiftHoldBody,
  meta: { organizationId: string; idempotencyKey: string },
): Promise<PatientRelease> {
  const payload = await send(
    descriptor(
      'POST',
      `/api/v1/releases/${encodeURIComponent(id)}/lift-hold`,
      { activeOrganization: meta.organizationId, ifMatch: version, idempotencyKey: meta.idempotencyKey },
      { ...body },
    ),
  );
  const parsed = parsePatientRelease(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/**
 * Withdraw a release (POST /api/v1/releases/{id}/withdraw).
 *
 * @param id - release identifier
 * @param version - optimistic-concurrency version (If-Match)
 * @param body - withdrawal reason
 * @param meta - active tenant and caller-supplied idempotency key so a retry does not apply twice
 * @returns the withdrawn release projection
 * @throws TransportError on network/server failure or invalid response shape
 */
export async function withdrawRelease(
  id: string,
  version: number,
  body: WithdrawBody,
  meta: { organizationId: string; idempotencyKey: string },
): Promise<PatientRelease> {
  const payload = await send(
    descriptor(
      'POST',
      `/api/v1/releases/${encodeURIComponent(id)}/withdraw`,
      { activeOrganization: meta.organizationId, ifMatch: version, idempotencyKey: meta.idempotencyKey },
      { ...body },
    ),
  );
  const parsed = parsePatientRelease(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/**
 * Correct a release by superseding it with a new revision (POST /api/v1/releases/{id}/correct).
 *
 * @param id - release identifier being corrected
 * @param version - optimistic-concurrency version (If-Match)
 * @param body - replacement revision and reason
 * @param meta - active tenant and caller-supplied idempotency key so a retry does not apply twice
 * @returns the new release projection
 * @throws TransportError on network/server failure or invalid response shape
 */
export async function correctRelease(
  id: string,
  version: number,
  body: CorrectBody,
  meta: { organizationId: string; idempotencyKey: string },
): Promise<PatientRelease> {
  const payload = await send(
    descriptor(
      'POST',
      `/api/v1/releases/${encodeURIComponent(id)}/correct`,
      { activeOrganization: meta.organizationId, ifMatch: version, idempotencyKey: meta.idempotencyKey },
      { ...body },
    ),
  );
  const parsed = parsePatientRelease(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/**
 * Read one release (GET /api/v1/releases/{id}).
 *
 * @param id - release identifier
 * @param organizationId - active tenant
 * @param signal - optional abort signal to cancel the request
 * @returns the release projection
 * @throws TransportError on network/server failure or invalid response shape
 */
export async function getRelease(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<PatientRelease> {
  const desc = descriptor('GET', `/api/v1/releases/${encodeURIComponent(id)}`, {
    activeOrganization: organizationId,
  });
  const payload = await (signal === undefined ? send(desc) : send(desc, { signal }));
  const parsed = parsePatientRelease(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/**
 * Read the append-only decision history for a release (GET /api/v1/releases/{id}/history).
 *
 * @param id - release identifier
 * @param organizationId - active tenant
 * @param signal - optional abort signal to cancel the request
 * @returns decision events in commit order (invalid entries dropped defensively)
 * @throws TransportError on network/server failure or non-array response shape
 */
export async function getReleaseHistory(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ReleaseEvent[]> {
  const desc = descriptor('GET', `/api/v1/releases/${encodeURIComponent(id)}/history`, {
    activeOrganization: organizationId,
  });
  const payload = await (signal === undefined ? send(desc) : send(desc, { signal }));
  if (!Array.isArray(payload)) {
    throw invalidShape();
  }
  return parseReleaseHistory(payload);
}
