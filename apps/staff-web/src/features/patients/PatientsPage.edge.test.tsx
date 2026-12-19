import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { alphaOrganizationId, syntheticAlphaPatients } from './fixtures';
import type { PatientResponse } from './domain';
import { PatientsPage } from './PatientsPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function fillRegistration() {
  fireEvent.change(screen.getByLabelText('Display name'), {
    target: { value: 'Synthetic New Patient' },
  });
  fireEvent.change(screen.getByLabelText('MRN'), { target: { value: 'MRN-2001' } });
  fireEvent.change(screen.getByLabelText('MRN issuer'), { target: { value: 'SYNTHETIC' } });
  fireEvent.change(screen.getByLabelText('Date of birth (YYYY-MM-DD)'), {
    target: { value: '1992-08-03' },
  });
  fireEvent.change(screen.getByLabelText('Language code'), { target: { value: 'en' } });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('PatientsPage edge cases', () => {
  it('keeps long mixed-script values in every registration field and the search field', () => {
    wrap(<PatientsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));

    const longArabic = 'ليلى حداد synthetic mixed-script value ';
    const values = {
      'Display name': `${longArabic.repeat(3)}Name`,
      MRN: `${longArabic.repeat(2)}MRN-2001`,
      'MRN issuer': `${longArabic.repeat(2)}SYNTHETIC`,
      'Date of birth (YYYY-MM-DD)': `${longArabic.repeat(2)}1992-08-03`,
      'Unknown-date reason (code)': `${longArabic.repeat(2)}not_known`,
      'Language code': `${longArabic.repeat(2)}ar`,
    } as const;

    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(value);
    }

    const searchValue = `${longArabic.repeat(4)}search`;
    fireEvent.change(screen.getByRole('textbox', { name: 'Search by name' }), {
      target: { value: searchValue },
    });
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Search by name' }).value).toBe(
      searchValue,
    );
  });

  it('renders under the RTL locale with Arabic labels', () => {
    wrap(<PatientsPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('heading', { name: 'المرضى' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'ابحث بالاسم' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تسجيل' })).toBeTruthy();
  });

  it('sends one registration request for two rapid Save clicks', async () => {
    const pending = deferred<PatientResponse>();
    sendMock.mockReturnValueOnce(pending.promise);
    wrap(<PatientsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    fillRegistration();
    const submit = screen.getByRole('button', { name: 'Save registration' });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(sendMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({
        ...required(syntheticAlphaPatients[0]),
        displayName: 'Synthetic New Patient',
      });
      await pending.promise;
    });
    expect(screen.getByText('Registered Synthetic New Patient')).toBeTruthy();
  });

  it('ignores a search response that resolves after the page unmounts', async () => {
    const pending = deferred<readonly PatientResponse[]>();
    sendMock.mockReturnValueOnce(pending.promise);
    const view = wrap(<PatientsPage />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search by name' }), {
      target: { value: 'Layla' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    view.unmount();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await act(async () => {
      pending.resolve([required(syntheticAlphaPatients[0])]);
      await pending.promise;
    });

    const mountedWarnings = errorSpy.mock.calls.filter((args) =>
      args.some(
        (value) =>
          typeof value === 'string' &&
          (value.includes('not mounted') || value.includes('unmounted component')),
      ),
    );
    errorSpy.mockRestore();

    expect(mountedWarnings).toHaveLength(0);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['session-expired', 'sessionExpired'],
    ['forbidden', 'forbidden'],
    ['conflict', 'conflict'],
    ['server', 'error'],
  ] as const)('shows the %s state with words for a search failure', async (kind, key) => {
    sendMock.mockRejectedValueOnce(transportFailure(kind));
    wrap(<PatientsPage />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search by name' }), {
      target: { value: 'Layla' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText(stateViewText('en', key))).toBeTruthy();
  });
});
