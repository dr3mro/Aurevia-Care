import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { FacilityPageResponse } from './api';
import { alphaOrganizationId } from './fixtures';
import { FacilitiesPage } from './FacilitiesPage';
import { must } from '../../../tests/must';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function facilityPage(
  items: FacilityPageResponse['items'] = [],
  nextCursor: string | null = null,
): FacilityPageResponse {
  return { items, nextCursor };
}

function facility(overrides: Partial<FacilityPageResponse['items'][number]> = {}) {
  return {
    organizationId: alphaOrganizationId,
    code: 'MAIN',
    name: 'Synthetic Main Facility',
    timeZone: 'UTC',
    ...overrides,
  };
}

function descriptorAt(call: number): RequestDescriptor {
  return must(sendMock.mock.calls[call])[0];
}

function element(ui: ReactElement, organizationId: string, locale: Locale = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function wrap(ui: ReactElement, organizationId = alphaOrganizationId, locale: Locale = 'en') {
  return render(element(ui, organizationId, locale));
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], code?: string) {
  return new TransportError(kind, {
    correlationId: `corr-${kind}`,
    code,
    retryAfterSeconds: undefined,
  });
}

function fillCreateForm(code: string, name: string) {
  fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: code } });
  fireEvent.change(screen.getByLabelText('Facility name'), { target: { value: name } });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('FacilitiesPage edge cases', () => {
  it('renders long Arabic and Latin values in every field and keeps them visible', async () => {
    const longArabicLatinName =
      'مرفق الرعاية الصحية التجريبي الطويل جدا North-South Clinical Services 1234567890';
    const longArabicLatinCode = 'MAIN-LONG-CODE-1234567890-ABCD';
    const longTimeZone = 'America/Argentina/ComodRivadavia_Extra_Long_Label';
    sendMock.mockResolvedValue(
      facilityPage([
        facility({
          code: longArabicLatinCode,
          name: longArabicLatinName,
          timeZone: longTimeZone,
        }),
      ]),
    );

    wrap(<FacilitiesPage />);
    expect(await screen.findByText(longArabicLatinName)).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: longArabicLatinCode })).toBeTruthy();
    expect(screen.getByText(longTimeZone)).toBeTruthy();

    const longArabicInputName = 'مرفق الاختبار الطويل جدا مع نص Latin مختلط 0123456789';
    fillCreateForm('LAB-LONG-ARABIC-000000000001', longArabicInputName);
    sendMock.mockResolvedValueOnce(
      facility({ code: 'LAB-LONG-ARABIC-000000000001', name: longArabicInputName, timeZone: 'UTC' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create facility' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(3));
    const command = descriptorAt(1);
    expect(command.method).toBe('POST');
    expect(command.body).toEqual({
      code: 'LAB-LONG-ARABIC-000000000001',
      name: longArabicInputName,
    });
    expect(await screen.findByText(`Created facility ${longArabicInputName}`)).toBeTruthy();
  });

  it('renders the page in RTL with Arabic labels and a breakpoint marker', async () => {
    sendMock.mockResolvedValue(
      facilityPage([facility({ code: 'MAIN', name: 'مرفق رئيسي تجريبي', timeZone: 'UTC' })]),
    );

    wrap(<FacilitiesPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('heading', { name: 'المرافق' })).toBeTruthy();
    expect(screen.getByRole('form', { name: 'إنشاء مرفق' })).toBeTruthy();
    expect(screen.getByLabelText('رمز المرفق')).toBeTruthy();
    expect(screen.getByLabelText('اسم المرفق')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'المرافق' });
    expect(table.getAttribute('data-breakpoint')).toBeTruthy();
    expect(await screen.findByText('مرفق رئيسي تجريبي')).toBeTruthy();
  });

  it('shows the session-expired worded state for a 401 command response and keeps form values', async () => {
    sendMock.mockResolvedValue(facilityPage([facility()]));
    wrap(<FacilitiesPage />);
    await screen.findByText('Synthetic Main Facility');

    fillCreateForm('LAB', 'Synthetic Lab');
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));

    fireEvent.click(screen.getByRole('button', { name: 'Create facility' }));

    const commandError = await screen.findByTestId('facilities-command-error');
    expect(commandError).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: stateViewText('en', 'sessionExpired') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.queryByText('corr-session-expired')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Facility code').value).toBe('LAB');
    expect(screen.getByLabelText<HTMLInputElement>('Facility name').value).toBe('Synthetic Lab');
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('shows the forbidden worded state for a 403 command response and keeps form values', async () => {
    sendMock.mockResolvedValue(facilityPage([facility()]));
    wrap(<FacilitiesPage />);
    await screen.findByText('Synthetic Main Facility');

    fillCreateForm('LAB', 'Synthetic Lab');
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));

    fireEvent.click(screen.getByRole('button', { name: 'Create facility' }));

    await screen.findByTestId('facilities-command-error');
    expect(screen.getByRole('heading', { name: stateViewText('en', 'forbidden') })).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
    expect(screen.queryByText('corr-forbidden')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Facility code').value).toBe('LAB');
    expect(screen.getByLabelText<HTMLInputElement>('Facility name').value).toBe('Synthetic Lab');
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('shows the server error worded state for a 500 command response and keeps form values', async () => {
    sendMock.mockResolvedValue(facilityPage([facility()]));
    wrap(<FacilitiesPage />);
    await screen.findByText('Synthetic Main Facility');

    fillCreateForm('LAB', 'Synthetic Lab');
    sendMock.mockRejectedValueOnce(transportFailure('server'));

    fireEvent.click(screen.getByRole('button', { name: 'Create facility' }));

    await screen.findByTestId('facilities-command-error');
    expect(screen.getByRole('heading', { name: stateViewText('en', 'error') })).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
    expect(screen.getByText('corr-server')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Facility code').value).toBe('LAB');
    expect(screen.getByLabelText<HTMLInputElement>('Facility name').value).toBe('Synthetic Lab');
    expect(screen.getByRole('table')).toBeTruthy();
  });
});
