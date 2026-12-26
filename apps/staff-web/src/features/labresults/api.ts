/**
 * Lab result API client. Builds tenant-scoped request descriptors for report
 * reads and result entry, verification, correction and withdrawal commands.
 * All routes use the authoritative OpenAPI `ApiPath` templates while this
 * module owns the explicit wire types that mirror the Java DTOs.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';

/** Wire states returned by the lab result report projection. */
export type ReportState = string;

/** Supported observation kinds (mirrors ObservationInput.kind). */
export type ObservationKind = string;

/** Observation presence on the wire. */
export type ObservationPresence = string;

/** Lifecycle states returned by `LabAccession.state`. */
export type AccessionStateWire =
  | 'accessioned'
  | 'collected'
  | 'received'
  | 'rejected'
  | 'recollected';

/** Backend `LabTypes.Qualifier` wire enum names accepted by `ObservationInput`. */
export type QualifierWire = 'none' | 'lt' | 'gt' | 'lte' | 'gte';

/** One observation as returned by GET /api/v1/lab/results/{id}. */
export interface ObservationView {
  code: string;
  kind: string;
  presence: string;
  value: string | null;
  /** Qualified operator (`none`, `lt`, `gt`, `lte`, `gte`); `null` means `none`. */
  qualifier: string | null;
  unit: string | null;
  textValue: string | null;
  codedValue: string | null;
  method: string | null;
  instrument: string | null;
  abnormalFlag: string | null;
}

/** Report projection returned by the lab results endpoints. */
export interface ReportView {
  reportId: string;
  version: number;
  supersedesVersion: number | null;
  state: string;
  patientId: string;
  specimenId: string;
  orderId: string;
  actor: string;
  verifier: string | null;
  effectiveAt: string;
  reason: string | null;
  observations: readonly ObservationView[];
}

/** One observation captured in an entry command (mirrors ObservationInput). */
export interface ObservationInput {
  code: string;
  kind: string;
  presence: string;
  value: string | null;
  /** Qualified operator (`none`, `lt`, `gt`, `lte`, `gte`); `null` means `none`. */
  qualifier: string | null;
  unit: string | null;
  textValue: string | null;
  codedValue: string | null;
  method: string | null;
  instrument: string | null;
  referenceLow: string | null;
  referenceHigh: string | null;
  criticalLow: string | null;
  criticalHigh: string | null;
}

/** Body for POST /api/v1/lab/results/{specimenId} (ResultEntryRequest). */
export interface ResultEntryRequest {
  patientId: string;
  accessionNo: string;
  accessionIssuer: string;
  /** Optimistic-concurrency version of the `LabAccession`, not the report. */
  expectedVersion: number;
  owner: string;
  queue: string;
  dueAfter: string | null;
  /** Approved backup escalation channel; backend requires a non-null bounded value. */
  escalation: string | null;
  observations: readonly ObservationInput[];
}

/** Body for verify/correct/enter-in-error (ResultDecisionRequest). */
export interface ResultDecisionRequest {
  patientId: string;
  accessionNo: string;
  accessionIssuer: string;
  expectedVersion: number;
  owner: string;
  queue: string;
  reason: string | null;
}

/** Minimal accession projection needed to build result commands. */
export interface AccessionView {
  id: string;
  accessionNo: string;
  accessionIssuer: string;
  patientId: string;
  version: number;
  /** Current lifecycle state returned by `LabAccession.state`. */
  state: AccessionStateWire;
}

/** Response shape from GET /api/v1/lab/accessions/{id}. */
export interface AccessionDetailResponse {
  accession: AccessionView;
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
 * URL so tenant, correlation, and idempotency headers stay owned by the shared
 * request builder.
 */
function commandDescriptor(options: CommandDescriptorOptions): RequestDescriptor {
  const base = buildRequestDescriptor(options.method, options.template, options.meta, options.body);
  return { ...base, url: options.url };
}

/**
 * Read the current revision of a report.
 *
 * @param id - Opaque report identifier.
 * @param organizationId - Active organization tenant identifier.
 * @param signal - Optional cancellation signal forwarded to the transport.
 * @returns The current report projection.
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readReport(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ReportView> {
  const descriptor = commandDescriptor({
    method: 'GET',
    template: '/api/v1/lab/results/{id}',
    url: `/api/v1/lab/results/${encodeURIComponent(id)}`,
    meta: { activeOrganization: organizationId },
  });
  return signal !== undefined ? send<ReportView>(descriptor, { signal }) : send<ReportView>(descriptor);
}

/**
 * Capture observations for a matched specimen as a preliminary report.
 *
 * @param specimenId - Opaque specimen identifier.
 * @param body - Capture command including accession version and observations.
 * @param organizationId - Active organization tenant identifier.
 * @returns The captured preliminary report projection.
 */
export async function enterResults(
  specimenId: string,
  body: ResultEntryRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/results/{id}',
      url: `/api/v1/lab/results/${encodeURIComponent(specimenId)}`,
      meta: { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Verify a preliminary report as a different authenticated verifier.
 *
 * @param reportId - Opaque report identifier.
 * @param body - Verification decision payload.
 * @param organizationId - Active organization tenant identifier.
 * @returns The issued final report projection.
 */
export async function verifyReport(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/results/{id}/verify',
      url: `/api/v1/lab/results/${encodeURIComponent(reportId)}/verify`,
      meta: { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Append a linked correction with a reason.
 *
 * @param reportId - Opaque report identifier.
 * @param body - Correction decision payload including mandatory reason.
 * @param organizationId - Active organization tenant identifier.
 * @returns The corrected report projection.
 */
export async function correctReport(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/results/{id}/correct',
      url: `/api/v1/lab/results/${encodeURIComponent(reportId)}/correct`,
      meta: { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Withdraw a report with a reason, preserving its history.
 *
 * @param reportId - Opaque report identifier.
 * @param body - Withdrawal decision payload including mandatory reason.
 * @param organizationId - Active organization tenant identifier.
 * @returns The terminal entered-in-error report projection.
 */
export async function enterReportInError(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor({
      method: 'POST',
      template: '/api/v1/lab/results/{id}/error',
      url: `/api/v1/lab/results/${encodeURIComponent(reportId)}/error`,
      meta: { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body: body as unknown as Record<string, unknown>,
    }),
  );
}

/**
 * Read one accession to obtain accession number, issuer, version and state for
 * result commands.
 *
 * @param id - Opaque specimen/accession identifier.
 * @param organizationId - Active organization tenant identifier.
 * @param signal - Optional cancellation signal forwarded to the transport.
 * @returns The accession detail projection.
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readAccession(
  id: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<AccessionDetailResponse> {
  const descriptor = commandDescriptor({
    method: 'GET',
    template: '/api/v1/lab/accessions/{id}',
    url: `/api/v1/lab/accessions/${encodeURIComponent(id)}`,
    meta: { activeOrganization: organizationId },
  });
  return signal !== undefined
    ? send<AccessionDetailResponse>(descriptor, { signal })
    : send<AccessionDetailResponse>(descriptor);
}
