import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value,
  });
}

function wrap(ui: ReactElement, locale: Locale = 'en', organizationId = 'org-1') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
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

function appointmentView(version = 3, id = 'apt-1', patientId = 'patient-1') {
  return {
    appointment: {
      id,
      version,
      patientId,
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

function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  correlationId = 'corr-1',
  code?: string,
) {
  return new TransportError(kind, { correlationId, code, retryAfterSeconds: undefined });
}

function mockRoutes(overrides: {
  worklist?: (descriptor: RequestDescriptor) => Promise<unknown>;
  appointment?: (descriptor: RequestDescriptor) => Promise<unknown>;
  post?: (descriptor: RequestDescriptor) => Promise<unknown>;
} = {}) {
  sendMock.mockImplementation((descriptor: RequestDescriptor) => {
    if (descriptor.method === 'POST' && overrides.post !== undefined) {
      return overrides.post(descriptor);
    }
    if (descriptor.url.includes('/api/v1/clinic/worklist') && descriptor.method === 'GET') {
      return overrides.worklist === undefined ? Promise.resolve([worklistItem()]) : overrides.worklist(descriptor);
    }
    if (descriptor.url.includes('/api/v1/appointments/') && descriptor.method === 'GET') {
      return overrides.appointment === undefined ? Promise.resolve(appointmentView(3)) : overrides.appointment(descriptor);
    }
    return Promise.resolve({});
  });
}

async function loadFacility(facility = 'MAIN', expectedText = 'patient-1') {
  fireEvent.change(screen.getByLabelText(clinicVisitText('en', 'facilityCode')), {
    target: { value: facility },
  });
  fireEvent.click(screen.getByRole('button', { name: clinicVisitText('en', 'loadWorklist') }));
  await screen.findByText(expectedText);
}

async function selectRow(label = 'Patient apt-1') {
  fireEvent.click(screen.getByRole('button', { name: label }));
  await waitFor(() =>
    expect(sendMock.mock.calls.some((call) => call[0].url.includes('/api/v1/appointments/'))).toBe(true),
  );
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  sendMock.mockReset();
  mockRoutes();
  navigateMock.mockReset();
  useRoleMock.mockReset();
  useRoleMock.mockReturnValue('reception');
});

afterEach(() => {
  if (originalClipboard === undefined) {
    Reflect.deleteProperty(navigator, 'clipboard');
  } else {
    Object.defineProperty(navigator, 'clipboard', originalClipboard);
  }
});

describe('ClinicVisitPage rendering, i18n, and worklist states', () => {
  it('renders in English and Arabic RTL', async () => {
    const first = wrap(<ClinicVisitPage />, 'en');
    expect(screen.getByRole('heading', { name: 'Clinic visit worklist' })).toBeTruthy();
    await act(async () => { await Promise.resolve(); });
    first.unmount();

    const second = wrap(<ClinicVisitPage />, 'ar');
    expect(screen.getByRole('heading', { name: 'قائمة زيارات العيادة' })).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    await act(async () => { await Promise.resolve(); });
    second.unmount();
  });

  it('shows loading, empty, error, and session-expired states for the worklist', async () => {
    let resolveLoad!: (value: unknown) => void;
    mockRoutes({ worklist: () => new Promise((resolve) => { resolveLoad = resolve; }) });
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'MAIN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    expect(screen.getByRole('heading', { name: 'Loading…' })).toBeTruthy();
    resolveLoad([]);
    await screen.findByRole('heading', { name: 'Nothing to show' });

    mockRoutes({ worklist: () => Promise.reject(transportFailure('offline')) });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'ERR1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    await screen.findByTestId('clinic-worklist-error');

    mockRoutes({ worklist: () => Promise.reject(transportFailure('session-expired')) });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'ERR2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load worklist' }));
    const errBox = await screen.findByTestId('clinic-worklist-error');
    fireEvent.click(within(errBox).getByRole('button', { name: 'Sign in' }));
    expect(navigateMock).toHaveBeenCalledWith('/signed-out');
  });

  it('renders accessible table-region with aria-pressed and BiDi isolation', async () => {
    mockRoutes({
      worklist: () =>
        Promise.resolve([
          worklistItem({
            id: 'wl-1',
            assigneeSubject: 'nurse-1',
            assignedAt: '2026-01-02T09:05:00Z',
          }),
          worklistItem({
            id: 'wl-2',
            appointmentId: null,
            intakeReason: 'زيارة طارئة',
            patientId: 'patient-2',
            startsAt: null,
          }),
          worklistItem({
            id: 'wl-3',
            appointmentId: null,
            intakeReason: null,
            patientId: 'patient-3',
            startsAt: null,
          }),
        ]),
    });
    const { container } = wrap(<ClinicVisitPage />);
    await loadFacility();
    const region = screen.getByRole('region', { name: 'Worklist' });
    expect(region.className).toBe('table-region');
    expect(region.tabIndex).toBe(0);
    expect(container.querySelectorAll('.table-region[role="region"]')).toHaveLength(1);
    const btn = screen.getByRole('button', { name: 'Patient apt-1' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.closest('tr')?.hasAttribute('aria-selected')).toBe(false);
    expect(btn.querySelector('bdi[dir="ltr"]')).toBeTruthy();

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('clinic-selection').textContent).toContain('apt-1');
    fireEvent.click(screen.getByRole('button', { name: 'Patient patient-2' }));
    expect(screen.getByTestId('clinic-selection').textContent).toContain('patient-2');
    expect(screen.getByText('زيارة طارئة').tagName).toBe('BDI');
  });
});

describe('ClinicVisitPage verification, check-in, and intake', () => {
  it('validates bounded identifier categories and documented alternate', async () => {
    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Select at least two identifier categories.')).toBeTruthy();

    const dob = screen.getByLabelText('Date of birth (DOB)');
    const visitDate = screen.getByLabelText('Visit date (VISIT_DATE)');
    fireEvent.click(dob);
    fireEvent.click(visitDate);
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(
      await screen.findByText('Include at least one strong identifier (MRN, GOV_ID, or PATIENT_ACCOUNT).'),
    ).toBeTruthy();

    fireEvent.click(visitDate);
    const mrn = screen.getByLabelText('Medical record number (MRN)');
    fireEvent.click(mrn);
    mockRoutes({ post: () => Promise.resolve({ id: 'v-1' }) });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByText('Identity verified.');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify' }).disabled).toBe(false),
    );
    const verifyCall = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/clinic/verifications');
    expect(verifyCall?.[0].body).toEqual({
      appointmentId: 'apt-9',
      identifiers: ['DOB', 'MRN'],
      method: 'two_identifiers',
      alternateCode: null,
      alternateReason: null,
    });

    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'documented_alternate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Alternate code and reason are required.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Alternate code'), { target: { value: 'ALT_1' } });
    fireEvent.change(screen.getByLabelText('Alternate reason'), { target: { value: 'No card' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByText('Identity verified.');
  });

  it('checks in a verified appointment before it appears on the worklist', async () => {
    mockRoutes({
      appointment: () => Promise.resolve(appointmentView(5, 'apt-new')),
      post: (d) =>
        d.url.includes('/check-in')
          ? Promise.resolve(worklistItem({ appointmentId: 'apt-new', version: 2 }))
          : Promise.resolve({}),
    });
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');
    const checkIn = sendMock.mock.calls.find((c) => c[0].url.includes('/apt-new/check-in'));
    expect(checkIn?.[0].headers['If-Match']).toBe('5');
  });

  it('validates and creates walk-in intake using facilityCode fallback and loadedFacility', async () => {
    wrap(<ClinicVisitPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'FALLBACK' } });
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p-walk' } });
    fireEvent.change(screen.getByLabelText('Intake reason'), { target: { value: 'Walk in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    await screen.findByText('Walk-in intake recorded.');
    const intake = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/clinic/worklist/intake');
    expect(intake?.[0].body).toEqual({
      facilityCode: 'FALLBACK',
      patientId: 'p-walk',
      reason: 'Walk in',
    });

    await loadFacility('MAIN');
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p-walk-2' } });
    fireEvent.change(screen.getByLabelText('Intake reason'), { target: { value: 'Urgent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register walk-in' }));
    await screen.findByText('Walk-in intake recorded.');
  });
});

describe('ClinicVisitPage role gating, assignment, and handoff', () => {
  it('enforces backend-aligned role gating for reception and clinician', async () => {
    useRoleMock.mockReturnValue('reception');
    const first = wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Open encounter' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Complete' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record vitals' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Assign' }).disabled).toBe(false);
    first.unmount();

    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
    await loadFacility();
    await selectRow();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Open encounter' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Complete' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record vitals' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Assign' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'No-show' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reschedule' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Register walk-in' }).disabled).toBe(true);
  });

  it('renders assign validation error inside AssignSection and executes assign and handoff', async () => {
    mockRoutes({
      worklist: () => Promise.resolve([worklistItem({ assigneeSubject: null, version: 1 })]),
      post: () => Promise.resolve(worklistItem({ assigneeSubject: 'nurse-1', version: 2 })),
    });
    wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();
    const assignSection = screen.getByRole('region', { name: 'Assign' });
    const handoffSection = screen.getByRole('region', { name: 'Handoff' });
    fireEvent.click(within(assignSection).getByRole('button', { name: 'Assign' }));
    expect(within(assignSection).getByRole('alert').textContent).toBe('This field is required.');
    expect(within(handoffSection).queryByRole('alert')).toBeNull();
    expect(within(handoffSection).getByText('Handoff requires an active assignee.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    fireEvent.click(within(assignSection).getByRole('button', { name: 'Assign' }));
    await screen.findByText('Worklist item assigned.');

    mockRoutes({
      worklist: () =>
        Promise.resolve([worklistItem({ assigneeSubject: 'nurse-1', assignedAt: '2026-01-02T09:05:00Z', version: 2 })]),
      post: () => Promise.resolve(worklistItem({ assigneeSubject: 'nurse-2', version: 3 })),
    });
    await loadFacility('MAIN2');
    await selectRow();
    fireEvent.click(within(handoffSection).getByRole('button', { name: 'Transfer' }));
    expect(within(handoffSection).getByRole('alert').textContent).toBe('This field is required.');
    fireEvent.change(screen.getByLabelText('Hand off to'), { target: { value: 'nurse-2' } });
    fireEvent.change(screen.getByLabelText('Handoff reason'), { target: { value: 'Shift change' } });
    fireEvent.click(within(handoffSection).getByRole('button', { name: 'Transfer' }));
    await screen.findByText('Worklist item handed off.');
  });
});

describe('ClinicVisitPage vitals, encounter, and appointment lifecycle', () => {
  it('blocks reception vitals submit', () => {
    useRoleMock.mockReturnValue('reception');
    wrap(<ClinicVisitPage />);
    const vitalsForm = screen.getByRole('button', { name: 'Record vitals' }).closest('form');
    if (vitalsForm === null) { throw new Error('missing vitals form'); }
    fireEvent.submit(vitalsForm);
    expect(screen.getAllByText('Reception cannot record vitals.').length).toBeGreaterThan(0);
  });

  it('validates and persists clinician vitals to chart entries', async () => {
    useRoleMock.mockReturnValue('clinician');
    wrap(<ClinicVisitPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
    await loadFacility();
    await selectRow();
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'bad' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('Enter a valid number.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    expect(await screen.findByText('Enter a valid date and time.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Measurement'), { target: { value: 'heart rate' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'bpm' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    await screen.findByText(/Vitals recorded\./);
    const vitalsCall = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/chart/records/entries');
    expect(vitalsCall?.[0].headers['Idempotency-Key']).toBeTruthy();
    expect(vitalsCall?.[0].body).toEqual({
      patientId: 'patient-1', encounterId: 'apt-1', type: 'VITAL', originalText: 'heart rate',
      originalCode: null, codeSystem: null, source: 'CLINICIAN_OBSERVED', presence: 'PRESENT',
      unknownReason: null, effectiveFrom: null, effectiveTo: null,
      measuredAt: '2026-01-02T09:00:00.000Z', value: '72', unit: 'bpm', clinicalAuthor: null,
    });
  });

  it('persists vitals with null encounterId for walk-in rows and opens encounter/start/complete', async () => {
    useRoleMock.mockReturnValue('clinician');
    mockRoutes({
      worklist: () => Promise.resolve([worklistItem({ appointmentId: null, intakeReason: 'walk', patientId: 'pw' })]),
    });
    wrap(<ClinicVisitPage />);
    await loadFacility('W1', 'pw');
    fireEvent.click(screen.getByRole('button', { name: 'Patient pw' }));
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '98' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-01-02T09:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals' }));
    await screen.findByText(/Vitals recorded\./);
    const walkVital = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/chart/records/entries');
    expect(walkVital?.[0].body?.encounterId).toBeNull();

    mockRoutes({
      worklist: () => Promise.resolve([worklistItem()]),
      post: () => Promise.resolve(appointmentView(4).appointment),
    });
    await loadFacility('MAIN', 'patient-1');
    await selectRow();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByText('Appointment updated.');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Complete' }).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await screen.findByText('Appointment updated.');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Open encounter' }).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open encounter' }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/patients/patient-1/chart'));
  });

  it('validates no-show and reschedule safely and handles OUTSIDE_AVAILABILITY', async () => {
    useRoleMock.mockReturnValue('reception');
    mockRoutes({ post: () => Promise.resolve(appointmentView(4).appointment) });
    wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();

    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    expect(await screen.findByText('A reason is required.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Missed visit' } });
    fireEvent.click(screen.getByRole('button', { name: 'No-show' }));
    await screen.findByText('Appointment updated.');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reschedule' }).disabled).toBe(false),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(await screen.findByText('This field is required.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: 'not-a-date' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(await screen.findByText('Enter a valid date and time.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T10:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'x'.repeat(201) } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(await screen.findByText('Reason must be 200 characters or fewer.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    await screen.findByText('Appointment updated.');
    const rescheduleCall = sendMock.mock.calls.find((c) => c[0].url.endsWith('/reschedule'));
    expect(rescheduleCall?.[0].body?.overrideReason).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reschedule' }).disabled).toBe(false),
    );

    mockRoutes({
      post: () => Promise.reject(transportFailure('invalid', 'corr-out', 'OUTSIDE_AVAILABILITY')),
    });
    fireEvent.change(screen.getByLabelText('New start time'), { target: { value: '2026-01-02T12:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    expect(
      await screen.findByText('Slot is outside availability; enter an override reason.'),
    ).toBeTruthy();
  });
});

describe('ClinicVisitPage WEB-09 conflicts, copy, and leave guard', () => {
  it('preserves draft on 409 conflict and supports Compare, Reload, and Copy branches', async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    mockRoutes({ post: () => Promise.reject(transportFailure('conflict', 'corr-c')) });
    wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-keep' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const errBox = await screen.findByTestId('clinic-command-error');
    expect(screen.getByLabelText<HTMLInputElement>('Assign to').value).toBe('nurse-keep');

    fireEvent.click(within(errBox).getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('clinic-compare-panel').textContent).toContain('nurse-keep');
    fireEvent.click(screen.getByRole('button', { name: 'Close comparison' }));
    expect(screen.queryByTestId('clinic-compare-panel')).toBeNull();

    fireEvent.click(within(errBox).getByRole('button', { name: 'Copy my changes' }));
    expect(await screen.findByText('Draft copied to clipboard.')).toBeTruthy();

    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    fireEvent.click(within(errBox).getByRole('button', { name: 'Copy my changes' }));
    expect(await screen.findByText('Select and copy your saved draft below.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Copy your draft text below').value).toContain('nurse-keep');

    setClipboard(undefined);
    fireEvent.click(within(errBox).getByRole('button', { name: 'Copy my changes' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Copy your draft text below').value).toContain('nurse-keep');

    mockRoutes({ appointment: () => Promise.reject(new Error('reload boom')) });
    fireEvent.click(within(errBox).getByRole('button', { name: 'Reload' }));
    await screen.findByTestId('clinic-appointment-error');
    expect(screen.getByLabelText<HTMLInputElement>('Assign to').value).toBe('nurse-keep');
  });

  it('activates beforeunload only while unsaved edits exist and clears after submit', async () => {
    mockRoutes({ post: () => Promise.resolve(worklistItem({ assigneeSubject: 'nurse-1', version: 2 })) });
    wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await screen.findByText('Worklist item assigned.');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Assign' }).disabled).toBe(false),
    );
    // The guard is removed in a passive effect, which can run after the new text is in the DOM.
    await waitFor(() => {
      const saved = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(saved);
      expect(saved.defaultPrevented).toBe(false);
    });
  });

  it('prevents double submission while a mutation is in flight', async () => {
    let resolveAssign!: (value: unknown) => void;
    mockRoutes({ post: () => new Promise((resolve) => { resolveAssign = resolve; }) });
    const { container } = wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow();
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-1' } });
    const assignBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Assign' });
    fireEvent.click(assignBtn);
    expect(assignBtn.disabled).toBe(true);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-1' } });
    fireEvent.click(screen.getByLabelText('Medical record number (MRN)'));
    fireEvent.click(screen.getByLabelText('Date of birth (DOB)'));
    const verifyForm = screen.getByRole('button', { name: 'Verify' }).closest('form');
    if (verifyForm === null) { throw new Error('missing verify form'); }
    fireEvent.submit(verifyForm);
    expect(sendMock.mock.calls.filter((c) => c[0].method === 'POST')).toHaveLength(1);
    resolveAssign(worklistItem({ assigneeSubject: 'nurse-1', version: 2 }));
    await screen.findByText('Worklist item assigned.');
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
  });
});

describe('ClinicVisitPage concurrency, abort, and org-switch safety', () => {
  it('aborts superseded appointment loads and ignores stale resolve and reject', async () => {
    const signals: AbortSignal[] = [];
    let resolveFirst!: (value: unknown) => void;
    let rejectThird!: (reason: unknown) => void;
    let callNum = 0;
    mockRoutes({
      worklist: () => Promise.resolve([worklistItem({ id: 'wl-1', appointmentId: 'apt-1' }), worklistItem({ id: 'wl-2', appointmentId: 'apt-2', patientId: 'patient-2' })]),
      appointment: (descriptor) => {
        callNum += 1;
        if (callNum === 1) {
          return new Promise((resolve) => { resolveFirst = resolve; });
        }
        if (callNum === 3) {
          return new Promise((_resolve, reject) => { rejectThird = reject; });
        }
        const id = descriptor.url.endsWith('apt-2') ? 'apt-2' : 'apt-1';
        return Promise.resolve(appointmentView(7, id));
      },
    });
    const origSend = sendMock.getMockImplementation();
    sendMock.mockImplementation((descriptor, options) => {
      if (descriptor.url.includes('/api/v1/appointments/') && options?.signal !== undefined) {
        signals.push(options.signal);
      }
      return origSend === undefined ? Promise.resolve({}) : origSend(descriptor, options);
    });

    wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-2' }));
    expect(signals[0]?.aborted).toBe(true);
    await act(async () => {
      resolveFirst(appointmentView(1, 'apt-1'));
      await Promise.resolve();
    });
    expect(screen.queryByTestId('clinic-appointment-error')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-2' }));
    await act(async () => {
      rejectThird(new Error('late stale reject'));
      await Promise.resolve();
    });
    expect(screen.queryByTestId('clinic-appointment-error')).toBeNull();
  });

  it('skips mutation when server returns mismatched appointment id and swallows check-in reload error', async () => {
    mockRoutes({
      appointment: () => Promise.resolve(appointmentView(3, 'apt-other')),
    });
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(sendMock.mock.calls.some((c) => c[0].url.includes('/appointments/apt-1'))).toBe(true));
    expect(sendMock.mock.calls.some((c) => c[0].url.includes('/check-in'))).toBe(false);
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(false),
    );

    let gets = 0;
    mockRoutes({
      appointment: () => {
        gets += 1;
        return gets === 1 ? Promise.resolve(appointmentView(3, 'apt-1')) : Promise.reject(new Error('refresh failed'));
      },
      post: () => Promise.resolve(worklistItem({ version: 2 })),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');
  });

  it('clears state and drafts on organization switch and skips appointment reload on walk-in conflict', async () => {
    const view = wrap(<ClinicVisitPage />, 'en', 'org-1');
    await loadFacility();
    await selectRow();
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-org1' } });
    view.rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-2' }}>
            <ClinicVisitPage />
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Facility code').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Assign to').value).toBe('');
    expect(screen.getByTestId('clinic-selection').textContent).toBe('Select a worklist row to act on it.');
    expect(
      sendMock.mock.calls.some(
        (call) =>
          call[0].headers['X-Active-Organization'] === 'org-2' &&
          call[0].url.includes('facilityCode=MAIN'),
      ),
    ).toBe(false);

    mockRoutes({
      worklist: () => Promise.resolve([worklistItem({ appointmentId: null, intakeReason: 'walk', patientId: 'pw' })]),
      post: () => Promise.reject(transportFailure('conflict', 'corr-w')),
    });
    await loadFacility('W2', 'pw');
    fireEvent.click(screen.getByRole('button', { name: 'Patient pw' }));
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'nurse-w' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const errBox = await screen.findByTestId('clinic-command-error');
    const priorGets = sendMock.mock.calls.filter((c) => c[0].url.includes('/api/v1/appointments/')).length;
    fireEvent.click(within(errBox).getByRole('button', { name: 'Reload' }));
    await waitFor(() =>
      expect(sendMock.mock.calls.filter((c) => c[0].url.includes('/api/v1/clinic/worklist')).length).toBeGreaterThan(1),
    );
    expect(sendMock.mock.calls.filter((c) => c[0].url.includes('/api/v1/appointments/')).length).toBe(priorGets);
  });

  it('normalizes non-TransportError failures and unmounts cleanly during pending load', async () => {
    mockRoutes({ appointment: () => Promise.reject(new Error('network boom')) });
    const first = wrap(<ClinicVisitPage />);
    await loadFacility();
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    await screen.findByTestId('clinic-appointment-error');
    first.unmount();

    let resolvePending!: (value: unknown) => void;
    mockRoutes({ appointment: () => new Promise((resolve) => { resolvePending = resolve; }) });
    const second = wrap(<ClinicVisitPage />);
    await loadFacility('MAIN3');
    fireEvent.click(screen.getByRole('button', { name: 'Patient apt-1' }));
    second.unmount();
    resolvePending(appointmentView(2));
  });
});

describe('ClinicVisitPage review fix regressions', () => {
  it('reloads a C4 booked appointment after 412 so retry sends the fresh If-Match version', async () => {
    let version = 5;
    mockRoutes({
      appointment: () => Promise.resolve(appointmentView(version, 'apt-c4')),
      post: (descriptor) => {
        if (descriptor.url.includes('/apt-c4/check-in') && descriptor.headers['If-Match'] === '5') {
          version = 6;
          return Promise.reject(transportFailure('conflict', 'corr-c4-stale'));
        }
        return Promise.resolve(worklistItem({ appointmentId: 'apt-c4', version: 2 }));
      },
    });
    wrap(<ClinicVisitPage />);
    fireEvent.change(screen.getByLabelText('Appointment ID'), { target: { value: 'apt-c4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    const errBox = await screen.findByTestId('clinic-command-error');
    fireEvent.click(within(errBox).getByRole('button', { name: 'Reload' }));
    await waitFor(() =>
      expect(
        sendMock.mock.calls.filter(
          (call) => call[0].method === 'GET' && call[0].url.includes('/appointments/apt-c4'),
        ).length,
      ).toBeGreaterThanOrEqual(2),
    );
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await screen.findByText('Patient checked in.');
    const checkIns = sendMock.mock.calls.filter((call) => call[0].url.includes('/apt-c4/check-in'));
    expect(checkIns.map((call) => call[0].headers['If-Match'])).toEqual(['5', '6']);
  });

  it('disables Check in when switching from a scheduled row to a walk-in row', async () => {
    mockRoutes({
      worklist: () =>
        Promise.resolve([
          worklistItem({ id: 'wl-1', appointmentId: 'apt-1', patientId: 'patient-1' }),
          worklistItem({ id: 'wl-2', appointmentId: null, intakeReason: 'walk', patientId: 'patient-2', startsAt: null }),
        ]),
    });
    wrap(<ClinicVisitPage />);
    await loadFacility();
    await selectRow('Patient apt-1');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Patient patient-2' }));
    expect(screen.getByTestId('clinic-selection').textContent).toContain('patient-2');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check in' }).disabled).toBe(true);
  });
});
