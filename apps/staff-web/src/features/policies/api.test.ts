import { defined } from '../../components/invariant';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { ConfigurationVersion } from '../admin/domain';
import {
  approveClinicalCatalogVersion,
  approveDiagnosisVersion,
  approveDictionaryVersion,
  approvePolicyVersion,
  asPolicyTransportError,
  defineDiagnosisEntry,
  defineDictionaryField,
  getClinicalCatalogHistory,
  getPolicyHistory,
  isValidCatalogFamily,
  isValidConfigKey,
  listDictionaryFamily,
  loadClinicalCatalogVersions,
  loadDiagnosisVersions,
  loadDictionaryVersions,
  loadPolicyVersions,
  proposePolicyVersion,
  toClinicalCatalogVersions,
  toDictionaryVersions,
  toPolicyVersions,
} from './api';
import { EMPTY_POLICY_DRAFT, encodePolicyValue } from './domain';
import { alphaOrganizationId, holdReleaseKey, templateKey } from './fixtures';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

/** Read the descriptor sent at one call index. */
function descriptorAt(call: number): RequestDescriptor {
  return defined(sendMock.mock.calls[call], 'expected value')[0];
}

/** A fully populated administration configuration row. */
function configRow(overrides: Partial<ConfigurationVersion> = {}): ConfigurationVersion {
  return {
    organizationId: alphaOrganizationId,
    key: holdReleaseKey,
    facilityCode: 'MAIN',
    version: 3,
    value: 'Synthetic policy value',
    effectiveFrom: '2026-04-01',
    approved: true,
    approver: 'Synthetic named approver',
    ...overrides,
  };
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('toPolicyVersions', () => {
  it('maps approval, approver and the derived release mode', () => {
    const pending: ConfigurationVersion = {
      organizationId: alphaOrganizationId,
      key: holdReleaseKey,
      facilityCode: 'MAIN',
      version: 4,
      value: 'Synthetic pending policy value',
      effectiveFrom: '2026-04-01',
      approved: false,
    };
    const rows = toPolicyVersions([configRow(), pending], holdReleaseKey);
    expect(rows[0]).toEqual({
      organizationId: alphaOrganizationId,
      key: holdReleaseKey,
      version: 3,
      value: 'Synthetic policy value',
      effectiveFrom: '2026-04-01',
      approval: 'approved',
      approver: 'Synthetic named approver',
      mode: 'hold',
    });
    expect(rows[1]?.approval).toBe('pending');
    expect(rows[1]).not.toHaveProperty('approver');
  });

  it('defaults the mode for a template key', () => {
    expect(toPolicyVersions([configRow()], templateKey('soap'))[0]?.mode).toBe('immediate');
  });

  it('recovers the encoded mode, reason, expiry and named approver', () => {
    const encoded = encodePolicyValue({
      ...EMPTY_POLICY_DRAFT,
      value: 'Synthetic encoded value',
      approver: 'Synthetic named approver',
      mode: 'hold',
      reason: 'Synthetic review reason',
      expiry: '2026-08-01',
    });
    const row = toPolicyVersions([configRow({ value: encoded })], holdReleaseKey)[0];
    expect(row?.value).toBe('Synthetic encoded value');
    expect(row?.mode).toBe('hold');
    expect(row?.reason).toBe('Synthetic review reason');
    expect(row?.expiry).toBe('2026-08-01');
    expect(row?.proposedBy).toBe('Synthetic named approver');
  });
});

describe('toDictionaryVersions', () => {
  it('maps a populated catalog entry with its approver and civil date', () => {
    const rows = toDictionaryVersions(
      [
        {
          family: 'obstetric_history',
          code: 'LMP',
          version: 2,
          value: 'Synthetic LMP meaning',
          effectiveFrom: '2026-04-01T00:00:00Z',
          approvedBy: 'Synthetic steward',
        },
      ],
      'obstetric_history',
      alphaOrganizationId,
    );
    expect(rows[0]).toEqual({
      organizationId: alphaOrganizationId,
      key: 'obstetric_history.LMP',
      version: 2,
      value: 'Synthetic LMP meaning',
      effectiveFrom: '2026-04-01',
      approval: 'approved',
      approver: 'Synthetic steward',
    });
  });

  it('uses explicit fallbacks for a sparse catalog entry', () => {
    expect(
      toDictionaryVersions([{}], 'obstetric_history', alphaOrganizationId)[0],
    ).toEqual({
      organizationId: alphaOrganizationId,
      key: 'obstetric_history.',
      version: 0,
      value: '',
      effectiveFrom: '',
      approval: 'approved',
    });
  });
});

describe('toClinicalCatalogVersions', () => {
  it('maps approved and pending dictionary versions defensively', () => {
    const rows = toClinicalCatalogVersions(
      [
        {
          version: 2,
          entries: [
            { code: 'LMP', label: { text: 'Last menstrual period', languageTag: 'en' }, requiredness: 'REQUIRED', allowedValues: [] },
          ],
          author: 'Synthetic author',
          approval: { approver: 'Synthetic approver', approvedAt: '2026-04-01T00:00:00Z', note: 'ok' },
        },
        { version: 1, entries: [], author: 'Synthetic drafter', approval: null },
      ],
      'obstetric_history',
      alphaOrganizationId,
      'dictionaries',
    );
    expect(rows[0]).toEqual({
      organizationId: alphaOrganizationId,
      key: 'obstetric_history',
      version: 2,
      value: 'LMP: Last menstrual period',
      effectiveFrom: '',
      approval: 'approved',
      approver: 'Synthetic approver',
      proposedBy: 'Synthetic author',
    });
    expect(rows[1]?.approval).toBe('pending');
    expect(rows[1]).not.toHaveProperty('approver');
    expect(rows[1]?.proposedBy).toBe('Synthetic drafter');
    expect(rows[1]?.value).toBe('');
  });

  it('maps diagnosis entries and handles missing optional fields', () => {
    const rows = toClinicalCatalogVersions(
      [
        {
          version: 1,
          entries: [{ code: 'A00', originalText: { text: 'Cholera', languageTag: 'en' } }],
          author: 'Synthetic clinician',
          approval: { approver: 'Synthetic reviewer', approvedAt: '2026-05-01T00:00:00Z', note: null },
        },
      ],
      'diagnosis-icd10',
      alphaOrganizationId,
      'diagnosis',
    );
    expect(rows[0]?.value).toBe('A00: Cholera');
    expect(rows[0]?.approval).toBe('approved');
  });

  it('falls back safely for null/missing/odd entries', () => {
    expect(toClinicalCatalogVersions(null, 'k', alphaOrganizationId, 'dictionaries')).toEqual([]);
    expect(toClinicalCatalogVersions(undefined, 'k', alphaOrganizationId, 'diagnosis')).toEqual([]);
    const rows = toClinicalCatalogVersions(
      [
        { version: undefined, entries: null, author: null, approval: null },
        { version: 3, entries: [null, 'raw', { code: 'X' }], author: '', approval: { approver: '', approvedAt: null, note: null } },
      ],
      'k',
      alphaOrganizationId,
      'dictionaries',
    );
    expect(rows[0]?.version).toBe(0);
    expect(rows[0]?.value).toBe('');
    expect(rows[0]).not.toHaveProperty('proposedBy');
    expect(rows[1]?.value).toBe('null; raw; X');
    expect(rows[1]?.approval).toBe('approved');
    expect(rows[1]).not.toHaveProperty('approver');
  });

  it('summarizes dictionary entry fallbacks (label text only, code only, unstructured)', () => {
    const rows = toClinicalCatalogVersions(
      [
        {
          version: 1,
          entries: [
            { label: { text: 'Only label' } },
            { code: 'ONLY' },
            { foo: 'bar' },
          ],
          author: 'a',
          approval: null,
        },
      ],
      'k',
      alphaOrganizationId,
      'dictionaries',
    );
    expect(rows[0]?.value).toBe('Only label; ONLY; {"foo":"bar"}');
  });

  it('summarizes diagnosis entry fallbacks (original text only, code only, unstructured)', () => {
    const rows = toClinicalCatalogVersions(
      [
        {
          version: 1,
          entries: [
            { originalText: { text: 'Only text' } },
            { code: 'ONLY' },
            { foo: 'bar' },
          ],
          author: 'a',
          approval: null,
        },
      ],
      'k',
      alphaOrganizationId,
      'diagnosis',
    );
    expect(rows[0]?.value).toBe('Only text; ONLY; {"foo":"bar"}');
  });
});

describe('read commands', () => {
  it('reads configuration history through the contract path', async () => {
    const response = { key: holdReleaseKey, entries: [] };
    sendMock.mockResolvedValueOnce(response);
    expect(await getPolicyHistory(holdReleaseKey, alphaOrganizationId)).toBe(response);
    expect(descriptorAt(0)).toMatchObject({
      method: 'GET',
      url: `/api/v1/configuration/${encodeURIComponent(holdReleaseKey)}/history`,
      headers: { 'X-Active-Organization': alphaOrganizationId },
    });
  });

  it('reads legacy catalog family through the contract path', async () => {
    sendMock.mockResolvedValueOnce([]);
    expect(await listDictionaryFamily('obstetric_history', alphaOrganizationId)).toEqual([]);
    expect(descriptorAt(0)).toMatchObject({
      method: 'GET',
      url: '/api/v1/catalogs/obstetric_history',
    });
  });

  it('reads clinical-dictionary history through the clinical-catalog path', async () => {
    sendMock.mockResolvedValueOnce([]);
    expect(await getClinicalCatalogHistory('dictionaries', 'obstetric_history', alphaOrganizationId)).toEqual([]);
    expect(descriptorAt(0)).toMatchObject({
      method: 'GET',
      url: '/api/v1/clinical-catalog/dictionaries/obstetric_history/history',
      headers: { 'X-Active-Organization': alphaOrganizationId },
    });
  });

  it('reads diagnosis history through the clinical-catalog path', async () => {
    sendMock.mockResolvedValueOnce([]);
    expect(await getClinicalCatalogHistory('diagnosis', 'diagnosis-icd10', alphaOrganizationId)).toEqual([]);
    expect(descriptorAt(0)).toMatchObject({
      method: 'GET',
      url: '/api/v1/clinical-catalog/diagnosis/diagnosis-icd10/history',
    });
  });

  it('projects loaded policy history into display versions', async () => {
    sendMock.mockResolvedValueOnce({
      key: holdReleaseKey,
      entries: [configRow({ version: 1, effectiveFrom: '2026-03-01T00:00:00Z' })],
    });
    const versions = await loadPolicyVersions(holdReleaseKey, alphaOrganizationId);
    expect(versions[0]?.version).toBe(1);
    expect(versions[0]?.effectiveFrom).toBe('2026-03-01');
    expect(versions[0]?.mode).toBe('hold');
  });

  it('projects clinical-dictionary history into display versions', async () => {
    sendMock.mockResolvedValueOnce([
      { version: 1, entries: [{ code: 'GRAVIDA', label: { text: 'Gravida', languageTag: 'en' }, requiredness: 'OPTIONAL', allowedValues: [] }], author: 'a', approval: { approver: 'b', approvedAt: '2026-01-01T00:00:00Z', note: '' } },
    ]);
    const versions = await loadDictionaryVersions('obstetric_history', alphaOrganizationId);
    expect(versions[0]?.key).toBe('obstetric_history');
    expect(versions[0]?.value).toBe('GRAVIDA: Gravida');
    expect(versions[0]?.approval).toBe('approved');
  });

  it('projects diagnosis history into display versions', async () => {
    sendMock.mockResolvedValueOnce([
      { version: 2, entries: [{ code: 'B01', originalText: { text: 'Varicella', languageTag: 'en' } }], author: 'a', approval: null },
    ]);
    const versions = await loadDiagnosisVersions('diagnosis-icd10', alphaOrganizationId);
    expect(versions[0]?.key).toBe('diagnosis-icd10');
    expect(versions[0]?.value).toBe('B01: Varicella');
    expect(versions[0]?.approval).toBe('pending');
  });

  it('loads clinical-catalog versions via the generic loader', async () => {
    sendMock.mockResolvedValueOnce([{ version: 1, entries: [], author: 'a', approval: null }]);
    const versions = await loadClinicalCatalogVersions('diagnosis', 'dx', alphaOrganizationId);
    expect(versions).toHaveLength(1);
    expect(descriptorAt(0).url).toBe('/api/v1/clinical-catalog/diagnosis/dx/history');
  });
});

describe('write commands', () => {
  const draft = { ...EMPTY_POLICY_DRAFT, value: 'Synthetic new value', effectiveFrom: '2026-07-01', code: 'LMP' };

  it('proposes a version with a UTC effective instant', async () => {
    sendMock.mockResolvedValueOnce({ version: 4 });
    await proposePolicyVersion(holdReleaseKey, draft, alphaOrganizationId);
    expect(descriptorAt(0)).toMatchObject({
      method: 'POST',
      url: '/api/v1/configuration',
      body: { key: holdReleaseKey, value: encodePolicyValue(draft), effectiveFrom: '2026-07-01T00:00:00Z' },
    });
  });

  it('approves a version with a note', async () => {
    sendMock.mockResolvedValueOnce({ version: 4 });
    await approvePolicyVersion(holdReleaseKey, 4, 'Synthetic approval note', alphaOrganizationId);
    expect(descriptorAt(0).url).toBe(
      `/api/v1/configuration/${encodeURIComponent(holdReleaseKey)}/versions/4/approve`,
    );
    expect(descriptorAt(0).body).toEqual({ note: 'Synthetic approval note' });
  });

  it('defines a clinical-dictionary version with the real field shape', async () => {
    sendMock.mockResolvedValueOnce(1);
    await defineDictionaryField('obstetric_history', draft, alphaOrganizationId);
    expect(descriptorAt(0)).toMatchObject({
      method: 'POST',
      url: '/api/v1/clinical-catalog/dictionaries/obstetric_history/versions',
      headers: { 'X-Active-Organization': alphaOrganizationId },
    });
    expect(descriptorAt(0).body).toEqual({
      fields: [
        {
          code: 'LMP',
          label: { text: 'Synthetic new value', languageTag: 'en' },
          requiredness: 'OPTIONAL',
          allowedValues: [],
        },
      ],
    });
    expect(typeof descriptorAt(0).headers['Idempotency-Key']).toBe('string');
  });

  it('defines a diagnosis-catalog version with the real code shape', async () => {
    sendMock.mockResolvedValueOnce(1);
    await defineDiagnosisEntry('diagnosis-icd10', { ...draft, code: 'A00' }, alphaOrganizationId);
    expect(descriptorAt(0)).toMatchObject({
      method: 'POST',
      url: '/api/v1/clinical-catalog/diagnosis/diagnosis-icd10/versions',
    });
    expect(descriptorAt(0).body).toEqual({
      codes: [
        {
          code: 'A00',
          originalText: { text: 'Synthetic new value', languageTag: 'en' },
        },
      ],
    });
  });

  it('approves a clinical-dictionary version', async () => {
    sendMock.mockResolvedValueOnce({});
    await approveDictionaryVersion('obstetric_history', 2, 'note', alphaOrganizationId);
    expect(descriptorAt(0).url).toBe('/api/v1/clinical-catalog/dictionaries/obstetric_history/versions/2/approve');
    expect(descriptorAt(0).body).toEqual({ note: 'note' });
  });

  it('approves a diagnosis-catalog version', async () => {
    sendMock.mockResolvedValueOnce({});
    await approveDiagnosisVersion('diagnosis-icd10', 3, '', alphaOrganizationId);
    expect(descriptorAt(0).url).toBe('/api/v1/clinical-catalog/diagnosis/diagnosis-icd10/versions/3/approve');
    expect(descriptorAt(0).body).toEqual({ note: '' });
  });

  it('approves via the generic clinical-catalog helper', async () => {
    sendMock.mockResolvedValueOnce({});
    await approveClinicalCatalogVersion({ kind: 'diagnosis', key: 'dx', version: 1, note: 'n', organizationId: alphaOrganizationId });
    expect(descriptorAt(0).url).toBe('/api/v1/clinical-catalog/diagnosis/dx/versions/1/approve');
  });
});

describe('re-exported validation and error helpers', () => {
  it('validates bounded keys and families', () => {
    expect(isValidConfigKey('release.hold')).toBe(true);
    expect(isValidConfigKey('!')).toBe(false);
    expect(isValidCatalogFamily('obstetric_history')).toBe(true);
    expect(isValidCatalogFamily('Upper')).toBe(false);
  });

  it('preserves a typed transport error and normalizes other failures', () => {
    const typed = new TransportError('forbidden', {
      correlationId: 'corr-1',
      code: undefined,
      retryAfterSeconds: undefined,
    });
    expect(asPolicyTransportError(typed)).toBe(typed);
    expect(asPolicyTransportError(new Error('synthetic')).kind).toBe('server');
  });
});
