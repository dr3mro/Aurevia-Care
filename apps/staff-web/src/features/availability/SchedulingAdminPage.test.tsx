import { Suspense } from 'react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { createRoutes } from '../../app/routes';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SchedulingAdminPage } from './SchedulingAdminPage';
import { must } from '../../../tests/must';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const org = '00000000-0000-0000-0000-0000000000a1';
function wrap(ui: ReactElement, organizationId = org, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <Suspense fallback={<div>loading-route</div>}>{ui}</Suspense>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], code?: string) {
  return new TransportError(kind, {
    correlationId: `corr-${kind}`,
    code,
    retryAfterSeconds: kind === 'rate-limited' ? 5 : undefined,
  });
}

function facilitiesPage(items: { code: string; name: string; timeZone?: string; organizationId?: string }[]) {
  return {
    items: items.map((item) => ({
      organizationId: item.organizationId ?? org,
      code: item.code,
      name: item.name,
      timeZone: item.timeZone ?? 'UTC',
    })),
    nextCursor: null,
  };
}

function resources(items: { id?: string; facilityCode?: string; kind?: 'clinician' | 'room'; code?: string; displayName?: string }[]) {
  return items;
}

async function loadFacility(code = 'MAIN', tz = 'America/New_York') {
  // facilities lookup
  sendMock.mockResolvedValueOnce(facilitiesPage([{ code, name: 'Main', timeZone: tz }]));
  // resources list
  sendMock.mockResolvedValueOnce(resources([]));
  fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
  await waitFor(() => {
    expect(sendMock).toHaveBeenCalled();
  });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('SchedulingAdminPage', () => {
  it('registers the /admin/scheduling route', () => {
    const routes = createRoutes(false);
    expect(routes.some((route) => route.pattern === '/admin/scheduling')).toBe(true);
  });

  it('renders the admin scheduling page and booking rules', () => {
    wrap(<SchedulingAdminPage />);
    expect(screen.getByRole('heading', { name: 'Scheduling administration', level: 1 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Clinicians and rooms', level: 2 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Weekly availability', level: 2 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Visit types', level: 2 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Booking rules supported by the API', level: 2 })).toBeTruthy();
    expect(screen.getByText(/whole number from 5 to 480 minutes/)).toBeTruthy();
    expect(screen.getByText(/weekly local window/)).toBeTruthy();
    expect(screen.getByText(/end time must be later than its start time/)).toBeTruthy();
  });

  it('shows DST-safe local-time guidance and facility time zone for daylight-saving weeks', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'America/New_York');

    expect(await screen.findByText('America/New_York')).toBeTruthy();
    // DST note is present (daylight-saving weeks)
    expect(screen.getAllByText(/same local time applies across daylight-saving weeks/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Local wall-clock time/).length).toBeGreaterThan(0);
  });

  it('loads resources for the selected facility (live loader)', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'Europe/London' }]));
    sendMock.mockResolvedValueOnce(resources([
      { id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' },
      { id: 'r2', facilityCode: 'MAIN', kind: 'room', code: 'ROOM-A', displayName: 'Room A' },
    ]));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));

    expect(await screen.findByText('Dr One')).toBeTruthy();
    expect(screen.getByText('Room A')).toBeTruthy();
    expect(screen.getByText('Europe/London')).toBeTruthy();

    // verify the GET resources call carried facilityCode
    const resourceCall = sendMock.mock.calls.find((call) => call[0].url.includes('/api/v1/scheduling/resources?'));
    expect(resourceCall).toBeTruthy();
    expect(must(resourceCall)[0].url).toContain('facilityCode=MAIN');
  });

  it('shows empty state when a facility has no resources', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('EMPTY', 'UTC');
    // ApiPage shows the shared empty state
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });

  it('shows error state when resources fail to load', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockRejectedValueOnce(transportFailure('server', 'BOOM'));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
  });

  it('selects a resource from the loaded list for availability', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([
      { id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' },
    ]));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    expect(await screen.findByText('Dr One')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Selected resource' }));
    expect(screen.getByLabelText<HTMLInputElement>('Selected resource').value).toBe('DR-1');
  });

});

describe('SchedulingAdminPage commands', () => {
  it('creates a resource and reloads the list', async () => {
    wrap(<SchedulingAdminPage />);
    // load facility
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([]));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));

    // create resource
    sendMock.mockResolvedValueOnce({ id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' });
    // reload after create
    sendMock.mockResolvedValueOnce(resources([{ id: 'r1', facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One' }]));

    fireEvent.change(screen.getByLabelText('Resource code'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText('Resource DR-1 created.')).toBeTruthy();
    expect(await screen.findByText('Dr One')).toBeTruthy();

    const post = sendMock.mock.calls.find((call) => call[0].method === 'POST' && call[0].url.includes('/api/v1/scheduling/resources'));
    expect(post).toBeTruthy();
    expect(must(post)[0].body).toEqual({
      facilityCode: 'MAIN', kind: 'clinician', code: 'DR-1', displayName: 'Dr One',
    });
  });

  it('shows validation errors for invalid resource', async () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));
    expect(await screen.findByText('Correct the highlighted fields before continuing.')).toBeTruthy();
    expect(screen.getAllByText(/Enter a valid facility code/).length).toBeGreaterThan(0);
  });

  it('shows API conflict when resource already exists', async () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code (for resource)'), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'CONFLICT'));
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText('conflict (CONFLICT)')).toBeTruthy();
  });

  it('creates a visit type and shows it in the session list', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce({ code: 'FOLLOW_UP', durationMinutes: 30 });
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText('Visit type FOLLOW_UP created (30 minutes).')).toBeTruthy();
    expect(screen.getByText('FOLLOW_UP')).toBeTruthy();
    const post = sendMock.mock.calls.find((call) => call[0].url.includes('/api/v1/scheduling/visit-types'));
    expect(post).toBeTruthy();
    expect(must(post)[0].body).toEqual({ code: 'FOLLOW_UP', durationMinutes: 30 });
  });

  it('shows conflict when visit type is already in use / already exists', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'VISIT_TYPE_IN_USE'));
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));

    expect(await screen.findByText('conflict (VISIT_TYPE_IN_USE)')).toBeTruthy();
  });

  it('validates visit type input', async () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('Correct the highlighted fields before continuing.')).toBeTruthy();
    expect(screen.getAllByText(/Enter a duration from 5 to 480 minutes/).length).toBeGreaterThan(0);
  });

  it('adds an availability window in facility local time (DST-safe wall clock)', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'America/New_York');
    await screen.findByText('America/New_York');

    // select a resource manually
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });

    sendMock.mockResolvedValueOnce({ facilityCode: 'MAIN', resourceCode: 'DR-1', weekday: 1, startLocal: '09:00', endLocal: '17:00' });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));

    expect(await screen.findByText(/Availability window added for DR-1/)).toBeTruthy();
    // shows wall-clock times unchanged (DST-safe weekly local window)
    expect(screen.getAllByText((_, node) => node?.tagName === 'LI' && (node.textContent.includes('09:00–17:00'))).length).toBeGreaterThan(0);

    const post = sendMock.mock.calls.find((call) => call[0].url.includes('/availability'));
    expect(post).toBeTruthy();
    expect(must(post)[0].url).toContain('/api/v1/scheduling/resources/DR-1/availability');
    expect(must(post)[0].body).toEqual({
      weekday: 1, startLocal: '09:00', endLocal: '17:00',
    });
  });

  it('reports overlapping availability conflict from the API', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'America/New_York');
    await screen.findByText('America/New_York');

    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'OVERLAPPING_AVAILABILITY'));
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));

    expect(await screen.findByText('conflict (OVERLAPPING_AVAILABILITY)')).toBeTruthy();
  });

  it('validates availability input including inverted window', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '17:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));

    expect(await screen.findByText('Correct the highlighted fields before continuing.')).toBeTruthy();
    expect(screen.getAllByText(/end time must be later than the start time/i).length).toBeGreaterThan(0);
  });

  it('does not submit availability without a selected resource', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });
    // no resource selected
    const callsBefore = sendMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    // no new POST
    await waitFor(() => {
      const posts = sendMock.mock.calls.slice(callsBefore).filter((c) => c[0].method === 'POST');
      expect(posts).toHaveLength(0);
    });
  });

  it('handles facility timezone lookup failure gracefully', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockRejectedValueOnce(transportFailure('offline'));
    // still load resources call will not happen because we awaited the lookup; but our code sets loadedFacilityCode after try/catch
    sendMock.mockResolvedValueOnce(resources([]));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));

    // page still shows facility section and loaded state
    expect(await screen.findByText('offline')).toBeTruthy();
  });

  it('shows facility lookup error code when present', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockRejectedValueOnce(transportFailure('server', 'FACILITY_LOOKUP_FAILED'));
    sendMock.mockResolvedValueOnce(resources([]));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));

    expect(await screen.findByText('server (FACILITY_LOOKUP_FAILED)')).toBeTruthy();
  });

  it('ignores empty facility load', () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('renders in Arabic and keeps the DST/local-time rule visible', async () => {
    wrap(<SchedulingAdminPage />, org, 'ar');
    expect(await screen.findByRole('heading', { name: 'إدارة الجدولة', level: 1 })).toBeTruthy();
    expect(screen.getAllByText(/التوقيت المحلي للمرفق/).length).toBeGreaterThan(0);
  });
});

describe('SchedulingAdminPage edge cases', () => {

  it('creates a room resource and shows kind in table', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([]));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));

    sendMock.mockResolvedValueOnce({ id: 'r2', facilityCode: 'MAIN', kind: 'room', code: 'ROOM-A', displayName: 'Room A' });
    sendMock.mockResolvedValueOnce(resources([{ id: 'r2', facilityCode: 'MAIN', kind: 'room', code: 'ROOM-A', displayName: 'Room A' }]));

    fireEvent.change(screen.getByLabelText('Resource kind'), { target: { value: 'room' } });
    fireEvent.change(screen.getByLabelText('Resource kind'), { target: { value: 'clinician' } });
    fireEvent.change(screen.getByLabelText('Resource kind'), { target: { value: 'room' } });
    fireEvent.change(screen.getByLabelText('Resource code'), { target: { value: 'ROOM-A' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Room A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));

    expect(await screen.findByText('Resource ROOM-A created.')).toBeTruthy();
    expect(screen.getAllByText('Room').length).toBeGreaterThan(0);
  });

  it('renders sparse resource fields defensively', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([{}]));

    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));

    // row renders with fallbacks
    expect(await screen.findByRole('button', { name: 'Selected resource' })).toBeTruthy();
  });

});

describe('SchedulingAdminPage edge cases (2)', () => {
  it('shows visit type command error without code', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockRejectedValueOnce(new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('server')).toBeTruthy();
  });

  it('shows availability command error without code', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });
    sendMock.mockRejectedValueOnce(new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    expect(await screen.findByText('server')).toBeTruthy();
  });
  it('clears facility selection when code is blank', () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    // no calls made and no loaded section
    expect(sendMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Facility time zone:/)).toBeNull();
  });

  it('falls back when facility timezone is not found', async () => {
    wrap(<SchedulingAdminPage />);
    // facilities list does not include the code
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'OTHER', name: 'Other', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([]));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    // falls back to local time hint label
    expect(await screen.findByText('Local wall-clock time (HH:MM, 24-hour).')).toBeTruthy();
  });

  it('shows validation errors for invalid availability fields', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: 'bad' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    expect(await screen.findByText('Correct the highlighted fields before continuing.')).toBeTruthy();
    expect(screen.getAllByText(/Enter a start time as HH:MM/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Enter an end time as HH:MM/).length).toBeGreaterThan(0);
  });

});

describe('SchedulingAdminPage edge cases (3)', () => {
  it('uses fallback values when create responses omit fields', async () => {
    wrap(<SchedulingAdminPage />);
    // load facility
    sendMock.mockResolvedValueOnce(facilitiesPage([{ code: 'MAIN', name: 'Main', timeZone: 'UTC' }]));
    sendMock.mockResolvedValueOnce(resources([]));
    fireEvent.change(screen.getByLabelText('Facility code', { selector: '#scheduling-facility-code' }), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load resources' }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));

    // resource create response missing code
    sendMock.mockResolvedValueOnce({});
    sendMock.mockResolvedValueOnce(resources([]));
    fireEvent.change(screen.getByLabelText('Resource code'), { target: { value: 'DR-2' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr Two' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));
    expect(await screen.findByText('Resource DR-2 created.')).toBeTruthy();

    // visit type response missing fields
    sendMock.mockResolvedValueOnce({});
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'CONSULT' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('Visit type CONSULT created (15 minutes).')).toBeTruthy();
    // The list entry must show the normalized fallback (not an empty code / 0 minutes).
    const visitTypeItems = screen.getAllByRole('listitem');
    expect(visitTypeItems.some((item) => item.textContent.includes('CONSULT') && item.textContent.includes('15'))).toBe(true);
  });

  it('replaces duplicate visit type code in session list', async () => {
    wrap(<SchedulingAdminPage />);
    sendMock.mockResolvedValueOnce({ code: 'FOLLOW_UP', durationMinutes: 15 });
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('Visit type FOLLOW_UP created (15 minutes).')).toBeTruthy();

    sendMock.mockResolvedValueOnce({ code: 'FOLLOW_UP', durationMinutes: 30 });
    fireEvent.change(screen.getByLabelText('Visit type code'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create visit type' }));
    expect(await screen.findByText('Visit type FOLLOW_UP created (30 minutes).')).toBeTruthy();

    // only one list item for FOLLOW_UP (notice text also contains it, so count list items)
    const followUpItems = screen.getAllByRole('listitem').filter((item) => item.textContent.includes('FOLLOW_UP'));
    expect(followUpItems).toHaveLength(1);
    expect(followUpItems[0]?.textContent).toContain('30');
  });

  it('shows availability fallback values when response omits fields', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    // select Tuesday
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '08:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '12:00' } });
    sendMock.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    expect(await screen.findByText(/Availability window added for DR-1/)).toBeTruthy();
    expect(screen.getAllByText((_, node) => node?.tagName === 'LI' && (node.textContent.includes('Tuesday 08:00–12:00'))).length).toBeGreaterThan(0);
  });

});

describe('SchedulingAdminPage edge cases (4)', () => {
  it('shows resource command error without code', async () => {
    wrap(<SchedulingAdminPage />);
    fireEvent.change(screen.getByLabelText('Facility code (for resource)'), { target: { value: 'MAIN' } });
    fireEvent.change(screen.getByLabelText('Resource code'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Dr One' } });
    sendMock.mockRejectedValueOnce(new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Create resource' }));
    expect(await screen.findByText('server')).toBeTruthy();
  });

  it('shows validation error for invalid weekday', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Weekday'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    expect(await screen.findByText('Correct the highlighted fields before continuing.')).toBeTruthy();
    expect(screen.getAllByText(/Select a weekday/).length).toBeGreaterThan(0);
  });

  it('renders an unexpected weekday value defensively', async () => {
    wrap(<SchedulingAdminPage />);
    await loadFacility('MAIN', 'UTC');
    fireEvent.change(screen.getByLabelText('Selected resource'), { target: { value: 'DR-1' } });
    fireEvent.change(screen.getByLabelText('Start (local time)'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('End (local time)'), { target: { value: '17:00' } });
    sendMock.mockResolvedValueOnce({ facilityCode: 'MAIN', resourceCode: 'DR-1', weekday: 9, startLocal: '09:00', endLocal: '17:00' });
    fireEvent.click(screen.getByRole('button', { name: 'Add availability window' }));
    expect(await screen.findByText(/Availability window added for DR-1/)).toBeTruthy();
    expect(screen.getAllByText((_, node) => node?.tagName === 'LI' && (node.textContent.includes('9 09:00–17:00'))).length).toBeGreaterThan(0);
  });
});
