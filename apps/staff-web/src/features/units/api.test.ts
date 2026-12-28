import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  approveServiceProfile,
  getAvailability,
  getProfileHistory,
  getSupervisorSnapshot,
  getUnitAdminData,
  publishServiceProfile,
} from './api';
import type { PublishProfileDraft } from './domain';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function descriptorAt(call: number): RequestDescriptor {
  const callEntry = sendMock.mock.calls[call];
  if (!callEntry) {
    throw new Error('missing call');
  }
  return callEntry[0];
}

const profile = {
  id: 'profile-1',
  organizationId: 'org-1',
  unitId: 'unit-1',
  version: 2,
  status: 'draft' as const,
  hours: { zone: 'Africa/Cairo', windows: [{ day: 'MONDAY', start: '09:00', end: '17:00' }] },
  responseTargetMinutes: 30,
  topics: ['appointments'],
  urgentInstructions: [{ language: 'en', value: 'Call' }],
  queueOwner: 'Nurse A',
  backupCoverage: ['Nurse B'],
  escalationChannel: 'phone',
  urgentChannel: 'phone',
  downtimeChannel: 'sms',
  createdBy: 'admin-1',
  approvedBy: null,
  approvedAt: null,
  approvalNote: null,
  effectiveFrom: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
};

const history = { versions: [profile] };
const availability = { open: true, nextHandlingAt: null, timeZone: 'Africa/Cairo' };
const snapshot = {
  organizationId: 'org-1',
  unitId: 'unit-1',
  backlog: 1,
  unassigned: 2,
  failedNotifications: 3,
  overdueResponses: 4,
  generatedAt: '2026-01-01T00:00:00Z',
};

const draft: PublishProfileDraft = {
  timeZone: 'Africa/Cairo',
  windowsText: 'MONDAY|09:00|17:00',
  responseTargetMinutes: '30',
  queueOwner: 'Nurse A',
  backupCoverageText: 'Nurse B, Nurse C',
  escalationChannel: 'phone',
  urgentChannel: 'phone',
  downtimeChannel: 'sms',
  topicsText: 'appointments, refills',
  urgentInstructionsText: 'en|Call',
  effectiveFrom: '2026-01-01T00:00:00Z',
  expectedVersion: 2,
};

describe('units api', () => {
  it('reads history', async () => {
    sendMock.mockResolvedValueOnce(history);
    await expect(getProfileHistory('unit-1', 'org-1')).resolves.toEqual(history);
    const d = descriptorAt(0);
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/care-units/unit-1/service-profile/versions');
    expect(d.headers['X-Active-Organization']).toBe('org-1');
  });

  it('reads availability', async () => {
    sendMock.mockResolvedValueOnce(availability);
    await expect(getAvailability('unit-1', 'org-1')).resolves.toEqual(availability);
    expect(descriptorAt(0).url).toBe('/api/v1/care-units/unit-1/availability');
  });

  it('maps missing-profile 404 availability to null', async () => {
    sendMock.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    await expect(getAvailability('unit-1', 'org-1')).resolves.toBeNull();
  });

  it('propagates non-404 availability errors', async () => {
    const err = new TransportError('server', { correlationId: 'c', code: undefined, retryAfterSeconds: undefined });
    sendMock.mockRejectedValueOnce(err);
    await expect(getAvailability('unit-1', 'org-1')).rejects.toBe(err);
  });

  it('propagates non-TransportError availability errors', async () => {
    const err = new Error('boom');
    sendMock.mockRejectedValueOnce(err);
    await expect(getAvailability('unit-1', 'org-1')).rejects.toBe(err);
  });

  it('rejects malformed availability payload', async () => {
    sendMock.mockResolvedValueOnce({ bad: true });
    await expect(getAvailability('unit-1', 'org-1')).rejects.toMatchObject({ kind: 'server', code: 'INVALID_RESPONSE' });
  });

  it('reads supervisor snapshot', async () => {
    sendMock.mockResolvedValueOnce(snapshot);
    await expect(getSupervisorSnapshot('unit-1', 'org-1')).resolves.toEqual(snapshot);
    expect(descriptorAt(0).url).toBe('/api/v1/care-units/unit-1/supervisor-snapshot');
  });

  it('rejects malformed history and snapshot', async () => {
    sendMock.mockResolvedValueOnce({});
    await expect(getProfileHistory('unit-1', 'org-1')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    sendMock.mockResolvedValueOnce({});
    await expect(getSupervisorSnapshot('unit-1', 'org-1')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('loads composite admin data', async () => {
    sendMock.mockResolvedValueOnce(history);
    sendMock.mockResolvedValueOnce(availability);
    sendMock.mockResolvedValueOnce(snapshot);
    await expect(getUnitAdminData('unit-1', 'org-1')).resolves.toEqual({ history, availability, supervisor: snapshot });
  });

  it('publishes a draft with idempotency key and body shape', async () => {
    sendMock.mockResolvedValueOnce(profile);
    await expect(publishServiceProfile('unit-1', draft, 'org-1', 'idem-1')).resolves.toEqual(profile);
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/care-units/unit-1/service-profiles');
    expect(d.headers['X-Active-Organization']).toBe('org-1');
    expect(d.headers['Idempotency-Key']).toBe('idem-1');
    expect(d.body).toMatchObject({
      unitId: 'unit-1',
      timeZone: 'Africa/Cairo',
      windows: ['MONDAY|09:00|17:00'],
      responseTargetMinutes: 30,
      queueOwner: 'Nurse A',
      backupCoverage: ['Nurse B', 'Nurse C'],
      escalationChannel: 'phone',
      urgentChannel: 'phone',
      downtimeChannel: 'sms',
      topics: ['appointments', 'refills'],
      effectiveFrom: '2026-01-01T00:00:00Z',
      expectedVersion: 2,
    });
  });

  it('rejects malformed publish response', async () => {
    sendMock.mockResolvedValueOnce({});
    await expect(publishServiceProfile('unit-1', draft, 'org-1', 'idem-1')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('approves with If-Match, idempotency key and note query', async () => {
    sendMock.mockResolvedValueOnce({ ...profile, status: 'approved' });
    await expect(
      approveServiceProfile({
        unitId: 'unit-1',
        profileId: 'profile-1',
        version: 2,
        note: 'Looks good',
        organizationId: 'org-1',
        idempotencyKey: 'idem-2',
      }),
    ).resolves.toMatchObject({ status: 'approved' });
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/care-units/unit-1/service-profiles/profile-1/approve?note=Looks%20good');
    expect(d.headers['X-Active-Organization']).toBe('org-1');
    expect(d.headers['Idempotency-Key']).toBe('idem-2');
    expect(d.headers['If-Match']).toBe('2');
    expect(d.body).toBeUndefined();
  });

  it('rejects malformed approve response', async () => {
    sendMock.mockResolvedValueOnce({});
    await expect(
      approveServiceProfile({
        unitId: 'unit-1',
        profileId: 'profile-1',
        version: 2,
        note: 'note',
        organizationId: 'org-1',
        idempotencyKey: 'idem-2',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('forwards signal when provided', async () => {
    const signal = new AbortController().signal;
    sendMock.mockResolvedValueOnce(history);
    await getProfileHistory('unit-1', 'org-1', signal);
    expect(sendMock.mock.calls[0]?.[1]).toEqual({ signal });

    sendMock.mockResolvedValueOnce(availability);
    await getAvailability('unit-1', 'org-1', signal);
    expect(sendMock.mock.calls[1]?.[1]).toEqual({ signal });

    sendMock.mockResolvedValueOnce(snapshot);
    await getSupervisorSnapshot('unit-1', 'org-1', signal);
    expect(sendMock.mock.calls[2]?.[1]).toEqual({ signal });
  });
});
