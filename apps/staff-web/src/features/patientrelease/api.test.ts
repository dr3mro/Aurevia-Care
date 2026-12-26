import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { send, TransportError } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  authorizeRelease,
  correctRelease,
  getRelease,
  getReleaseHistory,
  liftReleaseHold,
  withdrawRelease,
} from './api';
import type { PatientRelease, ReleaseEvent } from './domain';
import { must } from '../../../tests/must';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function descriptorAt(call: number): RequestDescriptor {
  return must(sendMock.mock.calls[call])[0];
}

function release(overrides: Partial<PatientRelease> = {}): PatientRelease {
  return {
    id: 'rel-1',
    organizationId: 'org-1',
    patientId: 'pat-1',
    revisionId: 'rev-1',
    revisionVersion: 2,
    issuingOrganizationId: 'org-issuer',
    policyVersion: 3,
    kind: 'IMMEDIATE',
    state: 'AUTHORIZED',
    effectiveFrom: '2026-01-01T00:00:00Z',
    holdReason: null,
    holdExpiresAt: null,
    reviewedBy: null,
    reviewedAt: null,
    supersedesId: null,
    version: 1,
    createdBy: 'user-1',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function event(overrides: Partial<ReleaseEvent> = {}): ReleaseEvent {
  return {
    id: 'ev-1',
    releaseId: 'rel-1',
    action: 'AUTHORIZED',
    fromState: null,
    toState: 'AUTHORIZED',
    reason: null,
    actorId: 'user-1',
    occurredAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('patient release API', () => {
  it('authorizes a release with idempotency key and body', async () => {
    sendMock.mockResolvedValueOnce(release());
    const result = await authorizeRelease(
      {
        revisionId: 'rev-1',
        revisionVersion: 2,
        patientId: 'pat-1',
        policyVersion: 3,
        kind: 'IMMEDIATE',
        effectiveFrom: null,
        holdReason: null,
        holdExpiresAt: null,
      },
      'org-1',
      'idem-1',
    );
    expect(result.id).toBe('rel-1');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/releases');
    expect(request.headers['X-Active-Organization']).toBe('org-1');
    expect(request.headers['Idempotency-Key']).toBe('idem-1');
    expect(request.body).toMatchObject({
      revisionId: 'rev-1',
      revisionVersion: 2,
      patientId: 'pat-1',
      policyVersion: 3,
      kind: 'IMMEDIATE',
    });
  });

  it('lifts a hold with If-Match and note', async () => {
    sendMock.mockResolvedValueOnce(release({ state: 'AUTHORIZED', kind: 'HOLD' }));
    const result = await liftReleaseHold('rel/1', 4, { note: 'Reviewed' }, { organizationId: 'org-1', idempotencyKey: 'idem-lift' });
    expect(result.state).toBe('AUTHORIZED');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/releases/rel%2F1/lift-hold');
    expect(request.headers['If-Match']).toBe('4');
    expect(request.headers['Idempotency-Key']).toBe('idem-lift');
    expect(request.headers['X-Active-Organization']).toBe('org-1');
    expect(request.body).toEqual({ note: 'Reviewed' });
  });

  it('withdraws a release with If-Match and reason', async () => {
    sendMock.mockResolvedValueOnce(release({ state: 'WITHDRAWN' }));
    const result = await withdrawRelease('rel-1', 2, { reason: 'Wrong report' }, { organizationId: 'org-1', idempotencyKey: 'idem-wd' });
    expect(result.state).toBe('WITHDRAWN');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/releases/rel-1/withdraw');
    expect(request.headers['If-Match']).toBe('2');
    expect(request.headers['Idempotency-Key']).toBe('idem-wd');
    expect(request.body).toEqual({ reason: 'Wrong report' });
  });

  it('corrects a release with If-Match and corrected revision', async () => {
    sendMock.mockResolvedValueOnce(release({ id: 'rel-2', supersedesId: 'rel-1' }));
    const result = await correctRelease(
      'rel-1',
      3,
      { correctedRevisionId: 'rev-2', correctedRevisionVersion: 3, reason: 'Fixed value' },
      { organizationId: 'org-1', idempotencyKey: 'idem-corr' },
    );
    expect(result.supersedesId).toBe('rel-1');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/releases/rel-1/correct');
    expect(request.headers['If-Match']).toBe('3');
    expect(request.headers['Idempotency-Key']).toBe('idem-corr');
    expect(request.body).toEqual({
      correctedRevisionId: 'rev-2',
      correctedRevisionVersion: 3,
      reason: 'Fixed value',
    });
  });

  it('reads a release by id', async () => {
    sendMock.mockResolvedValueOnce(release());
    const result = await getRelease('rel-1', 'org-1');
    expect(result.id).toBe('rel-1');
    expect(sendMock.mock.calls[0]).toHaveLength(1);
    const request = descriptorAt(0);
    expect(request.method).toBe('GET');
    expect(request.url).toBe('/api/v1/releases/rel-1');
    expect(request.headers['X-Active-Organization']).toBe('org-1');
  });

  it('forwards AbortSignal to getRelease when supplied', async () => {
    sendMock.mockResolvedValueOnce(release());
    const controller = new AbortController();
    await getRelease('rel-1', 'org-1', controller.signal);
    expect(sendMock.mock.calls[0]?.[1]).toEqual({ signal: controller.signal });
  });

  it('reads release history', async () => {
    sendMock.mockResolvedValueOnce([event(), event({ id: 'ev-2', action: 'LIFT_HOLD' })]);
    const result = await getReleaseHistory('rel-1', 'org-1');
    expect(result).toHaveLength(2);
    expect(result[1]?.action).toBe('LIFT_HOLD');
    expect(sendMock.mock.calls[0]).toHaveLength(1);
    const request = descriptorAt(0);
    expect(request.method).toBe('GET');
    expect(request.url).toBe('/api/v1/releases/rel-1/history');
  });

  it('forwards AbortSignal to getReleaseHistory when supplied', async () => {
    sendMock.mockResolvedValueOnce([event()]);
    const controller = new AbortController();
    await getReleaseHistory('rel-1', 'org-1', controller.signal);
    expect(sendMock.mock.calls[0]?.[1]).toEqual({ signal: controller.signal });
  });

  it('throws INVALID_RESPONSE for malformed non-array history payload', async () => {
    sendMock.mockResolvedValueOnce({ nope: true });
    await expect(getReleaseHistory('rel-1', 'org-1')).rejects.toMatchObject({
      name: 'TransportError',
      kind: 'server',
      code: 'INVALID_RESPONSE',
    });
  });

  it('rejects malformed release payloads', async () => {
    sendMock.mockResolvedValueOnce({ bad: true });
    await expect(getRelease('rel-1', 'org-1')).rejects.toBeInstanceOf(TransportError);
  });

  it('rejects malformed authorize response', async () => {
    sendMock.mockResolvedValueOnce(null);
    await expect(
      authorizeRelease(
        {
          revisionId: 'rev-1',
          revisionVersion: 1,
          patientId: 'pat-1',
          policyVersion: 1,
          kind: 'IMMEDIATE',
          effectiveFrom: null,
          holdReason: null,
          holdExpiresAt: null,
        },
        'org-1',
        'idem-1',
      ),
    ).rejects.toMatchObject({ kind: 'server' });
  });

  it('rejects malformed lift/withdraw/correct responses', async () => {
    sendMock.mockResolvedValue({ bad: true });
    await expect(liftReleaseHold('rel-1', 1, { note: 'n' }, { organizationId: 'org-1', idempotencyKey: 'i1' })).rejects.toBeInstanceOf(
      TransportError,
    );
    await expect(withdrawRelease('rel-1', 1, { reason: 'r' }, { organizationId: 'org-1', idempotencyKey: 'i2' })).rejects.toBeInstanceOf(
      TransportError,
    );
    await expect(
      correctRelease('rel-1', 1, { correctedRevisionId: 'r', correctedRevisionVersion: 2, reason: 'x' }, { organizationId: 'org-1', idempotencyKey: 'i3' }),
    ).rejects.toBeInstanceOf(TransportError);
  });
});
