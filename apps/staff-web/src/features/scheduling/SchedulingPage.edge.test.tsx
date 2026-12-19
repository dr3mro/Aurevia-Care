import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SchedulingPage } from './SchedulingPage';
import { schedulingText } from './messages';
import type { AppointmentPageResponse, AppointmentViewResponse } from './api';
import { alphaOrganizationId } from './fixtures';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

/** Builds a synthetic appointment view with long/mixed-script defaults where useful. */
function apiView(
  overrides: Partial<AppointmentViewResponse['appointment']> = {},
): AppointmentViewResponse {
  return {
    appointment: {
      id: 'apt-edge-001',
      version: 3,
      patientId: 'patient-edge-001',
      facilityCode: 'MAIN',
      clinicianCode: 'clinician-7',
      roomCode: null,
      visitType: 'follow-up',
      startsAt: '2026-03-09T09:00:00Z',
      endsAt: '2026-03-09T09:30:00Z',
      state: 'booked',
      seriesId: null,
      expiresAt: null,
      overrideReason: null,
      ...overrides,
    },
    history: [],
  };
}

/** Renders the scheduling page pinned to a stable civil date. */
function page(overrides: Record<string, unknown> = {}): ReactElement {
  return <SchedulingPage anchorCivilDate="2026-03-09" {...overrides} />;
}

/** Mounts the page with the providers the real page expects. */
function element(ui: ReactElement, organizationId: string, initialLocale: Locale = 'en'): ReactElement {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={initialLocale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

/** Renders the page inside the active-organization and i18n providers. */
function wrap(ui: ReactElement, organizationId = alphaOrganizationId, initialLocale: Locale = 'en') {
  return render(element(ui, organizationId, initialLocale));
}

/** Fails fast when a required test value is missing. */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}

/** Creates a typed transport failure matching the real error states. */
function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  correlationId = 'corr-edge',
): TransportError {
  return new TransportError(kind, {
    correlationId,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

/** Creates a deferred promise so tests control resolution timing. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Reads an input value, failing fast when the label does not resolve to an input. */
function inputValue(label: string): string {
  const field = screen.getByLabelText(label);
  if (!(field instanceof HTMLInputElement)) {
    throw new Error(`Expected ${label} to resolve to an input`);
  }
  return field.value;
}

/** Fills the booking form with deterministic synthetic values. */
function fillBookingFields(values: {
  facilityCode: string;
  patientId: string;
  visitType: string;
  resourceId: string;
  start: string;
}) {
  fireEvent.change(screen.getByLabelText(schedulingText('en', 'facilityCode')), {
    target: { value: values.facilityCode },
  });
  fireEvent.change(screen.getByLabelText(schedulingText('en', 'patientId')), {
    target: { value: values.patientId },
  });
  fireEvent.change(screen.getByLabelText(schedulingText('en', 'visitType')), {
    target: { value: values.visitType },
  });
  fireEvent.change(screen.getByLabelText(schedulingText('en', 'resource')), {
    target: { value: values.resourceId },
  });
  fireEvent.change(screen.getByLabelText(schedulingText('en', 'start')), {
    target: { value: values.start },
  });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('SchedulingPage edge cases', () => {
  it('renders long Arabic/mixed-script appointment values and keeps long booking-form input', async () => {
    const longArabicMixed = 'مريض-تجريبي-طويل-جداً mixed synthetic '.repeat(4).trim();
    const longFacility = 'مرفق-رئيسي-MAIN-'.repeat(4) + '٠١';
    const longClinician = 'clinician-عيادة-'.repeat(4) + '٧';
    const longVisitType = 'زيارة متابعة follow-up '.repeat(4).trim();
    sendMock.mockResolvedValueOnce({
      items: [
        apiView({
          // facilityCode stays MAIN so the screen's default facility filter shows the row.
          patientId: longArabicMixed,
          facilityCode: 'MAIN',
          clinicianCode: longClinician,
          visitType: longVisitType,
        }),
      ],
      nextCursor: null,
    });

    wrap(page());

    await screen.findByRole('table');
    const rowHeader = required(
      screen.getAllByRole('rowheader').find((el) => el.textContent.includes('مريض-تجريبي-طويل-جداً mixed synthetic')),
    );
    const row = required(rowHeader.closest('tr'));
    expect(row.textContent).toContain(longArabicMixed);
    expect(row.textContent).toContain(longVisitType);
    expect(row.textContent).toContain(longClinician);

    // Booking form accepts and keeps long Arabic/mixed values in every field.
    fillBookingFields({
      facilityCode: longFacility,
      patientId: longArabicMixed,
      visitType: longVisitType,
      resourceId: longClinician,
      start: '2026-03-09T07:00:00Z',
    });

    expect(inputValue(schedulingText('en', 'facilityCode'))).toBe(longFacility);
    expect(inputValue(schedulingText('en', 'patientId'))).toBe(longArabicMixed);
    expect(inputValue(schedulingText('en', 'visitType'))).toBe(longVisitType);
    expect(inputValue(schedulingText('en', 'resource'))).toBe(longClinician);
    expect(inputValue(schedulingText('en', 'start'))).toBe('2026-03-09T07:00:00Z');
  });

  it('renders Arabic locale with RTL direction and Arabic labels', async () => {
    sendMock.mockResolvedValueOnce({ items: [], nextCursor: null });

    wrap(page(), alphaOrganizationId, 'ar');

    expect(await screen.findByText(stateViewText('ar', 'empty'))).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.querySelector('[data-layout="rtl"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: schedulingText('ar', 'book') })).toBeTruthy();
    expect(screen.getByRole('button', { name: schedulingText('ar', 'week') })).toBeTruthy();
    expect(screen.getByText(schedulingText('ar', 'scheduling'))).toBeTruthy();
  });

  it.each([
    ['session-expired', 'sessionExpired', 'corr-401', false],
    ['forbidden', 'forbidden', 'corr-403', false],
    ['conflict', 'conflict', 'corr-409', false],
    ['server', 'error', 'corr-500', true],
  ] as const)(
    'shows %s command failure with worded state (and correlation when surfaced) while keeping loaded rows',
    async (kind, messageKey, correlationId, showsCorrelation) => {
      sendMock.mockResolvedValue({ items: [apiView()], nextCursor: null });

      wrap(page());
      const row = required(
        (await screen.findByRole('rowheader', { name: 'patient-edge-001' })).closest('tr'),
      );
      sendMock.mockRejectedValueOnce(transportFailure(kind, correlationId));

      fireEvent.click(within(row).getByRole('button', { name: schedulingText('en', 'checkIn') }));

      const errorRegion = await screen.findByTestId('scheduling-command-error');
      expect(within(errorRegion).getByText(stateViewText('en', messageKey))).toBeTruthy();
      // Correlation is shown by the error state (server/500); session-expired/forbidden/conflict
      // views render worded states without a correlation field by current design.
      if (showsCorrelation) {
        expect(within(errorRegion).getByText(correlationId)).toBeTruthy();
      }
      // Loaded row remains visible (no data loss / no replacement by error-only view).
      expect(screen.getByRole('rowheader', { name: 'patient-edge-001' })).toBeTruthy();
      expect(screen.getByRole('table')).toBeTruthy();
    },
  );

  it('does not throw when a pending list request resolves after unmount', async () => {
    const pending = deferred<AppointmentPageResponse>();
    sendMock.mockReturnValueOnce(pending.promise);

    const { unmount } = wrap(page());
    unmount();

    await act(async () => {
      pending.resolve({ items: [apiView()], nextCursor: null });
      await Promise.resolve();
    });

    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('does not throw when a pending command resolves after unmount', async () => {
    const pendingCommand = deferred<AppointmentViewResponse>();
    sendMock.mockResolvedValueOnce({ items: [apiView()], nextCursor: null });
    sendMock.mockReturnValueOnce(pendingCommand.promise);

    const { unmount } = wrap(page());
    const row = required(
      (await screen.findByRole('rowheader', { name: 'patient-edge-001' })).closest('tr'),
    );

    fireEvent.click(within(row).getByRole('button', { name: schedulingText('en', 'checkIn') }));
    unmount();

    await act(async () => {
      pendingCommand.resolve({ appointment: apiView().appointment, history: [] });
      await Promise.resolve();
    });

    expect(sendMock).toHaveBeenCalledTimes(2);
  });
});
