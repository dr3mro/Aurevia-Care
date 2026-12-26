import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { AvailabilityAdminPage, errorLinks } from './AvailabilityAdminPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const orgId = 'org-1';

function wrap(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId: orgId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function descriptorAt(call: number): RequestDescriptor {
  const value = sendMock.mock.calls[call]?.[0];
  if (value === undefined) {
    throw new Error(`Expected descriptor at ${call}`);
  }
  return value;
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = 'corr-1') {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

function loadFacility(facilityCode = 'MAIN') {
  fireEvent.change(screen.getByLabelText('Facility code', { selector: '#load-facilityCode' }), { target: { value: facilityCode } });
  fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('AvailabilityAdminPage', () => {
  it('blocks list/load when facility code is empty', async () => {
    wrap(<AvailabilityAdminPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    expect(await screen.findByText('Enter a facility code before loading resources.')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('shows loading then empty resources state', async () => {
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<AvailabilityAdminPage />);

    loadFacility('MAIN');
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

    resolve([]);
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });

  it('shows server error state for list failure and retries', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-list'));
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-list')).toBeTruthy();

    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'retry') }));
    expect(await screen.findByRole('table', { name: 'Scheduling resources' })).toBeTruthy();
  });

  it('shows forbidden state for 403 list response', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    expect(await screen.findByText(stateViewText('en', 'forbidden'))).toBeTruthy();
  });

  it('shows session-expired state for 401 list response', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
  });

});

describe('AvailabilityAdminPage commands', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('creates a resource and refreshes the facility list', async () => {
    sendMock.mockResolvedValueOnce([]); // initial load
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    sendMock.mockResolvedValueOnce({ id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' });
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(3));
    const create = descriptorAt(1);
    expect(create.method).toBe('POST');
    expect(create.url).toBe('/api/v1/scheduling/resources');
    expect(create.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(create.body).toEqual({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' });
    // refresh list call
    expect(descriptorAt(2).url).toContain('/api/v1/scheduling/resources?facilityCode=MAIN');
    expect(await screen.findByText('Dr One')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Clinician' })).toBeTruthy();
    expect(screen.getByText('Resource created.')).toBeTruthy();
  });

  it('keeps typed draft when create resource conflicts (409)', async () => {
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-conflict'));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(screen.getByText('The request was refused because it conflicts with existing data. Your entries were kept.')).toBeTruthy();
    expect(screen.getByDisplayValue('DR_1')).toBeTruthy();
    expect(screen.getByDisplayValue('Dr One')).toBeTruthy();
  });

  it('adds availability on DST-week local wall clock and submits unchanged values', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    sendMock.mockResolvedValueOnce({ facilityCode: 'MAIN', resourceCode: 'DR_1', weekday: 7, startLocal: '02:30', endLocal: '03:30' });

    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '02:30' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '03:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
    const command = descriptorAt(1);
    expect(command.url).toBe('/api/v1/scheduling/resources/DR_1/availability');
    // exact local wall-clock strings submitted unchanged (no UTC conversion)
    expect(command.body).toEqual({ weekday: 7, startLocal: '02:30', endLocal: '03:30' });
    expect(await screen.findByText('Availability window added.')).toBeTruthy();
    // draft keeps selected resource but clears times after success
    expect(screen.getByLabelText('Start (local)')).toHaveProperty('value', '');
  });

  it('overlapping availability conflict (409) keeps typed draft values', async () => {
    // Real API currently has no server-side overlap constraint for availability windows
    // (V8 schema has no overlap/unique guard); this test covers the conflict-path UI
    // behavior (draft preserved, conflict shown) when the API refuses the request.
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-overlap'));
    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(screen.getByLabelText('Start (local)')).toHaveProperty('value', '09:00');
    expect(screen.getByLabelText('End (local)')).toHaveProperty('value', '10:00');
    expect(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' })).toHaveProperty('value', 'DR_1');
  });

  it('availability 422 invalid request keeps draft and shows message', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    sendMock.mockRejectedValueOnce(transportFailure('invalid'));
    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('The request was refused. Check the fields and try again. Your entries were kept.')).toBeTruthy();
    expect(screen.getByLabelText('Start (local)')).toHaveProperty('value', '09:00');
  });

  it('availability 404 resource not found keeps draft and shows not-found state', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    sendMock.mockRejectedValueOnce(transportFailure('not-found', 'corr-404'));
    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '08:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-404')).toBeTruthy();
    expect(screen.getByText('The request could not be completed. Your entries were kept.')).toBeTruthy();
    expect(screen.getByLabelText('Start (local)')).toHaveProperty('value', '08:00');
    expect(screen.getByLabelText('End (local)')).toHaveProperty('value', '09:00');
  });

});

describe('AvailabilityAdminPage visit types and validation', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('shows conflict for visit type already in use (duplicate code 409) and preserves form', async () => {
    wrap(<AvailabilityAdminPage />);

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-dup'));
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(screen.getByText('The request was refused because it conflicts with existing data. Your entries were kept.')).toBeTruthy();
    expect(screen.getByLabelText('Visit type code')).toHaveProperty('value', 'FOLLOW_UP');
    expect(screen.getByLabelText('Duration (minutes)')).toHaveProperty('value', '30');
    // no created visit type added
    expect(screen.getByText('No visit types created in this session yet.')).toBeTruthy();
  });

  it('creates a visit type and shows it in session list', async () => {
    wrap(<AvailabilityAdminPage />);
    sendMock.mockResolvedValueOnce({ code: 'FOLLOW_UP', durationMinutes: 30 });
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText('FOLLOW_UP (30)')).toBeTruthy();
    expect(screen.getByLabelText('Visit type code')).toHaveProperty('value', '');
  });

  it('rejects visit type with invalid code but valid duration (no submit)', async () => {
    wrap(<AvailabilityAdminPage />);
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'bad code' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText('Use 2-32 uppercase letters, numbers, hyphens, or underscores.')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('shows field errors for invalid duration, weekday, time and missing fields', async () => {
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    // invalid availability: missing resource, bad time (weekday is a select so always valid)
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '9:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText('This field is required.')).toBeTruthy(); // resourceCode
    expect(screen.getAllByText('Enter a local time as HH:MM (24-hour).').length).toBeGreaterThan(0);
    expect(sendMock).toHaveBeenCalledTimes(1); // only the load

    // invalid visit type: bad code and out-of-range duration
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'bad code' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '481' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('Use 2-32 uppercase letters, numbers, hyphens, or underscores.')).toBeTruthy();
    expect(screen.getByText('Enter a whole number of minutes from 5 to 480.')).toBeTruthy();

    // invalid duration lower bound
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'OK' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(screen.getAllByText('Enter a whole number of minutes from 5 to 480.').length).toBeGreaterThan(0);
  });

  it('shows field errors for invalid resource codes and missing name', async () => {
    wrap(<AvailabilityAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'main' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findAllByText('Use 2-32 uppercase letters, numbers, hyphens, or underscores.')).toHaveLength(2);
    expect(screen.getByText('This field is required.')).toBeTruthy(); // displayName
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('refresh does nothing before load and reloads after load', async () => {
    wrap(<AvailabilityAdminPage />);
    const refresh = screen.getByRole('button', { name: 'Refresh resources' });
    fireEvent.click(refresh);
    expect(sendMock).not.toHaveBeenCalled();

    sendMock.mockResolvedValueOnce([]);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'room', code: 'ROOM_1', displayName: 'Room 1' }]);
    fireEvent.click(refresh);
    expect(await screen.findByText('Room 1')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Room' })).toBeTruthy();
  });

  it('handles unexpected non-TransportError rejection as server error', async () => {
    sendMock.mockRejectedValueOnce(new Error('boom'));
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
  });

  it('renders resources with missing optional fields safely', async () => {
    sendMock.mockResolvedValueOnce([{ }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    expect(await screen.findByRole('table', { name: 'Scheduling resources' })).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: 'Clinician' }).length).toBeGreaterThan(0);
  });

  it('keeps invalid 422 response for create resource and preserves draft', async () => {
    wrap(<AvailabilityAdminPage />);
    sendMock.mockRejectedValueOnce(transportFailure('invalid'));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'ROOM_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Room 1' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'room' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'clinician' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'room' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Room 1');
    const create = descriptorAt(0);
    expect(create.method).toBe('POST');
    expect(create.body).toEqual({ facilityCode: 'MAIN', kind: 'room', code: 'ROOM_1', displayName: 'Room 1' });
  });
});

describe('AvailabilityAdminPage coverage edges', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('skips undefined error values and missing labels', () => {
    const links = errorLinks(
      'resource',
      { facilityCode: undefined, code: 'fieldRequired', displayName: 'fieldRequired' },
      { code: 'Code' },
      (key) => key,
    );
    expect(links).toEqual([{ id: 'resource-code', label: 'Code', message: 'fieldRequired' }]);
  });

  it('shows weekday validation error when weekday is invalid', async () => {
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText('Select a weekday (Monday to Sunday).')).toBeTruthy();
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('renders created visit type fallback values when response omits fields', async () => {
    wrap(<AvailabilityAdminPage />);
    sendMock.mockResolvedValueOnce({});
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText('(0)')).toBeTruthy();
  });
});

describe('AvailabilityAdminPage validation and BookingRules', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('blocks load when facility code format is invalid', async () => {
    wrap(<AvailabilityAdminPage />);
    loadFacility('main');
    expect(await screen.findByText('Use 2-32 uppercase letters, numbers, hyphens, or underscores.')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('rejects inverted availability window before submitting', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '17:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));

    expect(await screen.findByText('End time must be later than start time.')).toBeTruthy();
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('rejects display name longer than 200 characters before submitting', async () => {
    wrap(<AvailabilityAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'A'.repeat(201) } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText('Display name must be 200 characters or fewer.')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('documents real BookingRules configuration keys managed in /admin/config', () => {
    wrap(<AvailabilityAdminPage />);
    expect(screen.getByText(/\/admin\/config/)).toBeTruthy();
    expect(screen.getByText(/booking\.min_notice_minutes/)).toBeTruthy();
    expect(screen.getByText(/booking\.max_advance_days/)).toBeTruthy();
    expect(screen.getByText(/booking\.hold_minutes/)).toBeTruthy();
  });
});

describe('AvailabilityAdminPage in-flight guards', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('ignores duplicate load clicks while a load request is pending', async () => {
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<AvailabilityAdminPage />);

    loadFacility('MAIN');
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    expect(sendMock).toHaveBeenCalledTimes(1);

    act(() => resolve([]));
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });

  it('ignores load for a different facility while a load request is pending without mutating applied or draft facility', async () => {
    let resolveFirst!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolveFirst = r; }));
    wrap(<AvailabilityAdminPage />);

    loadFacility('MAIN');
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(descriptorAt(0).url).toContain('facilityCode=MAIN');
    expect(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' })).toHaveProperty('value', 'MAIN');

    loadFacility('EAST');
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' })).toHaveProperty('value', 'MAIN');

    act(() => resolveFirst([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]));
    expect(await screen.findByText('Dr One')).toBeTruthy();
    expect(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' })).toHaveProperty('value', 'MAIN');

    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh resources' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
    expect(descriptorAt(1).url).toContain('facilityCode=MAIN');
  });

  it('ignores refresh clicks while a load request is pending', async () => {
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<AvailabilityAdminPage />);

    loadFacility('MAIN');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh resources' }));
    expect(sendMock).toHaveBeenCalledTimes(1);

    act(() => resolve([]));
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });

  it('ignores duplicate create resource submits while pending', async () => {
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    const submit = screen.getByRole('button', { name: 'Create resource' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(sendMock).toHaveBeenCalledTimes(1);

    act(() => resolve({ id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }));
    expect(await screen.findByText('Resource created.')).toBeTruthy();
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });

  it('ignores duplicate add availability submits while pending', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByRole('table', { name: 'Scheduling resources' });

    fireEvent.change(screen.getByLabelText('Resource', { selector: '#availability-resourceCode' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '10:00' } });
    const submit = screen.getByRole('button', { name: 'Add availability' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(sendMock).toHaveBeenCalledTimes(2);

    act(() => resolve({ facilityCode: 'MAIN', resourceCode: 'DR_1', weekday: 1, startLocal: '09:00', endLocal: '10:00' }));
    expect(await screen.findByText('Availability window added.')).toBeTruthy();
  });

  it('ignores duplicate create visit type submits while pending', async () => {
    let resolve!: (value: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<AvailabilityAdminPage />);

    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    const submit = screen.getByRole('button', { name: 'Create visit type' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(sendMock).toHaveBeenCalledTimes(1);

    act(() => resolve({ code: 'FOLLOW_UP', durationMinutes: 30 }));
    expect(await screen.findByText('FOLLOW_UP (30)')).toBeTruthy();
  });
});

describe('AvailabilityAdminPage facility switching', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('clears stale availability resourceCode when switching to a facility without that resource', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText('Dr One');

    const resourceSelect = screen.getByLabelText('Resource', { selector: '#availability-resourceCode' });
    fireEvent.change(resourceSelect, { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Start (local)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local)'), { target: { value: '10:00' } });
    expect(resourceSelect).toHaveProperty('value', 'DR_1');

    sendMock.mockResolvedValueOnce([{ facilityCode: 'EAST', kind: 'clinician', code: 'DR_2', displayName: 'Dr Two' }]);
    loadFacility('EAST');
    await screen.findByText('Dr Two');
    expect(resourceSelect).toHaveProperty('value', '');

    fireEvent.click(screen.getByRole('button', { name: 'Add availability' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it('retains availability resourceCode when reloading a facility that still contains that resource', async () => {
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText('Dr One');

    const resourceSelect = screen.getByLabelText('Resource', { selector: '#availability-resourceCode' });
    fireEvent.change(resourceSelect, { target: { value: 'DR_1' } });
    expect(resourceSelect).toHaveProperty('value', 'DR_1');

    sendMock.mockResolvedValueOnce([
      { facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' },
      { facilityCode: 'MAIN', kind: 'room', code: 'ROOM_1', displayName: 'Room 1' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh resources' }));
    await screen.findByText('Room 1');
    expect(resourceSelect).toHaveProperty('value', 'DR_1');
  });
});

describe('AvailabilityAdminPage WEB-09 unsaved guard and recovery', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('warns on beforeunload only when a draft has unsaved changes', async () => {
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    // Loading a facility copies its code into resourceDraft.facilityCode, which stays clean.
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));
    const loadedClean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(loadedClean);
    expect(loadedClean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Draft Name' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    // Submitting and succeeding clears the draft back to clean.
    sendMock.mockResolvedValueOnce({ id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Draft Name' });
    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Draft Name' }]);
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));
    await screen.findByText('Resource created.');

    const saved = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
  });

  it('warns on beforeunload when an unapplied facility, kind, or weekday draft changes', () => {
    wrap(<AvailabilityAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'EAST' } });
    const facilityDirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(facilityDirty);
    expect(facilityDirty.defaultPrevented).toBe(true);

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'room' } });
    const kindDirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(kindDirty);
    expect(kindDirty.defaultPrevented).toBe(true);

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'clinician' } });
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '2' } });
    const weekdayDirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(weekdayDirty);
    expect(weekdayDirty.defaultPrevented).toBe(true);
  });

  it('renders timeout and offline transport errors with correlation id and retries', async () => {
    wrap(<AvailabilityAdminPage />);
    sendMock.mockRejectedValueOnce(transportFailure('timeout', 'corr-timeout'));
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'CHECKUP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    const banner = await screen.findByTestId('visit-type-command-error');
    expect(within(banner).getByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(within(banner).getByText('corr-timeout')).toBeTruthy();
    expect(within(banner).getByText('The request could not be completed. Your entries were kept.')).toBeTruthy();

    sendMock.mockResolvedValueOnce({ code: 'CHECKUP', durationMinutes: 20 });
    fireEvent.click(within(banner).getByRole('button', { name: stateViewText('en', 'retry') }));
    expect(await screen.findByText('CHECKUP (20)')).toBeTruthy();

    sendMock.mockRejectedValueOnce(transportFailure('offline', 'corr-offline'));
    loadFacility('MAIN');
    const listError = await screen.findByTestId('availability-list-error');
    expect(within(listError).getByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(within(listError).getByText('corr-offline')).toBeTruthy();
  });

  it('reloads facility resources when Reload is clicked on a command conflict', async () => {
    sendMock.mockResolvedValueOnce([]);
    wrap(<AvailabilityAdminPage />);
    loadFacility('MAIN');
    await screen.findByText(stateViewText('en', 'empty'));

    sendMock.mockRejectedValueOnce(transportFailure('precondition-required', 'corr-precond'));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#resource-facilityCode' }), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code', { selector: '#resource-code' }), { target: { value: 'DR_1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    const banner = await screen.findByTestId('resource-command-error');
    expect(within(banner).getByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(within(banner).getByText('The request was refused because it conflicts with existing data. Your entries were kept.')).toBeTruthy();

    sendMock.mockResolvedValueOnce([{ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' }]);
    fireEvent.click(within(banner).getByRole('button', { name: stateViewText('en', 'reload') }));
    expect(await screen.findByRole('table', { name: 'Scheduling resources' })).toBeTruthy();
  });
});
