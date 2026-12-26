/**
 * Real-API client for structured imaging reports (RAD-01, XCH-05).
 *
 * Builds tenant-scoped descriptors against the OpenAPI report routes declared in
 * `src/api/generated/openapi.d.ts`, keeping tenant, correlation, version, and
 * idempotency headers owned by the shared request builder.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';
import type {
  AcknowledgmentState,
  AddendumReceiptView,
  ImagingReport,
  InterpretationKind,
  InterpretationRevision,
} from './domain';

/** Wire shape of a revision returned by the report API. */
export interface InterpretationWire {
  organizationId: string;
  orderId: string;
  version: number;
  supersedesVersion: number | null;
  kind: InterpretationKind;
  patientId: string | null;
  studyInstanceUid: string | null;
  technique: string | null;
  comparison: string | null;
  findings: string | null;
  impression: string | null;
  followUp: string | null;
  signer: string | null;
  attestation: string | null;
  signedAt: string | null;
  templateVersion: string | null;
  reason: string | null;
}

/** Wire shape of an addendum receipt returned by the report API. */
export interface AddendumReceiptWire {
  organizationId: string;
  orderId: string;
  version: number;
  referrer: string;
  notifiedAt: string;
  state: AcknowledgmentState;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
}

/** Wire shape of the delivered report aggregate. */
export interface ReportDeliveryWire {
  organizationId: string;
  orderId: string;
  patientId: string | null;
  referrer: string;
  version: number;
  revisions: InterpretationWire[];
  addenda: AddendumReceiptWire[];
}

/** Body for publishing the initial signed report. */
export interface PublishBody {
  orderId: string;
  referrer: string;
  patientId: string;
  studyInstanceUid: string;
  technique: string;
  comparison: string;
  findings: string;
  impression: string;
  followUp: string;
  attestation: string;
  signedAt: string;
  templateVersion: string;
}

/** Body for appending a signed addendum. */
export interface AddendumBody {
  expectedVersion: number;
  patientId: string;
  studyInstanceUid: string;
  technique: string;
  comparison: string;
  findings: string;
  impression: string;
  followUp: string;
  attestation: string;
  signedAt: string;
  templateVersion: string;
  reason: string;
}

const REPORTS_PATH: ApiPath = '/api/v1/radiology/reports';
const REPORT_PATH: ApiPath = '/api/v1/radiology/reports/{orderId}';
const REPORT_REVISIONS_PATH: ApiPath = '/api/v1/radiology/reports/{orderId}/revisions';
const REPORT_ADDENDA_PATH: ApiPath = '/api/v1/radiology/reports/{orderId}/addenda';
const REPORT_ADDENDUM_ACK_PATH: ApiPath =
  '/api/v1/radiology/reports/{orderId}/addenda/{version}/acknowledge';
const OPEN_ADDENDA_PATH: ApiPath = '/api/v1/radiology/reports/addenda/open';
const OVERDUE_ADDENDA_PATH: ApiPath = '/api/v1/radiology/reports/addenda/overdue';

/**
 * Build a POST descriptor from a contract path template and resolved URL,
 * keeping tenant, correlation, version, and idempotency headers owned by the
 * shared request builder.
 */
function postDescriptor(
  pathTemplate: ApiPath,
  url: string,
  meta: RequestMeta,
  body: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', pathTemplate, meta, body);
  return { ...base, url };
}

/**
 * Issue a tenant-scoped GET against a contract path template and resolved URL,
 * forwarding an optional cancellation signal cleanly under exactOptionalPropertyTypes.
 */
function sendGet<T>(
  pathTemplate: ApiPath,
  url: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<T> {
  const base = buildRequestDescriptor('GET', pathTemplate, { activeOrganization: organizationId });
  const descriptor: RequestDescriptor = { ...base, url };
  return signal === undefined ? send<T>(descriptor) : send<T>(descriptor, { signal });
}

/** Read the current delivered report for an order. */
export async function getReport(
  orderId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ReportDeliveryWire> {
  return sendGet<ReportDeliveryWire>(
    REPORT_PATH,
    `/api/v1/radiology/reports/${encodeURIComponent(orderId)}`,
    organizationId,
    signal,
  );
}

/** Read the append-only revision history for an order. */
export async function listRevisions(
  orderId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<InterpretationWire[]> {
  return sendGet<InterpretationWire[]>(
    REPORT_REVISIONS_PATH,
    `/api/v1/radiology/reports/${encodeURIComponent(orderId)}/revisions`,
    organizationId,
    signal,
  );
}

/** List open (unacknowledged) addenda for the current referrer. */
export async function listOpenAddenda(
  organizationId: string,
  signal?: AbortSignal,
): Promise<AddendumReceiptWire[]> {
  return sendGet<AddendumReceiptWire[]>(OPEN_ADDENDA_PATH, OPEN_ADDENDA_PATH, organizationId, signal);
}

/** List overdue unacknowledged addenda for the current referrer. */
export async function listOverdueAddenda(
  organizationId: string,
  signal?: AbortSignal,
): Promise<AddendumReceiptWire[]> {
  return sendGet<AddendumReceiptWire[]>(
    OVERDUE_ADDENDA_PATH,
    OVERDUE_ADDENDA_PATH,
    organizationId,
    signal,
  );
}

/** Publish the initial signed interpretation. */
export async function publishReport(
  body: PublishBody,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    postDescriptor(
      REPORTS_PATH,
      REPORTS_PATH,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...body },
    ),
  );
}

/** Append a signed addendum to an existing report. */
export async function addAddendum(
  orderId: string,
  body: AddendumBody,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    postDescriptor(
      REPORT_ADDENDA_PATH,
      `/api/v1/radiology/reports/${encodeURIComponent(orderId)}/addenda`,
      {
        activeOrganization: organizationId,
        ifMatch: body.expectedVersion,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...body },
    ),
  );
}

/** Acknowledge one addendum revision as the referrer. */
export async function acknowledgeAddendum(
  orderId: string,
  version: number,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    postDescriptor(
      REPORT_ADDENDUM_ACK_PATH,
      `/api/v1/radiology/reports/${encodeURIComponent(orderId)}/addenda/${version}/acknowledge`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      {},
    ),
  );
}

/** Project a wire revision into the UI model (enums are already wire-shaped). */
export function toRevision(wire: InterpretationWire): InterpretationRevision {
  return { ...wire };
}

/** Project a wire receipt into the UI model; overdue is set by the caller. */
export function toAddendumReceipt(wire: AddendumReceiptWire, overdue: boolean): AddendumReceiptView {
  return { ...wire, overdue };
}

/** Project a wire report into the UI model, marking overdue addenda. */
export function toReport(wire: ReportDeliveryWire, overdueVersions: ReadonlySet<number>): ImagingReport {
  return {
    organizationId: wire.organizationId,
    orderId: wire.orderId,
    patientId: wire.patientId,
    referrer: wire.referrer,
    version: wire.version,
    revisions: wire.revisions.map(toRevision),
    addenda: wire.addenda.map((a) => toAddendumReceipt(a, overdueVersions.has(a.version))),
  };
}
