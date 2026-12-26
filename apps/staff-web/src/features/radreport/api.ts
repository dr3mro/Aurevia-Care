/**
 * Real-API client for structured imaging reports (RAD-01, XCH-05).
 *
 * Builds tenant-scoped descriptors for the existing report endpoints. The report
 * routes are not in the generated client yet, so descriptors are shaped via the
 * shared builder and the URL is substituted; tenant/correlation/idempotency
 * headers remain owned by the shared builder.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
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

/**
 * Build a command descriptor against a report sub-path. Only the URL is
 * substituted; tenant, correlation, version and idempotency headers come from
 * the shared request builder.
 */
function commandDescriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor(method, '/api/v1/appointments', meta, body);
  return { ...base, url: path };
}

/** GET a report path scoped to the active organization. */
function getDescriptor(path: string, organizationId: string): RequestDescriptor {
  return commandDescriptor('GET', path, { activeOrganization: organizationId });
}

/** Read the current delivered report for an order. */
export async function getReport(
  orderId: string,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    getDescriptor(`/api/v1/radiology/reports/${encodeURIComponent(orderId)}`, organizationId),
  );
}

/** Read the append-only revision history for an order. */
export async function listRevisions(
  orderId: string,
  organizationId: string,
): Promise<InterpretationWire[]> {
  return send<InterpretationWire[]>(
    getDescriptor(`/api/v1/radiology/reports/${encodeURIComponent(orderId)}/revisions`, organizationId),
  );
}

/** List open (unacknowledged) addenda for the current referrer. */
export async function listOpenAddenda(organizationId: string): Promise<AddendumReceiptWire[]> {
  return send<AddendumReceiptWire[]>(getDescriptor('/api/v1/radiology/reports/addenda/open', organizationId));
}

/** List overdue unacknowledged addenda for the current referrer. */
export async function listOverdueAddenda(organizationId: string): Promise<AddendumReceiptWire[]> {
  return send<AddendumReceiptWire[]>(
    getDescriptor('/api/v1/radiology/reports/addenda/overdue', organizationId),
  );
}

/** Publish the initial signed interpretation. */
export async function publishReport(
  body: PublishBody,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    commandDescriptor('POST', '/api/v1/radiology/reports', {
      activeOrganization: organizationId,
      idempotencyKey: crypto.randomUUID(),
    }, { ...body }),
  );
}

/** Append a signed addendum to an existing report. */
export async function addAddendum(
  orderId: string,
  body: AddendumBody,
  organizationId: string,
): Promise<ReportDeliveryWire> {
  return send<ReportDeliveryWire>(
    commandDescriptor(
      'POST',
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
    commandDescriptor(
      'POST',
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
