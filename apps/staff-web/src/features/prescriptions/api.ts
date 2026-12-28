/**
 * Real-API client for prescribing (RX-01, RX-02).
 *
 * Builds descriptors through the shared request builder so tenant, correlation,
 * idempotency and version headers stay in one place. Response text never enters
 * an error or a log; failures are normalized by the shared transport.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';
import type { components } from '../../api/generated/openapi';

/** Draft creation command. */
export type CreateDraftRequest = components['schemas']['CreateDraftRequest'];
/** Draft projection. */
export type Draft = components['schemas']['Draft'];
/** Draft with optional override. */
export type DraftView = components['schemas']['DraftView'];
/** Allergy check command. */
export type AllergyCheckRequest = components['schemas']['AllergyCheckRequest'];
/** Allergy check result. */
export type AllergyCheck = components['schemas']['AllergyCheck'];
/** Medication selection command. */
export type SelectMedicationRequest = components['schemas']['SelectMedicationRequest'];
/** Drug catalog search hits. */
export type DrugCatalogHits = components['schemas']['DrugCatalogHits'];
/** Prescription projection. */
export type Prescription = components['schemas']['Prescription'];
/** Prescription with event trail. */
export type PrescriptionView = components['schemas']['PrescriptionView'];
/** Attest command. */
export type AttestRequest = components['schemas']['AttestRequest'];
/** Transmit command. */
export type TransmitRequest = components['schemas']['TransmitRequest'];
/** Verify partner status command. */
export type VerifyPartnerStatusRequest = components['schemas']['VerifyPartnerStatusRequest'];
/** Retry command. */
export type RetryTransmissionRequest = components['schemas']['RetryTransmissionRequest'];
/** Printable prescription. */
export type PrintablePrescription = components['schemas']['PrintablePrescription'];
/** Prescription creation command. */
export type CreatePrescriptionRequest = components['schemas']['CreatePrescriptionRequest'];

/** Contract path used as the source of header metadata for draft routes. */
const DRAFTS_PATH: ApiPath = '/api/v1/prescription-drafts';
/** Contract path used as the source of header metadata for prescription routes. */
const PRESCRIPTIONS_PATH: ApiPath = '/api/v1/prescriptions';
/** Contract path used as the source of header metadata for catalog search. */
const CATALOG_PATH: ApiPath = '/api/v1/drug-catalog/search';

interface DescriptorOptions {
  method: 'GET' | 'POST';
  seed: ApiPath;
  path: string;
  meta: RequestMeta;
  body?: Record<string, unknown>;
}

/** Build a descriptor for a parameterized route using a contract seed path. */
function descriptor(options: DescriptorOptions): RequestDescriptor {
  const base = buildRequestDescriptor(options.method, options.seed, options.meta, options.body);
  return { ...base, url: options.path };
}

/** Create a prescription draft for a verified patient. */
export async function createDraft(
  request: CreateDraftRequest,
  organizationId: string,
  idempotencyKey: string,
): Promise<Draft> {
  return send<Draft>(
    descriptor({
      method: 'POST',
      seed: DRAFTS_PATH,
      path: DRAFTS_PATH,
      meta: { activeOrganization: organizationId, idempotencyKey },
      body: { ...request },
    }),
  );
}

/** Read one draft with its optional override. */
export async function getDraft(id: string, organizationId: string): Promise<DraftView> {
  const path = `/api/v1/prescription-drafts/${encodeURIComponent(id)}`;
  return send<DraftView>(
    descriptor({ method: 'GET', seed: DRAFTS_PATH, path, meta: { activeOrganization: organizationId } }),
  );
}

/** Search the approved effective drug catalog by name and formulation. */
export async function searchDrugCatalog(
  query: string,
  formulation: string,
  organizationId: string,
): Promise<DrugCatalogHits> {
  const params = new URLSearchParams();
  if (query.length > 0) {
    params.set('query', query);
  }
  if (formulation.length > 0) {
    params.set('formulation', formulation);
  }
  const search = params.toString();
  const path = `${CATALOG_PATH}${search === '' ? '' : `?${search}`}`;
  return send<DrugCatalogHits>(
    descriptor({ method: 'GET', seed: CATALOG_PATH, path, meta: { activeOrganization: organizationId } }),
  );
}

/** Check a candidate catalog entry against the patient's verified allergies. */
export async function checkAllergies(args: {
  draftId: string;
  request: AllergyCheckRequest;
  organizationId: string;
  idempotencyKey: string;
}): Promise<AllergyCheck> {
  const path = `/api/v1/prescription-drafts/${encodeURIComponent(args.draftId)}/allergy-check`;
  return send<AllergyCheck>(
    descriptor({
      method: 'POST',
      seed: DRAFTS_PATH,
      path,
      meta: { activeOrganization: args.organizationId, idempotencyKey: args.idempotencyKey },
      body: { ...args.request },
    }),
  );
}

/** Select a medication under an If-Match version, recording any override reason. */
export async function selectMedication(args: {
  draftId: string;
  request: SelectMedicationRequest;
  version: number;
  organizationId: string;
  idempotencyKey: string;
}): Promise<Draft> {
  const path = `/api/v1/prescription-drafts/${encodeURIComponent(args.draftId)}/select-medication`;
  return send<Draft>(
    descriptor({
      method: 'POST',
      seed: DRAFTS_PATH,
      path,
      meta: {
        activeOrganization: args.organizationId,
        idempotencyKey: args.idempotencyKey,
        ifMatch: args.version,
      },
      body: { ...args.request },
    }),
  );
}

/** Register a transmission record for an RX-01 prescription draft. */
export async function createPrescription(
  request: CreatePrescriptionRequest,
  organizationId: string,
  idempotencyKey: string,
): Promise<Prescription> {
  return send<Prescription>(
    descriptor({
      method: 'POST',
      seed: PRESCRIPTIONS_PATH,
      path: PRESCRIPTIONS_PATH,
      meta: { activeOrganization: organizationId, idempotencyKey },
      body: { ...request },
    }),
  );
}

/** Read one prescription with its immutable event trail. */
export async function getPrescription(id: string, organizationId: string): Promise<PrescriptionView> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(id)}`;
  return send<PrescriptionView>(
    descriptor({ method: 'GET', seed: PRESCRIPTIONS_PATH, path, meta: { activeOrganization: organizationId } }),
  );
}

/** Record the prescriber's attestation under an If-Match version. */
export async function attestPrescription(args: {
  id: string;
  request: AttestRequest;
  version: number;
  organizationId: string;
  idempotencyKey: string;
}): Promise<Prescription> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(args.id)}/attest`;
  return send<Prescription>(
    descriptor({
      method: 'POST',
      seed: PRESCRIPTIONS_PATH,
      path,
      meta: { activeOrganization: args.organizationId, idempotencyKey: args.idempotencyKey, ifMatch: args.version },
      body: { ...args.request },
    }),
  );
}

/** Route an attested prescription through an approved channel. */
export async function transmitPrescription(args: {
  id: string;
  request: TransmitRequest;
  version: number;
  organizationId: string;
  idempotencyKey: string;
}): Promise<Prescription> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(args.id)}/transmit`;
  return send<Prescription>(
    descriptor({
      method: 'POST',
      seed: PRESCRIPTIONS_PATH,
      path,
      meta: { activeOrganization: args.organizationId, idempotencyKey: args.idempotencyKey, ifMatch: args.version },
      body: { ...args.request },
    }),
  );
}

/** Verify partner status for an ambiguous submission before any retry. */
export async function verifyPartnerStatus(args: {
  id: string;
  request: VerifyPartnerStatusRequest;
  version: number;
  organizationId: string;
  idempotencyKey: string;
}): Promise<Prescription> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(args.id)}/verify-partner-status`;
  return send<Prescription>(
    descriptor({
      method: 'POST',
      seed: PRESCRIPTIONS_PATH,
      path,
      meta: { activeOrganization: args.organizationId, idempotencyKey: args.idempotencyKey, ifMatch: args.version },
      body: { ...args.request },
    }),
  );
}

/** Retry a verified-absent submission reusing the original submission id. */
export async function retryPrescription(args: {
  id: string;
  request: RetryTransmissionRequest;
  version: number;
  organizationId: string;
  idempotencyKey: string;
}): Promise<Prescription> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(args.id)}/retry`;
  return send<Prescription>(
    descriptor({
      method: 'POST',
      seed: PRESCRIPTIONS_PATH,
      path,
      meta: { activeOrganization: args.organizationId, idempotencyKey: args.idempotencyKey, ifMatch: args.version },
      body: { ...args.request },
    }),
  );
}

/** Produce the locally printable prescription with the prescriber attestation. */
export async function getPrintablePrescription(
  id: string,
  organizationId: string,
): Promise<PrintablePrescription> {
  const path = `/api/v1/prescriptions/${encodeURIComponent(id)}/printable`;
  return send<PrintablePrescription>(
    descriptor({ method: 'GET', seed: PRESCRIPTIONS_PATH, path, meta: { activeOrganization: organizationId } }),
  );
}
