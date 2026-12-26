/**
 * Lab result API client. Builds tenant-scoped request descriptors for report
 * reads and result entry, verification, correction and withdrawal commands.
 * The OpenAPI contract exposes synthetic response shapes for these routes, so
 * this module owns the explicit wire types that mirror the Java DTOs.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';

/** Wire states returned by the lab result report projection. */
export type ReportState = string;

/** Supported observation kinds (mirrors ObservationInput.kind). */
export type ObservationKind = string;

/** Observation presence on the wire. */
export type ObservationPresence = string;

/** One observation as returned by GET /api/v1/lab/results/{id}. */
export interface ObservationView {
  code: string;
  kind: string;
  presence: string;
  value: string | null;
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
  expectedVersion: number;
  owner: string;
  queue: string;
  dueAfter: string | null;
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
}

/** Response shape from GET /api/v1/lab/accessions/{id}. */
export interface AccessionDetailResponse {
  accession: AccessionView;
}

/**
 * Build a descriptor for a lab-result command. The command sub-paths are not
 * published as typed OpenAPI operations, so the URL is substituted while tenant,
 * correlation and idempotency headers stay owned by the shared builder.
 */
function commandDescriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor(method, '/api/v1/lab/results/{id}', meta, body);
  return { ...base, url: path };
}

/**
 * Read the current revision of a report.
 *
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readReport(id: string, organizationId: string): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor('GET', `/api/v1/lab/results/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
}

/** Capture observations for a matched specimen as a preliminary report. */
export async function enterResults(
  specimenId: string,
  body: ResultEntryRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/results/${encodeURIComponent(specimenId)}`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body as unknown as Record<string, unknown>,
    ),
  );
}

/** Verify a preliminary report as a different authenticated verifier. */
export async function verifyReport(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/results/${encodeURIComponent(reportId)}/verify`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body as unknown as Record<string, unknown>,
    ),
  );
}

/** Append a linked correction with a reason. */
export async function correctReport(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/results/${encodeURIComponent(reportId)}/correct`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body as unknown as Record<string, unknown>,
    ),
  );
}

/** Withdraw a report with a reason, preserving its history. */
export async function enterReportInError(
  reportId: string,
  body: ResultDecisionRequest,
  organizationId: string,
): Promise<ReportView> {
  return send<ReportView>(
    commandDescriptor(
      'POST',
      `/api/v1/lab/results/${encodeURIComponent(reportId)}/error`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      body as unknown as Record<string, unknown>,
    ),
  );
}

/**
 * Read one accession to obtain accession number/issuer for result commands.
 *
 * @throws TransportError for every non-ok, offline or timed-out response.
 */
export async function readAccession(
  id: string,
  organizationId: string,
): Promise<AccessionDetailResponse> {
  const base = buildRequestDescriptor('GET', '/api/v1/lab/accessions', {
    activeOrganization: organizationId,
  });
  return send<AccessionDetailResponse>({
    ...base,
    url: `/api/v1/lab/accessions/${encodeURIComponent(id)}`,
  });
}
