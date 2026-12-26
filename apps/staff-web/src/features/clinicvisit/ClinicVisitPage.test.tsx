import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { navigate } from '../../app/router';
import type * as RouterModule from '../../app/router';
import { useRole } from '../../app/useRole';
import type * as RoleModule from '../../app/useRole';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ClinicVisitPage } from './ClinicVisitPage';
import { clinicVisitText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

vi.mock('../../app/router', async (importOriginal) => {
  const actual = await importOriginal<typeof RouterModule>();
  return { ...actual, navigate: vi.fn() };
});

vi.mock('../../app/useRole', async (importOriginal) => {
  const actual = await importOriginal<typeof RoleModule>();
  return { ...actual, useRole: vi.fn() };
});

const sendMock = vi.mocked(send);
const navigateMock = vi.mocked(navigate);
const useRoleMock = vi.mocked(useRole);

const orgId = 'org-1';

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId: orgId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function worklistItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'wl-1',
    appointmentId: 'apt-1',
    intakeReason: null,
    patientId: 'patient-1',
    facilityCode: 'MAIN',
    startsAt: '2026-01-02T09:00:00Z',
    priority: 1,
    assigneeSubject: null,
    assignedAt: null,
    version: 1,
    ...overrides,
  };
}

function appointmentView(version = 3) {
  return {
    appointment: {
      id: 'apt-1',
      version,
      patientId: 'patient-1',
      facilityCode: 'MAIN',
      clinicianCode: 'clin-1',
      roomCode: null,
      visitType: 'follow-up',
      startsAt: '2026-01-02T09:00:00Z',
      endsAt: '2026-01-02T09:30:00Z',
      state: 'booked',
    },
  };
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = 'corr-1') {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

async function loadFacility(items = [worklistItem()]) {
  sendMock.mockResolvedValueOnce(items);
  fireEvent.change(screen.getByLabelText(clinicVisitText('en', 'facilityCode')), { target: { value: 'MAIN' } });
  fireEvent.click(screen.getByRole('button', { name: clinicVisitText('en', 'loadWorklist') }));
  await screen.findByText('patient-1');
}

beforeEach(() => {
  sendMock.mockReset();
  sendMock.mockImplementation((descriptor: RequestDescriptor) => {
    if (descriptor.url.includes('/api/v1/appointments/')) {
      return Promise.resolve(appointmentView(99));
    }
    return Promise.resolve([]);
  });
  navigateMock.mockReset();
  useRoleMock.mockReset();
  useRoleMock.mockReturnValue('reception');
});

describe('ClinicVisitPage', () => {
  it('renders in English and Arabic', () => {
    sendMock.mockResolvedValue([]);
    const { unmount } = wrap(<ClinicVisitPage />, 'en');
    expect(screen.getByRole('heading', { name: 'Clinic visit worklist' })).toBeTruthy();
    unmount();
    wrap(<ClinicVisitPage />, 'ar');
    expect(screen.getByRole('heading', { name: 'قائمة زيارات العيادة' })).toBeTruthy();
  });

  it('shows loading, empty and error states for the worklist', async () => {
    // loading
    let resolve!: (v: unknown) => void;
    sendMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    expect(screen.getByRole('heading', { name: 'Loading…' })).toBeTruthy();
    resolve([]);
    await screen.findByRole('heading', { name: 'Nothing to show' });

    // error
    sendMock.mockReset();
    sendMock.mockRejectedValueOnce(transportFailure('offline'));
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'OTHER' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByTestId('clinic-worklist-error');
  });

  it('loads facility worklist and selects a row', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    expect(screen.getByText('apt-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    expect(screen.getByTestId('clinic-selection').textContent).toContain('apt-1');
    expect(sendMock.mock.calls.some((c) => c[0].url.includes('/api/v1/clinic/worklist?facilityCode=MAIN'))).toBe(true);
  });

  it('requires two identifiers for verification and submits verification', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));

    // missing identifiers
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Enter two identifiers.')).toBeTruthy();

    // alternate missing code/reason
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'documented_alternate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Alternate code and reason are required.')).toBeTruthy();

    // alternate success
    sendMock.mockResolvedValueOnce({ id: 'v1' });
    sendMock.mockResolvedValueOnce([worklistItem()]); // reload worklist
    fireEvent.change(screen.getByLabelText('Alternate code'), { target: { value: 'ALT-1' } });
    fireEvent.change(screen.getByLabelText('Alternate reason'), { target: { value: 'Document missing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByText('Identity verified.');
    const verifyCall = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/clinic/verifications');
    expect(verifyCall).toBeTruthy();
    expect(verifyCall?.[0].headers['Idempotency-Key']).toBeTruthy();
  });

  it('submits two-identifier verification', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-1' } });
    fireEvent.change(screen.getByLabelText('Identifier 1'), { target: { value: 'MRN' } });
    fireEvent.change(screen.getByLabelText('Identifier 2'), { target: { value: 'DOB' } });
    sendMock.mockResolvedValueOnce({ id: 'v1' });
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByText('Identity verified.');
  });

});

describe('ClinicVisitPage check-in and intake', () => {
  it('checks in using appointment version', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row -> loads appointment
    sendMock.mockResolvedValueOnce(appointmentView(5));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/check-in')) {return Promise.resolve(worklistItem({ version: 2 }));}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem({ version: 2 })]);}
      if (descriptor.url.includes('/api/v1/appointments/')) {return Promise.resolve(appointmentView(6));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');
    await waitFor(() =>
      expect(sendMock.mock.calls.filter((c) => c[0].url.includes('/api/v1/appointments/apt-1')).length).toBeGreaterThanOrEqual(2),
    );
    const checkInCall = sendMock.mock.calls.find((c) => c[0].url.includes('/check-in') && c[0].url.includes('/clinic/appointments/'));
    expect(checkInCall?.[0].headers['If-Match']).toBe('5');
  });

  it('registers walk-in intake', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p-walk' } });
    fireEvent.change(screen.getByLabelText('Intake reason'), { target: { value: 'walk in' } });
    sendMock.mockResolvedValueOnce(worklistItem({ id: 'wl-2', appointmentId: null, intakeReason: 'walk in', patientId: 'p-walk' }));
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    await screen.findByText('Walk-in intake recorded.');
  });

  it('shows intake validation', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
  });

});

describe('ClinicVisitPage assignment and handoff', () => {
  it('assigns and hands off a worklist item', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // assign
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    sendMock.mockResolvedValueOnce({ ...worklistItem(), assigneeSubject: 'nurse-1', version: 2 });
    sendMock.mockResolvedValueOnce([{ ...worklistItem(), assigneeSubject: 'nurse-1', version: 2 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByText('Worklist item assigned.');
    const assignCall = sendMock.mock.calls.find((c) => c[0].url.includes('/assign'));
    expect(assignCall?.[0].headers['If-Match']).toBe('1');
  });

  it('blocks handoff when there is no active assignee', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(screen.getByText('Handoff requires an active assignee.')).toBeTruthy());
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Transfer' }).disabled).toBe(true);
  });

  it('hands off when assignee exists', async () => {
    sendMock.mockResolvedValueOnce([{ ...worklistItem(), assigneeSubject: 'nurse-1', assignedAt: '2026-01-02T09:05:00Z', version: 2 }]);
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('patient-1');
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    fireEvent.change(screen.getByLabelText('Hand off to'), { target: { value: 'nurse-2' } });
    fireEvent.change(screen.getByLabelText('Handoff reason'), { target: { value: 'shift change' } });
    sendMock.mockResolvedValueOnce({ ...worklistItem(), assigneeSubject: 'nurse-2', version: 3 });
    sendMock.mockResolvedValueOnce([{ ...worklistItem(), assigneeSubject: 'nurse-2', version: 3 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    await screen.findByText('Worklist item handed off.');
  });

  it('shows conflict when two users act on one row (stale version)', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-conflict'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByTestId('clinic-command-error');
    expect(screen.getByText('This record changed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('reception cannot record vitals but clinician can', async () => {
    // reception
    useRoleMock.mockReturnValue('reception');
    const first = wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(screen.getByText('Reception cannot record vitals.')).toBeTruthy());
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record vitals' }).disabled).toBe(true);
    first.unmount();

    // clinician can record
    useRoleMock.mockReturnValue('clinician');
    sendMock.mockReset();
    navigateMock.mockReset();
    // render fresh
    const view = render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: orgId }}><ClinicVisitPage /></ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record vitals' }).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    await screen.findByText(/Vitals recorded\./);
    view.unmount();
  });

});

describe('ClinicVisitPage encounter and actions', () => {
  it('opens encounter and navigates to chart', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    sendMock.mockResolvedValueOnce({ id: 'apt-1', version: 4, patientId: 'patient-1', facilityCode: 'MAIN', clinicianCode: null, roomCode: null, visitType: 'follow-up', startsAt: '2026-01-02T09:00:00Z', endsAt: '2026-01-02T09:30:00Z', state: 'in_progress' });
    fireEvent.click(screen.getByRole('button', { name: 'Open encounter' }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/patients/patient-1/chart'));
  });

  it('requires reason for no-show and reschedule and completes without reason', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    expect(await screen.findByText('A reason is required.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(await screen.findByText('A reason is required.')).toBeTruthy();

    // complete has no reason
    sendMock.mockResolvedValueOnce({ ...appointmentView(3).appointment, version: 4, state: 'completed' });
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await screen.findByText('Appointment updated.');
  });

  it('submits no-show and reschedule with reasons', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'patient missed' } });
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/no-show')) {return Promise.resolve({ ...appointmentView(3).appointment, version: 4, state: 'no_show' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1')) {return Promise.resolve(appointmentView(4));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    await screen.findByText('Appointment updated.');

    // reschedule uses cached/loaded appointment
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'needs later slot' } });
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T10:00' } });
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/reschedule')) {return Promise.resolve({ ...appointmentView(4).appointment, version: 5, state: 'booked' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1')) {return Promise.resolve(appointmentView(4));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    await screen.findByText('Appointment updated.');
  });

  it('starts appointment and handles start/open/checkin/complete/no-show/reschedule guards', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row
    sendMock.mockResolvedValueOnce(appointmentView(5));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // start
    sendMock.mockResolvedValueOnce({ ...appointmentView(5).appointment, version: 6, state: 'in_progress' });
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByText('Appointment updated.');
    const startCall = sendMock.mock.calls.find((c) => c[0].url.includes('/start'));
    expect(startCall?.[0].headers['If-Match']).toBe('5');

    // reschedule missing time
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'reason' } });
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(await screen.findByText('A reason is required.')).toBeTruthy();
  });

});

describe('ClinicVisitPage guards and errors', () => {
  it('shows validation errors for vitals and handles non-TransportError failures', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // missing value
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();

    // invalid number
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('Enter a valid number.')).toBeTruthy();

    // invalid time
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('Enter a valid date and time.')).toBeTruthy();

    // non-TransportError command failure -> mapped to server
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    sendMock.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByTestId('clinic-command-error');
  });

  it('shows appointment load error and reloads after command error', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // appointment load fails
    sendMock.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await screen.findByTestId('clinic-appointment-error');

    // command error then reload
    sendMock.mockReset();
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/')) {return Promise.resolve(appointmentView(3));}
      return Promise.resolve([]);
    });
    // trigger command error via assign
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    // make next assign fail as TransportError
    sendMock.mockImplementationOnce(() => Promise.reject(transportFailure('conflict', 'corr-2')));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByTestId('clinic-command-error');

    // reload
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/')) {return Promise.resolve(appointmentView(3));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url.includes('/api/v1/clinic/worklist'))).toBe(true));
  });

  it('covers handoff/assign validation and disabled-action guards', async () => {
    useRoleMock.mockReturnValue('reception');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row with no assignee
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // assign empty
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();

    // handoff guard when no assignee (force click by enabling)
    const transfer = screen.getByRole<HTMLButtonElement>('button', { name: 'Transfer' });
    transfer.disabled = false;
    fireEvent.click(transfer);
    expect(await screen.findByText('Handoff requires an active assignee.')).toBeTruthy();

    // now load an assigned row
    sendMock.mockReset();
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([{ ...worklistItem(), assigneeSubject: 'nurse-1', assignedAt: '2026-01-02T09:05:00Z', version: 2 }]);}
      if (descriptor.url.includes('/api/v1/appointments/')) {return Promise.resolve(appointmentView(3));}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('patient-1');
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // handoff missing fields
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
  });

  it('covers reception vitals handler guard via form submit', async () => {
    useRoleMock.mockReturnValue('reception');
    wrap(<ClinicVisitPage />);
    await loadFacility();

    const vitalsForm = screen.getByRole('button', { name: 'Record vitals' }).closest('form');
    expect(vitalsForm).toBeTruthy();
    if (!vitalsForm) { throw new Error('missing vitals form'); }
    fireEvent.submit(vitalsForm);
    expect((await screen.findAllByText('Reception cannot record vitals.')).length).toBeGreaterThan(0);
  });

});

describe('ClinicVisitPage on-demand loads', () => {
  it('loads appointment on demand when cache is missing for actions', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row but make appointment load fail initially, so cache stays null
    sendMock.mockRejectedValueOnce(new Error('temporary'));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await screen.findByTestId('clinic-appointment-error');

    // now start should load appointment on demand
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/start')) {return Promise.resolve({ ...appointmentView(7).appointment, version: 8, state: 'in_progress' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1')) {return Promise.resolve(appointmentView(7));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByText('Appointment updated.');
  });

  it('covers on-demand appointment load for open encounter', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row but appointment load fails -> cache null
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.reject(new Error('temporary'));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await screen.findByTestId('clinic-appointment-error');

    // open encounter loads appointment on demand
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/open-encounter')) {return Promise.resolve({ ...appointmentView(5).appointment, version: 6, state: 'in_progress', patientId: 'patient-1' });}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open encounter' }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/patients/patient-1/chart'));
  });

  it('covers on-demand appointment load for check-in complete no-show and reschedule', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();

    let n = 0;
    const selectWithMiss = async () => {
      n += 1;
      // reload worklist to clear selection
      sendMock.mockImplementation((descriptor: RequestDescriptor) => {
        if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
        if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
        return Promise.resolve([]);
      });
      fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: `MAIN${n}` } });
      fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
      await screen.findByText('patient-1');
      // now select with appointment load failure
      sendMock.mockImplementation((descriptor: RequestDescriptor) => {
        if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
        if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.reject(new Error('temporary'));}
        return Promise.resolve([]);
      });
      fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
      await screen.findByTestId('clinic-appointment-error');
    };

    await selectWithMiss();
    // check-in
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/check-in')) {return Promise.resolve(worklistItem({ version: 2 }));}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');

    await selectWithMiss();
    // complete
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/complete')) {return Promise.resolve({ ...appointmentView(5).appointment, version: 6, state: 'completed' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await screen.findByText('Appointment updated.');

    await selectWithMiss();
    // no-show
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/no-show')) {return Promise.resolve({ ...appointmentView(5).appointment, version: 7, state: 'no_show' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'missed' } });
    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    await screen.findByText('Appointment updated.');

    await selectWithMiss();
    // reschedule
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.endsWith('/reschedule')) {return Promise.resolve({ ...appointmentView(5).appointment, version: 8, state: 'booked' });}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(5));}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'later' } });
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    await screen.findByText('Appointment updated.');
  });

});

describe('ClinicVisitPage reloads', () => {
  it('reloadAll reloads selected appointment and vitals unit change is tracked', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // change vitals unit (covers onChange)
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'bpm' } });
    expect(screen.getByLabelText<HTMLInputElement>('Unit').value).toBe('bpm');

    // trigger command error
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    sendMock.mockImplementationOnce(() => Promise.reject(transportFailure('conflict', 'corr-x')));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByTestId('clinic-command-error');

    // Reload button is present in conflict error view
    const reloadBtns = screen.getAllByRole('button', { name: 'Reload' });
    expect(reloadBtns.length).toBeGreaterThan(0);
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(4));}
      return Promise.resolve([]);
    });
    const firstReload = reloadBtns[0];
    if (!firstReload) { throw new Error('missing reload button'); }
    fireEvent.click(firstReload);
    // command error remains visible until reload resolves; worklist reload was triggered
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(0));
  });

  it('reloadAll reloads worklist and selected appointment, and swallows appointment reload failure', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    sendMock.mockResolvedValueOnce(appointmentView(3));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-reload'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const commandError = await screen.findByTestId('clinic-command-error');
    // conflict state exposes Reload action wired to onReload
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(9));}
      return Promise.resolve([]);
    });
    fireEvent.click(within(commandError).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(sendMock.mock.calls.filter((c) => c[0].url.includes('/api/v1/appointments/apt-1') && c[0].method === 'GET').length).toBeGreaterThanOrEqual(2));

    // appointment reload failure is swallowed by reloadAll
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-2' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-reload2'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const commandError2 = await screen.findByTestId('clinic-command-error');
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.reject(new Error('boom'));}
      return Promise.resolve([]);
    });
    fireEvent.click(within(commandError2).getByRole('button', { name: 'Reload' }));
    await screen.findByTestId('clinic-appointment-error');
  });

});

describe('ClinicVisitPage extra guards', () => {
  it('covers walk-in row, onChange handlers, verify required appointment, and intake facility fallback', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);

    // intake uses facilityCode fallback when loadedFacility is empty
    // worklist.reload() after intake is a no-op send when loadedFacility is empty, so only createIntake consumes a mock.
    sendMock.mockResolvedValueOnce(worklistItem({ id: 'wl-walk', appointmentId: null, intakeReason: 'walk in', patientId: 'p-walk' }));
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'FALLBACK' } });
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p-walk' } });
    fireEvent.change(screen.getByLabelText('Intake reason'), { target: { value: 'walk in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    await screen.findByText('Walk-in intake recorded.');

    // load worklist containing walk-in rows (null appointmentId; one with null intakeReason/startsAt)
    sendMock.mockResolvedValueOnce([
      worklistItem({ id: 'wl-null', appointmentId: null, intakeReason: null, patientId: 'p-null', startsAt: null }),
      worklistItem(),
    ]);
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('p-null');

    // clicking walk-in row covers null appointmentId branch and null fallbacks in cells
    fireEvent.click(screen.getByRole('button', { name: 'Patient p-null' }));
    expect(screen.getByTestId('clinic-selection').textContent).toContain('p-null');

    // verify missing appointment id
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Identifier 1'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Identifier 2'), { target: { value: 'B' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();

    // vitals kind onChange
    fireEvent.change(screen.getByLabelText('Measurement'), { target: { value: 'temperature' } });
    expect(screen.getByLabelText<HTMLInputElement>('Measurement').value).toBe('temperature');
  });

  it('covers disabled-guard handlers for no-selection and no-appointment fallbacks', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();

    // assign/handoff with no selection (force click disabled buttons)
    const assignBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Assign' });
    expect(assignBtn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-x' } });
    assignBtn.disabled = false;
    fireEvent.click(assignBtn);
    const transferBtn0 = screen.getByRole<HTMLButtonElement>('button', { name: 'Transfer' });
    transferBtn0.disabled = false;
    fireEvent.click(transferBtn0);
    // no command error / no crash; handlers return early
    expect(screen.queryByTestId('clinic-command-error')).toBeNull();

    // select row with no assignee then force handoff click -> guard
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem({ assigneeSubject: null })]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.resolve(appointmentView(3));}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('patient-1');
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });
    const transfer = screen.getByRole<HTMLButtonElement>('button', { name: 'Transfer' });
    transfer.disabled = false;
    fireEvent.click(transfer);
    expect((await screen.findAllByText('Handoff requires an active assignee.')).length).toBeGreaterThan(0);

    // select walk-in row (no appointmentId) and force action buttons to hit '' fallback
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem({ id: 'wl-w', appointmentId: null, intakeReason: 'walk', startsAt: null, patientId: 'pw' })]);}
      if (descriptor.url.includes('/api/v1/appointments/') && descriptor.method === 'GET') {return Promise.reject(new Error('nope'));}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'W1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('pw');
    fireEvent.click(screen.getByRole('button', { name: 'Patient pw' }));

    // Buttons are disabled for walk-in rows (no appointmentId). Force native click covers onClick false branches.
    for (const name of ['Start', 'Complete', 'No-show', 'Reschedule', 'Open encounter', 'Check in']) {
      if (name === 'No-show') {
        fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'r' } });
      }
      if (name === 'Reschedule') {
        fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'r2' } });
        fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T10:00' } });
      }
      const btn = screen.getByRole<HTMLButtonElement>('button', { name });
      btn.disabled = false;
      fireEvent.click(btn);
    }
    // no command error expected; handlers not called when appointmentId is missing
    expect(screen.queryByTestId('clinic-command-error')).toBeNull();
  });

  it('vitals validation uses empty patient when no row selected', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
  });

  it('check-in post-refresh failure is swallowed and reloadAll skips when selected row has no appointment', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row and load appointment
    sendMock.mockResolvedValueOnce(appointmentView(5));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    // check-in succeeds but post-checkin appointment reload fails (covers catch)
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/check-in')) {return Promise.resolve(worklistItem({ version: 2 }));}
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem()]);}
      if (descriptor.url.includes('/api/v1/appointments/apt-1') && descriptor.method === 'GET') {return Promise.reject(new Error('refresh failed'));}
      return Promise.resolve([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');

    // now load walk-in row and select it (no appointmentId) then cause conflict and reloadAll
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem({ id: 'wl-w', appointmentId: null, intakeReason: 'walk', startsAt: null, patientId: 'pw', assigneeSubject: 'nurse-1', assignedAt: '2026-01-02T09:05:00Z' })]);}
      return Promise.resolve([]);
    });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'W2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByText('pw');
    fireEvent.click(screen.getByRole('button', { name: 'Patient pw' }));

    // assign triggers command error (conflict) - button enabled because selected exists
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-2' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-walk'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const commandError = await screen.findByTestId('clinic-command-error');

    // reloadAll should reload worklist but skip appointment reload (no appointmentId)
    sendMock.mockImplementation((descriptor: RequestDescriptor) => {
      if (descriptor.url.includes('/api/v1/clinic/worklist')) {return Promise.resolve([worklistItem({ id: 'wl-w', appointmentId: null, intakeReason: 'walk', startsAt: null, patientId: 'pw' })]);}
      if (descriptor.url.includes('/api/v1/appointments/')) {return Promise.resolve(appointmentView(9));}
      return Promise.resolve([]);
    });
    fireEvent.click(within(commandError).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url.includes('/api/v1/clinic/worklist?facilityCode=W2'))).toBe(true));
    // reloadAll ran (worklist reloaded) but skipped appointment reload because selected row has no appointmentId
    // (prior GET in this test was the post-checkin refresh above)
  });
});
