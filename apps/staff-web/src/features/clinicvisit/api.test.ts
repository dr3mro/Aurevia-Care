import { beforeEach, describe, expect, it, vi } from 'vitest';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  assignWorklistItem,
  checkInAppointment,
  completeAppointment,
  createIntake,
  getAppointment,
  handoffWorklistItem,
  listWorklist,
  noShowAppointment,
  openEncounter,
  recordVitals,
  rescheduleAppointment,
  startAppointment,
  verifyIdentity,
} from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

beforeEach(() => {
  sendMock.mockReset();
});

describe('clinicvisit api reads and verification', () => {
  it('lists worklist with optional limit and AbortSignal', async () => {
    sendMock.mockResolvedValue([]);
    await listWorklist('MAIN', 'org-1');
    expect(sendMock.mock.calls[0]?.[0].url).toBe('/api/v1/clinic/worklist?facilityCode=MAIN');
    expect(sendMock.mock.calls[0]?.[0].headers['X-Active-Organization']).toBe('org-1');
    expect(sendMock.mock.calls[0]?.[1]).toBeUndefined();

    const controller = new AbortController();
    sendMock.mockResolvedValue([]);
    await listWorklist('MAIN', 'org-1', 25, controller.signal);
    expect(sendMock.mock.calls[1]?.[0].url).toBe(
      '/api/v1/clinic/worklist?facilityCode=MAIN&limit=25',
    );
    expect(sendMock.mock.calls[1]?.[1]).toEqual({ signal: controller.signal });
  });

  it('gets appointment with optional AbortSignal and starts appointment', async () => {
    sendMock.mockResolvedValue({ appointment: { id: 'apt-1', version: 1 } });
    await getAppointment('apt-1', 'org-1');
    expect(sendMock.mock.calls[0]?.[0].url).toBe('/api/v1/appointments/apt-1');
    expect(sendMock.mock.calls[0]?.[1]).toBeUndefined();

    const controller = new AbortController();
    sendMock.mockResolvedValue({ appointment: { id: 'apt-1', version: 1 } });
    await getAppointment('apt-1', 'org-1', controller.signal);
    expect(sendMock.mock.calls[1]?.[1]).toEqual({ signal: controller.signal });

    sendMock.mockResolvedValue({ id: 'apt-1', version: 2 });
    await startAppointment('apt-1', 1, 'org-1');
    const start = sendMock.mock.calls[2]?.[0];
    expect(start?.url).toBe('/api/v1/appointments/apt-1/start');
    expect(start?.headers['If-Match']).toBe('1');
    expect(start?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('verifies identity with clean method-specific payloads', async () => {
    sendMock.mockResolvedValue({ id: 'v-1' });
    await verifyIdentity(
      {
        appointmentId: ' apt-1 ',
        identifiers: ['mrn', 'dob'],
        method: 'two_identifiers',
        alternateCode: 'IGNORED',
        alternateReason: 'IGNORED',
      },
      'org-1',
    );
    expect(sendMock.mock.calls[0]?.[0].url).toBe('/api/v1/clinic/verifications');
    expect(sendMock.mock.calls[0]?.[0].headers['X-Active-Organization']).toBe('org-1');
    expect(sendMock.mock.calls[0]?.[0].headers['Idempotency-Key']).toBeTruthy();
    expect(sendMock.mock.calls[0]?.[0].body).toEqual({
      appointmentId: 'apt-1',
      identifiers: ['MRN', 'DOB'],
      method: 'two_identifiers',
      alternateCode: null,
      alternateReason: null,
    });

    await verifyIdentity(
      {
        appointmentId: 'apt-1',
        identifiers: ['MRN', 'DOB'],
        method: 'documented_alternate',
        alternateCode: ' ALT_1 ',
        alternateReason: ' missing document ',
      },
      'org-1',
    );
    expect(sendMock.mock.calls[1]?.[0].body).toEqual({
      appointmentId: 'apt-1',
      identifiers: [],
      method: 'documented_alternate',
      alternateCode: 'ALT_1',
      alternateReason: 'missing document',
    });

    await verifyIdentity(
      {
        appointmentId: 'apt-1',
        identifiers: [],
        method: 'documented_alternate',
        alternateCode: '   ',
        alternateReason: '   ',
      },
      'org-1',
    );
    expect(sendMock.mock.calls[2]?.[0].body).toEqual({
      appointmentId: 'apt-1',
      identifiers: [],
      method: 'documented_alternate',
      alternateCode: null,
      alternateReason: null,
    });
  });

});

describe('clinicvisit api commands', () => {
  it('records clinician-observed vitals via the chart-entries endpoint', async () => {
    sendMock.mockResolvedValue({ id: 'entry-1', type: 'VITAL' });
    await recordVitals(
      {
        patientId: 'pat-1',
        encounterId: 'apt-1',
        originalText: 'pulse',
        value: '72',
        unit: '/min',
        measuredAt: '2026-01-02T09:00:00.000Z',
      },
      'org-1',
    );
    const descriptor = sendMock.mock.calls[0]?.[0];
    expect(descriptor?.method).toBe('POST');
    expect(descriptor?.url).toBe('/api/v1/chart/records/entries');
    expect(descriptor?.headers['X-Active-Organization']).toBe('org-1');
    expect(descriptor?.headers['Idempotency-Key']).toBeTruthy();
    expect(descriptor?.body).toEqual({
      patientId: 'pat-1',
      encounterId: 'apt-1',
      type: 'VITAL',
      originalText: 'pulse',
      originalCode: null,
      codeSystem: null,
      source: 'CLINICIAN_OBSERVED',
      presence: 'PRESENT',
      unknownReason: null,
      effectiveFrom: null,
      effectiveTo: null,
      measuredAt: '2026-01-02T09:00:00.000Z',
      value: '72',
      unit: '/min',
      clinicalAuthor: null,
    });
  });

  it('sends check-in, encounter, intake, assign, handoff, and appointment commands', async () => {
    sendMock.mockResolvedValue({});
    await checkInAppointment('apt-1', 2, 'org-1');
    await openEncounter('apt-1', 3, 'org-1');
    await createIntake({ facilityCode: 'MAIN', patientId: 'pat-1', reason: 'walk in' }, 'org-1');
    await assignWorklistItem('wl-1', 1, 'nurse-1', 'org-1');
    await handoffWorklistItem({
      itemId: 'wl-1',
      version: 2,
      toSubject: 'nurse-2',
      reason: 'shift change',
      organizationId: 'org-1',
    });
    await completeAppointment('apt-1', 4, 'org-1');
    await noShowAppointment('apt-1', 4, 'missed', 'org-1');

    expect(sendMock.mock.calls[0]?.[0].url).toBe('/api/v1/clinic/appointments/apt-1/check-in');
    expect(sendMock.mock.calls[0]?.[0].headers['If-Match']).toBe('2');
    expect(sendMock.mock.calls[1]?.[0].url).toBe('/api/v1/clinic/appointments/apt-1/open-encounter');
    expect(sendMock.mock.calls[1]?.[0].headers['If-Match']).toBe('3');
    expect(sendMock.mock.calls[2]?.[0].url).toBe('/api/v1/clinic/worklist/intake');
    expect(sendMock.mock.calls[3]?.[0].url).toBe('/api/v1/clinic/worklist/wl-1/assign');
    expect(sendMock.mock.calls[4]?.[0].url).toBe('/api/v1/clinic/worklist/wl-1/handoff');
    expect(sendMock.mock.calls[5]?.[0].url).toBe('/api/v1/appointments/apt-1/complete');
    expect(sendMock.mock.calls[6]?.[0].url).toBe('/api/v1/appointments/apt-1/no-show');
  });

  it('normalizes optional overrideReason on rescheduleAppointment', async () => {
    sendMock.mockResolvedValue({ id: 'apt-1', version: 5 });
    await rescheduleAppointment({
      appointmentId: 'apt-1',
      version: 4,
      startsAt: '2026-01-02T10:00:00.000Z',
      overrideReason: null,
      organizationId: 'org-1',
    });
    expect(sendMock.mock.calls[0]?.[0].body).toEqual({
      startsAt: '2026-01-02T10:00:00.000Z',
      clinicianCode: null,
      roomCode: null,
      overrideReason: null,
    });

    await rescheduleAppointment({
      appointmentId: 'apt-1',
      version: 4,
      startsAt: '2026-01-02T10:00:00.000Z',
      overrideReason: '   ',
      organizationId: 'org-1',
    });
    expect(sendMock.mock.calls[1]?.[0].body).toEqual({
      startsAt: '2026-01-02T10:00:00.000Z',
      clinicianCode: null,
      roomCode: null,
      overrideReason: null,
    });

    await rescheduleAppointment({
      appointmentId: 'apt-1',
      version: 4,
      startsAt: '2026-01-02T10:00:00.000Z',
      overrideReason: '  outside hours  ',
      organizationId: 'org-1',
    });
    expect(sendMock.mock.calls[2]?.[0].body).toEqual({
      startsAt: '2026-01-02T10:00:00.000Z',
      clinicianCode: null,
      roomCode: null,
      overrideReason: 'outside hours',
    });
  });
});
