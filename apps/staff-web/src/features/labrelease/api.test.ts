import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  authorizeRelease,
  correctRelease,
  readRelease,
  readReleaseHistory,
  withdrawRelease,
} from './api';
import type { ReleasedReportView } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function lastCall(): RequestDescriptor {
  const call = sendMock.mock.calls.at(-1);
  if (!call) {
    throw new Error('missing call');
  }
  return call[0];
}

function lastOptions(): unknown {
  const call = sendMock.mock.calls.at(-1);
  if (!call) {
    throw new Error('missing call');
  }
  return call[1];
}

const org = '11111111-1111-1111-1111-111111111111';
const view: ReleasedReportView = {
  releaseId: 'rel-1',
  revisionId: 'rev-1',
  revisionVersion: 2,
  releaseVersion: 1,
  releaseState: 'AUTHORIZED',
  issuingOrganizationId: 'org-1',
  effectiveFrom: '2026-11-21T10:00:00Z',
  patientVisibleNow: true,
  correctionContext: null,
  withdrawalNotice: null,
};

describe('labrelease api', () => {
  it('authorizes a release with Idempotency-Key and policy payload', async () => {
    sendMock.mockResolvedValueOnce(view);
    await expect(
      authorizeRelease(
        {
          reportId: 'r-1',
          revisionId: 'rev-1',
          revisionVersion: 2,
          patientId: '22222222-2222-2222-2222-222222222222',
          policy: {
            policyVersion: 1,
            patientKind: 'IMMEDIATE',
            patientDelay: 'PT0S',
          },
        },
        org,
      ),
    ).resolves.toEqual(view);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/releases');
    expect(d.headers['X-Active-Organization']).toBe(org);
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { policy: { patientKind: string } }).policy.patientKind).toBe('IMMEDIATE');
  });

  it('reads release without signal', async () => {
    sendMock.mockResolvedValueOnce(view);
    await expect(readRelease('rel/1', org)).resolves.toEqual(view);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/releases/rel%2F1');
    expect(d.headers['X-Active-Organization']).toBe(org);
    expect(lastOptions()).toBeUndefined();
  });

  it('forwards AbortSignal when reading a release', async () => {
    const controller = new AbortController();
    sendMock.mockResolvedValueOnce(view);
    await expect(readRelease('rel-1', org, controller.signal)).resolves.toEqual(view);
    expect(lastOptions()).toEqual({ signal: controller.signal });
  });

  it('reads history without signal', async () => {
    sendMock.mockResolvedValueOnce([]);
    await expect(readReleaseHistory('rel-1', org)).resolves.toEqual([]);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/history');
    expect(lastOptions()).toBeUndefined();
  });

  it('forwards AbortSignal when reading release history', async () => {
    const controller = new AbortController();
    sendMock.mockResolvedValueOnce([]);
    await expect(readReleaseHistory('rel-1', org, controller.signal)).resolves.toEqual([]);
    expect(lastOptions()).toEqual({ signal: controller.signal });
  });

  it('corrects release with If-Match and idempotency', async () => {
    const corrected: ReleasedReportView = {
      ...view,
      revisionId: 'rev-2',
      revisionVersion: 3,
      releaseState: 'CORRECTED',
    };
    sendMock.mockResolvedValueOnce(corrected);
    await expect(
      correctRelease('rel-1', { correctedRevisionId: 'rev-2', correctedRevisionVersion: 3, reason: 'fix' }, 1, org),
    ).resolves.toEqual(corrected);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/correct');
    expect(d.headers['If-Match']).toBe('1');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { reason: string }).reason).toBe('fix');
  });

  it('withdraws release with If-Match and idempotency', async () => {
    const withdrawn: ReleasedReportView = {
      ...view,
      releaseState: 'WITHDRAWN',
      patientVisibleNow: false,
      withdrawalNotice: 'Report withdrawn: bad',
    };
    sendMock.mockResolvedValueOnce(withdrawn);
    await expect(withdrawRelease('rel-1', { reason: 'bad' }, 1, org)).resolves.toEqual(withdrawn);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/withdraw');
    expect(d.headers['If-Match']).toBe('1');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { reason: string }).reason).toBe('bad');
  });

  it('accepts ReleasedReportView responses omitting optional releaseVersion', async () => {
    const legacy: ReleasedReportView = {
      releaseId: 'rel-2',
      revisionId: 'rev-2',
      revisionVersion: 1,
      releaseState: 'HELD',
      issuingOrganizationId: 'org-1',
      effectiveFrom: '2026-11-21T10:00:00Z',
      patientVisibleNow: false,
      correctionContext: null,
      withdrawalNotice: null,
    };
    sendMock.mockResolvedValueOnce(legacy);
    await expect(readRelease('rel-2', org)).resolves.toEqual(legacy);
  });
});
