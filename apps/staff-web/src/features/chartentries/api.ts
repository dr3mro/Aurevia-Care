import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { buildRequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';

/**
 * A real contract path used only as the header source. The chart-entry write
 * routes are already in the contract but their request shapes are generic; we
 * borrow the shared tenant/correlation/idempotency/version header builder and
 * substitute the concrete URL/method, the same way the chart feature does.
 */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/** Build a descriptor for a chart-entry command route. */
function descriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', HEADER_SOURCE_PATH, meta, body);
  return { ...base, url: path, method };
}

/** Wire chart-entry family (CLN-03). */
export type ChartEntryType = 'PROBLEM' | 'ALLERGY' | 'MEDICATION' | 'VITAL';

/** Wire source of a chart entry (CLN-03). */
export type ChartEntrySource =
  | 'PATIENT_REPORTED'
  | 'CLINICIAN_OBSERVED'
  | 'EXTERNAL_RECORD'
  | 'DEVICE';

/** Wire clinical assertion (CLN-03). */
export type ChartPresence = 'PRESENT' | 'ABSENT' | 'UNKNOWN';

/** Wire verification state (CLN-03). */
export type ChartVerificationState = 'UNVERIFIED' | 'VERIFIED';

/** Command body for recording a chart entry (POST /api/v1/chart/records/entries). */
export interface RecordChartEntryCommand {
  patientId: string;
  encounterId: string | null;
  type: ChartEntryType;
  originalText: string;
  originalCode: string | null;
  codeSystem: string | null;
  source: ChartEntrySource;
  presence: ChartPresence;
  unknownReason: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  measuredAt: string | null;
  value: string | null;
  unit: string | null;
  clinicalAuthor: string | null;
}

/** One chart entry as returned by the chart record/verify/get endpoints. */
export interface ChartEntryRecord {
  id: string;
  patientId: string;
  encounterId: string | null;
  type: ChartEntryType;
  originalText: string;
  originalCode: string | null;
  codeSystem: string | null;
  mappedCode: string | null;
  mappedText: string | null;
  catalogVersion: number | null;
  source: ChartEntrySource;
  presence: ChartPresence;
  unknownReason: string | null;
  verification: ChartVerificationState;
  verifiedBy: string | null;
  verifiedAt: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  measuredAt: string | null;
  value: string | null;
  unit: string | null;
  clinicalAuthor: string | null;
  dataEntryActor: string;
  version: number;
  recordedAt: string;
}

/**
 * Record a new chart entry. The backend derives the data-entry actor and
 * starts the entry as UNVERIFIED; clinical author is captured separately.
 */
export async function recordChartEntry(
  command: RecordChartEntryCommand,
  organizationId: string,
): Promise<ChartEntryRecord> {
  return send<ChartEntryRecord>(
    descriptor(
      'POST',
      '/api/v1/chart/records/entries',
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...command },
    ),
  );
}

/**
 * Verify a chart entry at the version the caller read (If-Match). The
 * backend enforces the verifier role and a stale-version precondition.
 */
export async function verifyChartEntry(
  id: string,
  version: number,
  organizationId: string,
): Promise<ChartEntryRecord> {
  return send<ChartEntryRecord>(
    descriptor(
      'POST',
      `/api/v1/chart/records/entries/${encodeURIComponent(id)}/verify`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: version,
      },
      {},
    ),
  );
}
