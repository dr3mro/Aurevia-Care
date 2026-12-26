import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { E2E_ROLE_GLOBAL } from '../../app/useRole';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { alphaOrganizationId, syntheticPatientViewNoDuplicates } from './fixtures';
import type { PatientViewResponse } from './domain';
import { PatientOverviewPage } from './PatientOverviewPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const overviewPatterns = ['/patients/:id'];

function element(
  ui: ReactElement,
  organizationId: string,
  locale: Locale = 'en',
  routing: { withRouter?: boolean; path?: string } = {},
) {
  const { withRouter = true, path = '/patients/patient-a1' } = routing;
  const routed = withRouter ? (
    <RouterProvider patterns={overviewPatterns} initialPath={path}>
      {ui}
    </RouterProvider>
  ) : (
    ui
  );
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{routed}</ActiveOrganizationProvider>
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

beforeEach(() => {
  sendMock.mockReset();
  // Only a clinician sees the chart link that this file checks.
  vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PatientOverviewPage edge cases', () => {
  it('shows very long and Arabic text in every rendered field', async () => {
    // dob is formatted by formatDob() and version is numeric, so those two fields
    // are asserted as their real rendered values; all other rendered text fields
    // carry long mixed English/Arabic content.
    const longMixed =
      'سجل-مريض-طويل-جداً-'.repeat(8) + ' Very-Long-Patient-Record-Value-'.repeat(8);
    const longId = `patient-${longMixed}-id`;
    const longMrn = `MRN-${longMixed}`;
    const longIssuer = `SYN-${longMixed}`;
    const longLanguage = `ar-${longMixed}`;
    const longDuplicateName = `مرشح-مكرر-${longMixed}`;
    const longDuplicateMrn = `DUP-${longMixed}`;
    const view = {
      patient: {
        ...syntheticPatientViewNoDuplicates.patient,
        id: longId,
        version: 123456789,
        mrn: longMrn,
        mrnIssuer: longIssuer,
        displayName: longMixed,
        language: longLanguage,
      },
      duplicates: [
        {
          ...syntheticPatientViewNoDuplicates.patient,
          id: `dup-${longMixed}`,
          displayName: longDuplicateName,
          mrn: longDuplicateMrn,
        },
      ],
    } satisfies PatientViewResponse;
    sendMock.mockResolvedValueOnce(view);
    wrap(<PatientOverviewPage />);

    expect(await screen.findByText(longMixed)).toBeTruthy();
    expect(screen.getAllByText(longId).length).toBeGreaterThan(0);
    expect(screen.getByText(longMrn)).toBeTruthy();
    expect(screen.getByText(longIssuer)).toBeTruthy();
    expect(screen.getByText(longLanguage)).toBeTruthy();
    expect(screen.getByText('123456789')).toBeTruthy();
    expect(screen.getByText('May 12, 1990')).toBeTruthy();
    expect(screen.getByText(longDuplicateName)).toBeTruthy();
    expect(screen.getByText(longDuplicateMrn)).toBeTruthy();

    const page = screen.getByRole('region', { name: 'Patient overview' });
    expect(page.getAttribute('data-breakpoint')).toBeTruthy();
    expect(page.className).toContain('page');
  });

  it('renders the overview under right-to-left layout', async () => {
    sendMock.mockResolvedValueOnce(syntheticPatientViewNoDuplicates);
    wrap(<PatientOverviewPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('heading', { name: 'نظرة عامة على المريض' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'فتح الملف الطبي' })).toBeTruthy();
  });

  it('ignores a response that resolves after the page unmounts', async () => {
    const pending = deferred<PatientViewResponse>();
    sendMock.mockReturnValueOnce(pending.promise);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const view = wrap(<PatientOverviewPage />);
      expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
      expect(sendMock).toHaveBeenCalledTimes(1);
      view.unmount();
      expect(view.container.innerHTML).toBe('');

      await act(async () => {
        pending.resolve(syntheticPatientViewNoDuplicates);
        await Promise.resolve();
        await Promise.resolve();
      });

      // React 18 removed the unmounted-setState warning, so a console-only assertion
      // cannot prove "no setState". This guards the observable regression: the request
      // was in flight, unmount happened, the aborted resolve path completed without an
      // act/unmounted warning, exception, or DOM mutation. useApi.ts prevents the actual
      // late setState by checking controller.signal.aborted before setState.
      expect(view.container.innerHTML).toBe('');
      expect(sendMock).toHaveBeenCalledTimes(1);
      const calls = consoleError.mock.calls
        .map((args) => args.map(String).join(' '))
        .filter((message) => /not wrapped in act|unmounted|state update/i.test(message));
      expect(calls).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('shows session-expired words for 401', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));
    wrap(<PatientOverviewPage />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'sessionExpired'));
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'sessionExpired') })).toBeTruthy();
  });

  it('shows forbidden words for 403', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));
    wrap(<PatientOverviewPage />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'forbidden'));
    expect(screen.getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'forbidden') })).toBeTruthy();
  });

  it('shows conflict words for 409', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('conflict'));
    wrap(<PatientOverviewPage />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'conflict'));
    expect(screen.getByText(stateViewText('en', 'conflictDetail'))).toBeTruthy();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'conflict') })).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'compare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'reload') })).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') })).toBeTruthy();
  });

  it('shows error words for 500 server response', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('server'));
    wrap(<PatientOverviewPage />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'error'));
    expect(screen.getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'error') })).toBeTruthy();
    expect(screen.getByText('corr-server')).toBeTruthy();
  });
});
