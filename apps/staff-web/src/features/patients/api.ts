/**
 * Real-API client for patient search and registration (PRD-01, IAM-03, IAM-04).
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
 * contract path; only the target URL varies. WEB-02 and ARC-06 require that a
 * patient name never enter that URL, so search carries it in a JSON body.
 */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/** Build a descriptor for a versioned patient route with an explicit URL. */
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
 * @throws TransportError for every non-ok, offline or timed-out response.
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

/** Register one patient with a fresh idempotency key per user action. */
export async function registerPatient(
  draft: RegistrationDraft,
  organizationId: string,
): Promise<PatientResponse> {
  return send<PatientResponse>(
    patientDescriptor(
      'POST',
      '/api/v1/patients',
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      registrationBody(draft),
    ),
  );
}

/** Read one effective patient together with its likely-duplicate warnings. */
export async function getPatient(id: string, organizationId: string): Promise<PatientViewResponse> {
  return send<PatientViewResponse>(
    patientDescriptor('GET', `/api/v1/patients/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
}

/** Normalize an unexpected rejection to the typed error the state views show. */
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
