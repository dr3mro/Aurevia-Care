import { Suspense } from 'react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function lastDescriptor(): RequestDescriptor {
  const call = sendMock.mock.calls[sendMock.mock.calls.length - 1];
  if (!call) throw new Error('no send call');
  return call[0];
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
  it('renders in English and Arabic', async () => {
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

  it('checks in using appointment version', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    // select row -> loads appointment
    sendMock.mockResolvedValueOnce(appointmentView(5));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/appointments/apt-1')).toBe(true));
    await act(async () => { await Promise.resolve(); });

    sendMock.mockResolvedValueOnce(worklistItem({ version: 2 })); // check-in response
    sendMock.mockResolvedValueOnce([worklistItem({ version: 2 })]); // worklist reload
    sendMock.mockResolvedValueOnce(appointmentView(6)); // appointment reload
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');
    await waitFor(() => expect(sendMock.mock.calls.filter((c) => String(c[0].url).includes('/api/v1/appointments/apt-1')).length).toBe(2));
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
    expect((screen.getByRole('button', { name: 'Transfer' }) as HTMLButtonElement).disabled).toBe(true);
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
    expect((screen.getByRole('button', { name: 'Record vitals' }) as HTMLButtonElement).disabled).toBe(true);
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
    expect((screen.getByRole('button', { name: 'Record vitals' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    await screen.findByText(/Vitals recorded\./);
    view.unmount();
  });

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
    sendMock.mockResolvedValueOnce({ ...appointmentView(3).appointment, version: 4, state: 'no_show' });
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    await screen.findByText('Appointment updated.');

    // reschedule
    sendMock.mockResolvedValueOnce(appointmentView(4));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await waitFor(() => expect(sendMock.mock.calls.filter((c) => c[0].url === '/api/v1/appointments/apt-1').length).toBeGreaterThan(1));
    await act(async () => { await Promise.resolve(); });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'needs later slot' } });
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T10:00' } });
    sendMock.mockResolvedValueOnce({ ...appointmentView(4).appointment, version: 5, state: 'booked' });
    sendMock.mockResolvedValueOnce([worklistItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    await screen.findByText('Appointment updated.');
  });
});
