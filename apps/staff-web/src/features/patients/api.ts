/**
 * Real-API client for patient search and registration.
 * Every call carries the active organization through the shared request builder.
 * Response text is never copied into an error or a log.
 */

import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type { PatientResponse, PatientViewResponse, RegistrationDraft } from './domain';
import { registrationBody } from './domain';

/**
 * Shared tenant, correlation and idempotency headers are built from a published
 * contract path; only the target URL varies. The patient name must never enter
 * a URL or query string, so search carries it in a JSON body instead.
 */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/**
 * Build a descriptor for a versioned patient route with an explicit URL.
 *
 * @param method - HTTP method for the patient request.
 * @param path - Versioned patient route path or URL.
 * @param meta - Tenant/correlation/idempotency metadata for the request.
 * @param body - Optional JSON body; omitted for read requests.
 * @returns Request descriptor ready for the shared transport.
 */
function patientDescriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor(method, HEADER_SOURCE_PATH, meta, body);
  return { ...base, url: path };
}

/**
 * Search patients by display name in the active organization.
 *
 * @param name - Display-name query entered by the user.
 * @param organizationId - Active organization id sent as tenant context.
 * @returns Matching patient projections in tenant scope.
 * @throws {TransportError} for every non-ok, offline or timed-out response.
 */
export async function searchPatients(
  name: string,
  organizationId: string,
): Promise<readonly PatientResponse[]> {
  return send<readonly PatientResponse[]>(
    patientDescriptor(
      'POST',
      '/api/v1/patients/search',
      { activeOrganization: organizationId },
      { name },
    ),
  );
}

/**
 * Register one patient with a fresh idempotency key per user action.
 *
 * @param draft - Validated registration draft from the form.
 * @param organizationId - Active organization id sent as tenant context.
 * @returns The created patient projection from the server.
 * @throws {TransportError} for every non-ok, offline or timed-out response.
 */
export async function registerPatient(
  draft: RegistrationDraft,
  organizationId: string,
): Promise<PatientResponse> {
  // A new idempotency key is minted per deliberate submit so a retry of the same
  // action is distinguishable from a duplicate double-submit guard in the UI.
  return send<PatientResponse>(
    patientDescriptor(
      'POST',
      '/api/v1/patients',
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      registrationBody(draft),
    ),
  );
}

/**
 * Read one effective patient together with its likely-duplicate warnings.
 *
 * @param id - Opaque patient id; encoded so it stays a single path segment.
 * @param organizationId - Active organization id sent as tenant context.
 * @returns The patient view including duplicate candidates.
 * @throws {TransportError} for every non-ok, offline or timed-out response.
 */
export async function getPatient(id: string, organizationId: string): Promise<PatientViewResponse> {
  return send<PatientViewResponse>(
    patientDescriptor('GET', `/api/v1/patients/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
}

/**
 * Normalize an unexpected rejection to the typed error the state views show.
 *
 * Unknown failures become a generic server transport error so callers never
 * branch on raw thrown values and no response payload leaks into the UI.
 *
 * @param failure - Unknown rejection value from a command.
 * @returns A TransportError safe to render through shared state views.
 */
export function asPatientsTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}
