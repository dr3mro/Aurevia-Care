/**
 * API client for policy administration. Every call reuses the shared request
 * descriptor and transport through the administration client, so tenant,
 * correlation, idempotency and typed-failure handling stay in one place.
 * No response body text is copied into an error or a log.
 */

import { buildRequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import {
  type CatalogEntryResponse,
  type ConfigEntryResponse,
  type ConfigHistoryResponse,
  asAdminTransportError,
  approveConfiguration,
  configurationVersionsFromHistory,
  defineConfiguration,
  getConfigurationHistory,
  isValidCatalogFamily,
  isValidConfigKey,
} from '../admin/api';
import type { ConfigurationVersion } from '../admin/domain';
import {
  type PolicyChangeDraft,
  type PolicyVersion,
  decodePolicyValue,
  encodePolicyValue,
  releaseModeForKey,
} from './domain';

export type { CatalogEntryResponse, ConfigEntryResponse, ConfigHistoryResponse };
export { asAdminTransportError as asPolicyTransportError, isValidCatalogFamily, isValidConfigKey };

/** Defensive shape of a clinical-catalog approval (named approver, time, note). */
export interface ClinicalCatalogApprovalResponse {
  approver?: string | null;
  approvedAt?: string | null;
  note?: string | null;
}

/** Defensive shape of one versioned clinical-catalog entry (dictionary or diagnosis). */
export interface ClinicalCatalogVersionResponse {
  version?: number | null | undefined;
  entries?: readonly unknown[] | null | undefined;
  author?: string | null | undefined;
  approval?: ClinicalCatalogApprovalResponse | null | undefined;
}

/** Clinical-catalog kind, used to build the correct route segment. */
export type ClinicalCatalogKind = 'dictionaries' | 'diagnosis';

/** Route segment for a clinical-catalog kind. */
const CATALOG_SEGMENT: Record<ClinicalCatalogKind, string> = {
  dictionaries: 'dictionaries',
  diagnosis: 'diagnosis',
};

/** True when a value is a non-null record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Read a string field defensively, returning empty string when absent. */
function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

/** Summarize a dictionary field entry for display without inventing contract fields. */
function summarizeDictionaryEntry(entry: Record<string, unknown>): string {
  const code = stringField(entry, 'code');
  const label = entry.label;
  const labelText = isRecord(label) ? stringField(label, 'text') : '';
  if (code !== '' && labelText !== '') {
    return `${code}: ${labelText}`;
  }
  if (code !== '') {
    return code;
  }
  if (labelText !== '') {
    return labelText;
  }
  return JSON.stringify(entry);
}

/** Summarize a diagnosis code entry for display without inventing contract fields. */
function summarizeDiagnosisEntry(entry: Record<string, unknown>): string {
  const code = stringField(entry, 'code');
  const original = entry.originalText;
  const originalText = isRecord(original) ? stringField(original, 'text') : '';
  if (code !== '' && originalText !== '') {
    return `${code}: ${originalText}`;
  }
  if (code !== '') {
    return code;
  }
  if (originalText !== '') {
    return originalText;
  }
  return JSON.stringify(entry);
}

/** Summarize clinical-catalog entries for the single-line version value. */
function summarizeEntries(kind: ClinicalCatalogKind, entries: readonly unknown[] | null | undefined): string {
  if (!Array.isArray(entries) || entries.length === 0) {
    return '';
  }
  const summarize = kind === 'diagnosis' ? summarizeDiagnosisEntry : summarizeDictionaryEntry;
  return entries
    .map((entry) => (isRecord(entry) ? summarize(entry) : String(entry)))
    .filter((part) => part !== '')
    .join('; ');
}

/**
 * Map clinical-catalog versions (dictionary or diagnosis) into immutable
 * display versions. Missing optional fields fall back to safe empty values so
 * a partial or older payload never crashes the review screen.
 */
export function toClinicalCatalogVersions(
  versions: readonly ClinicalCatalogVersionResponse[] | null | undefined,
  key: string,
  organizationId: string,
  kind: ClinicalCatalogKind,
): PolicyVersion[] {
  if (!Array.isArray(versions)) {
    return [];
  }
  return versions.map((row: ClinicalCatalogVersionResponse) => {
    const approval = row.approval;
    const approver = approval?.approver;
    return {
      organizationId,
      key,
      version: typeof row.version === 'number' ? row.version : 0,
      value: summarizeEntries(kind, row.entries),
      effectiveFrom: '',
      approval: approval === null || approval === undefined ? 'pending' : 'approved',
      ...(typeof approver === 'string' && approver !== '' ? { approver } : {}),
      ...(typeof row.author === 'string' && row.author !== '' ? { proposedBy: row.author } : {}),
    };
  });
}

/** Map tenant configuration history into immutable policy versions. */
export function toPolicyVersions(
  rows: readonly ConfigurationVersion[],
  key: string,
): PolicyVersion[] {
  return rows.map((row) => {
    const proposal = decodePolicyValue(row.value, releaseModeForKey(key));
    return {
      organizationId: row.organizationId,
      key,
      version: row.version,
      value: proposal.text,
      effectiveFrom: row.effectiveFrom,
      approval: row.approved ? 'approved' : 'pending',
      ...(row.approver === undefined ? {} : { approver: row.approver }),
      ...(proposal.approver === '' ? {} : { proposedBy: proposal.approver }),
      mode: proposal.mode,
      ...(proposal.reason === '' ? {} : { reason: proposal.reason }),
      ...(proposal.expiry === '' ? {} : { expiry: proposal.expiry }),
    };
  });
}

/** Map effective catalog entries into immutable field-dictionary versions. */
export function toDictionaryVersions(
  entries: readonly CatalogEntryResponse[],
  family: string,
  organizationId: string,
): PolicyVersion[] {
  return entries.map((entry) => ({
    organizationId,
    key: `${family}.${entry.code ?? ''}`,
    version: entry.version ?? 0,
    value: entry.value ?? '',
    effectiveFrom: entry.effectiveFrom === undefined ? '' : entry.effectiveFrom.slice(0, 10),
    approval: 'approved',
    ...(entry.approvedBy === undefined ? {} : { approver: entry.approvedBy }),
  }));
}

/** Read the append-only history for one template or release-policy key. */
export function getPolicyHistory(key: string, organizationId: string): Promise<ConfigHistoryResponse> {
  return getConfigurationHistory(key, organizationId);
}

/** Read clinical-catalog history for a dictionary or diagnosis key. */
export async function getClinicalCatalogHistory(
  kind: ClinicalCatalogKind,
  key: string,
  organizationId: string,
): Promise<ClinicalCatalogVersionResponse[]> {
  const segment = CATALOG_SEGMENT[kind];
  const path = `/api/v1/clinical-catalog/${segment}/${encodeURIComponent(key)}/history`;
  const base = buildRequestDescriptor('GET', '/api/v1/clinical-catalog/dictionaries/{key}/history', {
    activeOrganization: organizationId,
  });
  return send<ClinicalCatalogVersionResponse[]>({ ...base, url: path });
}

/** Load and project one key's history into display versions. */
export async function loadPolicyVersions(key: string, organizationId: string): Promise<PolicyVersion[]> {
  const history = await getPolicyHistory(key, organizationId);
  return toPolicyVersions(configurationVersionsFromHistory(history, organizationId), key);
}

/** Load and project one clinical-catalog key into display versions. */
export async function loadClinicalCatalogVersions(
  kind: ClinicalCatalogKind,
  key: string,
  organizationId: string,
): Promise<PolicyVersion[]> {
  const versions = await getClinicalCatalogHistory(kind, key, organizationId);
  return toClinicalCatalogVersions(versions, key, organizationId, kind);
}

/** Load versioned clinical-dictionary history (back-compat name used by PolicyPage). */
export function loadDictionaryVersions(key: string, organizationId: string): Promise<PolicyVersion[]> {
  return loadClinicalCatalogVersions('dictionaries', key, organizationId);
}

/** Load versioned diagnosis-catalog history. */
export function loadDiagnosisVersions(key: string, organizationId: string): Promise<PolicyVersion[]> {
  return loadClinicalCatalogVersions('diagnosis', key, organizationId);
}

/** Append a new draft version for a template or release policy. */
export function proposePolicyVersion(
  key: string,
  draft: PolicyChangeDraft,
  organizationId: string,
): Promise<ConfigEntryResponse> {
  return defineConfiguration(
    { key, value: encodePolicyValue(draft), effectiveFrom: `${draft.effectiveFrom}T00:00:00Z` },
    organizationId,
  );
}

/** Append a named approval for one immutable version. */
export function approvePolicyVersion(
  key: string,
  version: number,
  note: string,
  organizationId: string,
): Promise<ConfigEntryResponse> {
  return approveConfiguration(key, version, note, organizationId);
}

/** Build a POST descriptor for a clinical-catalog command with a fresh idempotency key. */
function clinicalCatalogPost(path: string, organizationId: string, body: Record<string, unknown>) {
  const base = buildRequestDescriptor('POST', '/api/v1/clinical-catalog/dictionaries/{key}/versions', {
    activeOrganization: organizationId,
    idempotencyKey: crypto.randomUUID(),
  });
  return { ...base, url: path, body };
}

/** Define a new clinical-dictionary version containing the drafted field. */
export function defineDictionaryField(
  family: string,
  draft: PolicyChangeDraft,
  organizationId: string,
): Promise<unknown> {
  return send(
    clinicalCatalogPost(
      `/api/v1/clinical-catalog/dictionaries/${encodeURIComponent(family)}/versions`,
      organizationId,
      {
        fields: [
          {
            code: draft.code.trim(),
            label: { text: draft.value.trim(), languageTag: 'en' },
            requiredness: 'OPTIONAL',
            allowedValues: [],
          },
        ],
      },
    ),
  );
}

/** Define a new diagnosis-catalog version containing the drafted code. */
export function defineDiagnosisEntry(
  key: string,
  draft: PolicyChangeDraft,
  organizationId: string,
): Promise<unknown> {
  return send(
    clinicalCatalogPost(
      `/api/v1/clinical-catalog/diagnosis/${encodeURIComponent(key)}/versions`,
      organizationId,
      {
        codes: [
          {
            code: draft.code.trim(),
            originalText: { text: draft.value.trim(), languageTag: 'en' },
          },
        ],
      },
    ),
  );
}

/** Parameters for approving one clinical-catalog version. */
interface ApproveClinicalCatalogParams {
  kind: ClinicalCatalogKind;
  key: string;
  version: number;
  note: string;
  organizationId: string;
}

/** Approve one clinical-catalog version (dictionary or diagnosis). */
export function approveClinicalCatalogVersion(params: ApproveClinicalCatalogParams): Promise<unknown> {
  const segment = CATALOG_SEGMENT[params.kind];
  return send(
    clinicalCatalogPost(
      `/api/v1/clinical-catalog/${segment}/${encodeURIComponent(params.key)}/versions/${params.version}/approve`,
      params.organizationId,
      { note: params.note },
    ),
  );
}

/** Approve one clinical-dictionary version. */
export function approveDictionaryVersion(
  key: string,
  version: number,
  note: string,
  organizationId: string,
): Promise<unknown> {
  return approveClinicalCatalogVersion({ kind: 'dictionaries', key, version, note, organizationId });
}

/** Approve one diagnosis-catalog version. */
export function approveDiagnosisVersion(
  key: string,
  version: number,
  note: string,
  organizationId: string,
): Promise<unknown> {
  return approveClinicalCatalogVersion({ kind: 'diagnosis', key, version, note, organizationId });
}

/** Read the effective entries of one field-dictionary catalog family (legacy endpoint). */
export function listDictionaryFamily(
  family: string,
  organizationId: string,
): Promise<CatalogEntryResponse[]> {
  // Kept for compatibility; clinical-catalog versioned history is preferred.
  const base = buildRequestDescriptor('GET', '/api/v1/catalogs/{family}', { activeOrganization: organizationId });
  return send<CatalogEntryResponse[]>({ ...base, url: `/api/v1/catalogs/${encodeURIComponent(family)}` });
}
