import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  addAvailabilityDescriptor,
  addResourceAvailability,
  asSchedulingTransportError,
  createResourceDescriptor,
  createSchedulingResource,
  createVisitType,
  createVisitTypeDescriptor,
  listResourcesDescriptor,
  listSchedulingResources,
} from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

const org = '00000000-0000-0000-0000-0000000000a1';

beforeEach(() => {
  sendMock.mockReset();
});

describe('scheduling admin api', () => {
  it('normalizes unknown failures as server transport errors', () => {
    expect(asSchedulingTransportError(new Error('boom')).kind).toBe('server');
  });

  it('passes through transport errors', () => {
    const err = new TransportError('conflict', {
      correlationId: 'c1',
      code: 'CONFLICT',
      retryAfterSeconds: undefined,
    });
    expect(asSchedulingTransportError(err)).toBe(err);
  });

  it('builds a list resources descriptor with facility code query', () => {
    const descriptor = listResourcesDescriptor(' MAIN ', org);
    expect(descriptor.method).toBe('GET');
    expect(descriptor.url).toContain('/api/v1/scheduling/resources?');
    expect(descriptor.url).toContain('facilityCode=MAIN');
    expect(descriptor.headers['X-Active-Organization']).toBe(org);
  });

  it('lists resources', async () => {
    sendMock.mockResolvedValueOnce([{ code: 'DR-1' }]);
    const result = await listSchedulingResources('MAIN', org);
    expect(result).toEqual([{ code: 'DR-1' }]);
    expect(sendMock).toHaveBeenCalledOnce();
  });

  it('builds create resource descriptor with idempotency key', () => {
    const descriptor = createResourceDescriptor(org, 'k1', { facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' });
    expect(descriptor.method).toBe('POST');
    expect(descriptor.url).toContain('/api/v1/scheduling/resources');
    expect(descriptor.headers['Idempotency-Key']).toBe('k1');
    expect(descriptor.body).toEqual({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' });
  });

  it('creates a resource with normalized body', async () => {
    sendMock.mockResolvedValueOnce({ code: 'DR-1' });
    const result = await createSchedulingResource(
      { facilityCode: ' MAIN ', kind: 'clinician', code: ' DR-1 ', displayName: ' Dr One ' },
      org,
    );
    expect(result).toEqual({ code: 'DR-1' });
    const call = sendMock.mock.calls[0];
    expect(call?.[0].body).toEqual({
      facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One',
    });
  });

  it('builds create visit type descriptor', () => {
    const descriptor = createVisitTypeDescriptor(org, 'k2', { code: 'follow-up', durationMinutes: 20 });
    expect(descriptor.url).toContain('/api/v1/scheduling/visit-types');
    expect(descriptor.headers['Idempotency-Key']).toBe('k2');
    expect(descriptor.body).toEqual({ code: 'follow-up', durationMinutes: 20 });
  });

  it('creates a visit type', async () => {
    sendMock.mockResolvedValueOnce({ code: 'follow-up', durationMinutes: 20 });
    const result = await createVisitType({ code: ' follow-up ', durationMinutes: '20' }, org);
    expect(result).toEqual({ code: 'follow-up', durationMinutes: 20 });
    const call = sendMock.mock.calls[0];
    expect(call?.[0].body).toEqual({ code: 'follow-up', durationMinutes: 20 });
  });

  it('rejects invalid visit type duration defensively', async () => {
    await expect(createVisitType({ code: 'x', durationMinutes: 'bad' }, org)).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('builds add availability descriptor with encoded resource code', () => {
    const descriptor = addAvailabilityDescriptor('DR/1', org, 'k3', { weekday: 1, startLocal: '09:00', endLocal: '17:00' });
    expect(descriptor.url).toContain('/api/v1/scheduling/resources/DR%2F1/availability');
    expect(descriptor.headers['Idempotency-Key']).toBe('k3');
    expect(descriptor.body).toEqual({ weekday: 1, startLocal: '09:00', endLocal: '17:00' });
  });

  it('adds availability', async () => {
    sendMock.mockResolvedValueOnce({ facilityCode: 'MAIN', resourceCode: 'DR-1', weekday: 1, startLocal: '09:00', endLocal: '17:00' });
    const result = await addResourceAvailability('DR-1', { weekday: '1', startLocal: ' 09:00 ', endLocal: ' 17:00 ' }, org);
    expect(result.weekday).toBe(1);
    const call = sendMock.mock.calls[0];
    expect(call?.[0].body).toEqual({ weekday: 1, startLocal: '09:00', endLocal: '17:00' });
  });

  it('rejects invalid availability weekday defensively', async () => {
    await expect(
      addResourceAvailability('DR-1', { weekday: '9', startLocal: '09:00', endLocal: '17:00' }, org),
    ).rejects.toMatchObject({ kind: 'invalid' });
    expect(sendMock).not.toHaveBeenCalled();
  });
});
