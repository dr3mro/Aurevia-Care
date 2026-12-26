import { beforeEach, describe, expect, it, vi } from 'vitest';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { getAppointment, listWorklist, startAppointment } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

beforeEach(() => {
  sendMock.mockReset();
});

describe('clinicvisit api', () => {
  it('lists worklist with and without limit', async () => {
    sendMock.mockResolvedValue([]);
    await listWorklist('MAIN', 'org-1');
    expect(sendMock.mock.calls[0]?.[0].url).toContain('/api/v1/clinic/worklist?facilityCode=MAIN');

    sendMock.mockResolvedValue([]);
    await listWorklist('MAIN', 'org-1', 25);
    expect(sendMock.mock.calls[1]?.[0].url).toContain('limit=25');
  });

  it('gets appointment and starts appointment', async () => {
    sendMock.mockResolvedValue({ appointment: { id: 'apt-1', version: 1 } });
    await getAppointment('apt-1', 'org-1');
    expect(sendMock.mock.calls[0]?.[0].url).toBe('/api/v1/appointments/apt-1');

    sendMock.mockResolvedValue({ id: 'apt-1', version: 2 });
    await startAppointment('apt-1', 1, 'org-1');
    const start = sendMock.mock.calls[1]?.[0];
    expect(start?.url).toBe('/api/v1/appointments/apt-1/start');
    expect(start?.headers['If-Match']).toBe('1');
  });
});
