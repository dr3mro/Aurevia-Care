import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { correctRelease, readRelease, readReleaseHistory, withdrawRelease } from './api';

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
const org = '11111111-1111-1111-1111-111111111111';
const view = {
  releaseId: 'rel-1',
  revisionId: 'rev-1',
  revisionVersion: 2,
  releaseState: 'RELEASED',
  issuingOrganizationId: 'org-1',
  effectiveFrom: '2026-11-21T10:00:00Z',
  patientVisibleNow: true,
  correctionContext: null,
  withdrawalNotice: null,
};

describe('labrelease api', () => {
  it('reads release', async () => {
    sendMock.mockResolvedValueOnce(view);
    await expect(readRelease('rel/1', org)).resolves.toEqual(view);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/releases/rel%2F1');
    expect(d.headers['X-Active-Organization']).toBe(org);
  });

  it('reads history', async () => {
    sendMock.mockResolvedValueOnce([]);
    await expect(readReleaseHistory('rel-1', org)).resolves.toEqual([]);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/history');
  });

  it('corrects release with If-Match and idempotency', async () => {
    sendMock.mockResolvedValueOnce(view);
    await correctRelease('rel-1', { correctedRevisionId: 'rev-2', correctedRevisionVersion: 2, reason: 'fix' }, 2, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/correct');
    expect(d.headers['If-Match']).toBe('2');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { reason: string }).reason).toBe('fix');
  });

  it('withdraws release with If-Match and idempotency', async () => {
    sendMock.mockResolvedValueOnce(view);
    await withdrawRelease('rel-1', { reason: 'bad' }, 3, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/releases/rel-1/withdraw');
    expect(d.headers['If-Match']).toBe('3');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { reason: string }).reason).toBe('bad');
  });
});
