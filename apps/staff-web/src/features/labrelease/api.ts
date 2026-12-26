/**
 * Lab report release API client. Builds tenant-scoped request descriptors for
 * release authorization, reads, history, correction, and withdrawal commands.
 * All routes use the authoritative OpenAPI `ApiPath` templates while this
 * module owns the explicit wire types that mirror the Java DTOs.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';

/** Authoritative release states returned by `com.aurevia.exchange.release.ReleaseState`. */
export type ReleaseStateWire = 'HELD' | 'AUTHORIZED' | 'WITHDRAWN' | 'CORRECTED';

/** Patient release timing policies returned and accepted by `ReleaseKind`. */
export type ReleaseKindWire = 'IMMEDIATE' | 'TIMED' | 'HOLD';

/** Facility patient-release policy matching `FacilityReleasePolicy`. */
export interface FacilityReleasePolicyWire {
  /** Approved policy version (must be positive). */
  policyVersion: number;
  /** Patient visibility policy (`IMMEDIATE`, `TIMED`, or `HOLD`). */
  patientKind: ReleaseKindWire;
  /** ISO-8601 duration delay, or review deadline when `patientKind` is `HOLD`. */
  patientDelay: string;
}

/** Body for `POST /api/v1/lab/releases` (mirrors `ReleaseReportCommand`). */
export interface ReleaseReportCommand {
  /** Tenant-local report or specimen identifier. */
  reportId: string;
  /** Immutable revision identifier released to the patient. */
  revisionId: string;
  /** Monotonic version of that revision (must be positive). */
  revisionVersion: number;
  /** Linked patient UUID whose chart receives the release. */
  patientId: string;
  /** Facility release policy applied to the decision. */
  policy: FacilityReleasePolicyWire;
}

/** Projection returned by the lab release endpoints. */
export interface ReleasedReportView {
  releaseId: string;
  revisionId: string;
  revisionVersion: number;
  /** Optional release-row optimistic-concurrency version (forward-compatible seam). */
  releaseVersion?: number;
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

interface CommandDescriptorOptions {
  method: 'GET' | 'POST';
  template: ApiPath;
  url: string;
  meta: RequestMeta;
  body?: Record<string, unknown>;
}

/**
 * Build a descriptor using the real OpenAPI `ApiPath` template and concrete
 * URL so tenant, correlation, idempotency, and `If-Match` headers stay owned
 * by the shared request builder.
 */
function commandDescriptor(options: CommandDescriptorOptions): RequestDescriptor {
  const base = buildRequestDescriptor(options.method, options.template, options.meta, options.body);
  return { ...base, url: options.url };
}

/**
 * Authorize release of an issued report revision with an `Idempotency-Key`.
 *
 * @param body - Release command referencing the report, revision, patient, and policy.
 * @param organizationId - Active organization tenant identifier.
 * @returns The committed release projection.
 */
export async function authorizeRelease(
  body: ReleaseReportCommand,
  organizationId: string,
): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/releases',
      url: '/api/v1/lab/releases',
      meta: {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Read the current release projection.
 *
 * @param id - Opaque release identifier.
 * @param organizationId - Active organization tenant identifier.
 * @param signal - Optional cancellation signal forwarded to the transport.
 * @returns The current release projection.
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readRelease(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ReleasedReportView> {
  const descriptor = commandDescriptor({
    method: 'GET',
    template: '/api/v1/lab/releases/{id}',
    url: `/api/v1/lab/releases/${encodeURIComponent(id)}`,
    meta: { activeOrganization: organizationId },
  });
  return signal !== undefined
    ? send<ReleasedReportView>(descriptor, { signal })
    : send<ReleasedReportView>(descriptor);
}

/**
 * Read the complete append-only release history.
 *
 * @param id - Opaque release identifier.
 * @param organizationId - Active organization tenant identifier.
 * @param signal - Optional cancellation signal forwarded to the transport.
 * @returns Ordered release events and viewer notification entries.
 */
export async function readReleaseHistory(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<readonly ReleaseHistoryEntry[]> {
  const descriptor = commandDescriptor({
    method: 'GET',
    template: '/api/v1/lab/releases/{id}/history',
    url: `/api/v1/lab/releases/${encodeURIComponent(id)}/history`,
    meta: { activeOrganization: organizationId },
  });
  return signal !== undefined
    ? send<readonly ReleaseHistoryEntry[]>(descriptor, { signal })
    : send<readonly ReleaseHistoryEntry[]>(descriptor);
}

/**
 * Supersede a released revision with a corrected one (`If-Match` required).
 *
 * @param id - Opaque release identifier being corrected.
 * @param body - Replacement revision identifier, version, and reason.
 * @param expectedVersion - Release-row optimistic-concurrency version for `If-Match`.
 * @param organizationId - Active organization tenant identifier.
 * @returns The replacement release projection.
 */
export async function correctRelease(
  id: string,
  body: CorrectRequest,
  expectedVersion: number,
  organizationId: string,
): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/releases/{id}/correct',
      url: `/api/v1/lab/releases/${encodeURIComponent(id)}/correct`,
      meta: {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: expectedVersion,
      },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Withdraw a report as entered in error (`If-Match` required).
 *
 * @param id - Opaque release identifier being withdrawn.
 * @param body - Mandatory withdrawal reason payload.
 * @param expectedVersion - Release-row optimistic-concurrency version for `If-Match`.
 * @param organizationId - Active organization tenant identifier.
 * @returns The withdrawn release projection.
 */
export async function withdrawRelease(
  id: string,
  body: WithdrawRequest,
  expectedVersion: number,
  organizationId: string,
): Promise<ReleasedReportView> {
  return send<ReleasedReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/releases/{id}/withdraw',
      url: `/api/v1/lab/releases/${encodeURIComponent(id)}/withdraw`,
      meta: {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: expectedVersion,
      },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}
