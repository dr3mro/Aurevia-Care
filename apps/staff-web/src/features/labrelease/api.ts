/**
 * Lab report release API client. Builds tenant-scoped request descriptors for
 * release reads and correction/withdrawal commands. The OpenAPI contract exposes
 * synthetic response shapes for these routes, so this module owns explicit wire
 * types that mirror the Java DTOs.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';

/** Release states returned by the release projection. */
export type ReleaseStateWire = string;

/** Projection returned by the lab release endpoints. */
export interface ReleasedReportView {
  releaseId: string;
  revisionId: string;
  revisionVersion: number;
  releaseState: ReleaseStateWire;
  issuingOrganizationId: string;
  effectiveFrom: string;
  patientVisibleNow: boolean;
  correctionContext: string | null;
  withdrawalNotice: string | null;
}

/** One history entry returned by GET /api/v1/lab/releases/{id}/history. */
export interface ReleaseHistoryEntry {
  type: string;
  id: string;
  action: string;
  actor: string | null;
  reason: string | null;
  occurredAt: string;
}

/** Body for POST /api/v1/lab/releases/{id}/correct. */
export interface CorrectRequest {
  correctedRevisionId: string;
  correctedRevisionVersion: number;
  reason: string;
}

/** Body for POST /api/v1/lab/releases/{id}/withdraw. */
export interface WithdrawRequest {
  reason: string;
}

/** Build a release command descriptor reusing shared tenant/correlation headers. */
function commandDescriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor(method, '/api/v1/lab/releases/{id}', meta, body);
  return { ...base, url: path };
}

/**
 * Read the current release projection.
 *
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readRelease(id: string, organizationId: string): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor('GET', `/api/v1/lab/releases/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
}

/** Read the complete release history. */
export async function readReleaseHistory(
  id: string,
  organizationId: string,
): Promise<readonly ReleaseHistoryEntry[]> {
  return send<readonly ReleaseHistoryEntry[]>(
    commandDescriptor('GET', `/api/v1/lab/releases/${encodeURIComponent(id)}/history`, {
      activeOrganization: organizationId,
    }),
  );
}

/** Supersede a released revision with a corrected one (If-Match required). */
export async function correctRelease(
  id: string,
  body: CorrectRequest,
  expectedVersion: number,
  organizationId: string,
): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/releases/${encodeURIComponent(id)}/correct`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: expectedVersion,
      },
      body as unknown as Record<string, unknown>,
    ),
  );
}

/** Withdraw a report as entered in error (If-Match required). */
export async function withdrawRelease(
  id: string,
  body: WithdrawRequest,
  expectedVersion: number,
  organizationId: string,
): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/releases/${encodeURIComponent(id)}/withdraw`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: expectedVersion,
      },
      body as unknown as Record<string, unknown>,
    ),
  );
}
