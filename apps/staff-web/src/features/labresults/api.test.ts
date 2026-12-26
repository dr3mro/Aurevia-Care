import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  correctReport,
  enterReportInError,
  enterResults,
  readAccession,
  readReport,
  verifyReport,
} from './api';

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
const report = {
  reportId: 'r-1',
  version: 1,
  supersedesVersion: null,
  state: 'preliminary',
  patientId: 'p-1',
  specimenId: 's-1',
  orderId: 'o-1',
  actor: 'a1',
  verifier: null,
  effectiveAt: '2026-11-21T10:00:00Z',
  reason: null,
  observations: [],
};

describe('labresults api', () => {
  it('reads report by id without signal', async () => {
    sendMock.mockResolvedValueOnce(report);
    await expect(readReport('r/1', org)).resolves.toEqual(report);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/results/r%2F1');
    expect(d.headers['X-Active-Organization']).toBe(org);
    expect(lastOptions()).toBeUndefined();
  });

  it('forwards AbortSignal when reading a report', async () => {
    const controller = new AbortController();
    sendMock.mockResolvedValueOnce(report);
    await expect(readReport('r-1', org, controller.signal)).resolves.toEqual(report);
    expect(lastOptions()).toEqual({ signal: controller.signal });
  });

  it('enters results with idempotency key and non-null escalation', async () => {
    sendMock.mockResolvedValueOnce(report);
    await enterResults('s-1', {
      patientId: 'p-1',
      accessionNo: 'A1',
      accessionIssuer: 'I1',
      expectedVersion: 1,
      owner: 'o',
      queue: 'q',
      dueAfter: null,
      escalation: 'PHONE',
      observations: [],
    }, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/results/s-1');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((d.body as { patientId: string }).patientId).toBe('p-1');
    expect((d.body as { escalation: string }).escalation).toBe('PHONE');
  });

  it('verifies report', async () => {
    sendMock.mockResolvedValueOnce(report);
    await verifyReport('r-1', { patientId: 'p', accessionNo: 'a', accessionIssuer: 'i', expectedVersion: 1, owner: 'o', queue: 'q', reason: null }, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/results/r-1/verify');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('corrects report', async () => {
    sendMock.mockResolvedValueOnce(report);
    await correctReport('r-1', { patientId: 'p', accessionNo: 'a', accessionIssuer: 'i', expectedVersion: 1, owner: 'o', queue: 'q', reason: 'why' }, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/results/r-1/correct');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('enters report in error', async () => {
    sendMock.mockResolvedValueOnce(report);
    await enterReportInError('r-1', { patientId: 'p', accessionNo: 'a', accessionIssuer: 'i', expectedVersion: 1, owner: 'o', queue: 'q', reason: 'bad' }, org);
    const d = lastCall();
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/lab/results/r-1/error');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reads accession with state and without signal', async () => {
    const acc = {
      accession: {
        id: 's-1',
        accessionNo: 'A',
        accessionIssuer: 'I',
        patientId: 'p',
        version: 1,
        state: 'collected' as const,
      },
    };
    sendMock.mockResolvedValueOnce(acc);
    await expect(readAccession('s-1', org)).resolves.toEqual(acc);
    const d = lastCall();
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/lab/accessions/s-1');
    expect(lastOptions()).toBeUndefined();
  });

  it('forwards AbortSignal when reading an accession', async () => {
    const controller = new AbortController();
    const acc = {
      accession: {
        id: 's-1',
        accessionNo: 'A',
        accessionIssuer: 'I',
        patientId: 'p',
        version: 2,
        state: 'received' as const,
      },
    };
    sendMock.mockResolvedValueOnce(acc);
    await expect(readAccession('s-1', org, controller.signal)).resolves.toEqual(acc);
    expect(lastOptions()).toEqual({ signal: controller.signal });
  });
});
