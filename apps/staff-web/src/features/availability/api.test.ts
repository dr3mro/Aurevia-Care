import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { addAvailability, createResource, createVisitType, listResources } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const orgId = 'org-1';

function descriptorAt(call: number): RequestDescriptor {
  const value = sendMock.mock.calls[call]?.[0];
  if (value === undefined) {
    throw new Error('Expected descriptor');
  }
  return value;
}

describe('scheduling administration api', () => {
  it('lists resources with facilityCode query and tenant header', async () => {
    sendMock.mockResolvedValueOnce([{ code: 'DR_1' }]);

    await expect(listResources('MAIN FAC', orgId)).resolves.toEqual([{ code: 'DR_1' }]);

    const descriptor = descriptorAt(0);
    expect(descriptor.method).toBe('GET');
    expect(descriptor.url).toBe('/api/v1/scheduling/resources?facilityCode=MAIN+FAC');
    expect(descriptor.headers['X-Active-Organization']).toBe(orgId);
  });

  it('creates a resource with idempotency key and JSON body', async () => {
    sendMock.mockResolvedValueOnce({ id: 'r1' });

    await createResource({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr 1' }, orgId);

    const descriptor = descriptorAt(0);
    expect(descriptor.method).toBe('POST');
    expect(descriptor.url).toBe('/api/v1/scheduling/resources');
    expect(descriptor.headers['X-Active-Organization']).toBe(orgId);
    expect(descriptor.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(descriptor.body).toEqual({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr 1' });
  });

  it('creates a visit type with idempotency key and JSON body', async () => {
    sendMock.mockResolvedValueOnce({ code: 'FOLLOW_UP', durationMinutes: 30 });

    await createVisitType({ code: 'FOLLOW_UP', durationMinutes: 30 }, orgId);

    const descriptor = descriptorAt(0);
    expect(descriptor.method).toBe('POST');
    expect(descriptor.url).toBe('/api/v1/scheduling/visit-types');
    expect(descriptor.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(descriptor.body).toEqual({ code: 'FOLLOW_UP', durationMinutes: 30 });
  });

  it('adds availability with encoded resource code path and idempotency key', async () => {
    sendMock.mockResolvedValueOnce({ resourceCode: 'DR/1' });

    await addAvailability('DR/1', { weekday: 7, startLocal: '02:30', endLocal: '03:00' }, orgId);

    const descriptor = descriptorAt(0);
    expect(descriptor.method).toBe('POST');
    expect(descriptor.url).toBe('/api/v1/scheduling/resources/DR%2F1/availability');
    expect(descriptor.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(descriptor.body).toEqual({ weekday: 7, startLocal: '02:30', endLocal: '03:00' });
  });

  it('propagates typed transport errors unchanged', async () => {
    const failure = new TransportError('conflict', { correlationId: 'c1', code: undefined, retryAfterSeconds: undefined });
    sendMock.mockRejectedValueOnce(failure);
    await expect(createVisitType({ code: 'X', durationMinutes: 5 }, orgId)).rejects.toBe(failure);
  });
});
