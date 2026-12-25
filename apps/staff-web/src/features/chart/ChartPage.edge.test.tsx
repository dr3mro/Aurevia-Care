import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ChartPage } from './ChartPage';
import type { ChartEntryResponse, ChartViewResponse, PatientViewResponse } from './api';
import { chartText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

const LONG_ARABIC_NAME = 'مريض-اختبار-طويل-جدا-مع-اسم-إضافي-لتجاوز-العرض-والتأكد-من-الالتفاف';
const LONG_MIXED_ENTRY =
  'ضغط-دم-مرتفع very-long-hypertension-note-with-mixed-script-0123456789-and-more-text-to-force-wrapping';

function entry(overrides: Partial<ChartEntryResponse> = {}): ChartEntryResponse {
  return {
    id: 'entry-1',
    patientId: 'patient-1',
    encounterId: null,
    type: 'PROBLEM',
    originalText: 'Hypertension',
    originalCode: 'HTN',
    codeSystem: 'local',
    mappedCode: null,
    mappedText: null,
    catalogVersion: null,
    source: 'CLINICIAN_OBSERVED',
    presence: 'PRESENT',
    unknownReason: null,
    verification: 'VERIFIED',
    verifiedBy: 'dr-1',
    verifiedAt: null,
    effectiveFrom: '2026-03-09',
    effectiveTo: null,
    measuredAt: null,
    value: null,
    unit: null,
    clinicalAuthor: 'dr-1',
    dataEntryActor: 'reception-1',
    version: 1,
    recordedAt: '2026-03-09T09:00:00Z',
    ...overrides,
  };
}

function chartView(overrides: Partial<ChartViewResponse> = {}): ChartViewResponse {
  return { entries: [entry()], ...overrides };
}

function patientView(displayName = 'Layla Haddad'): PatientViewResponse {
  return { patient: { id: 'patient-1', displayName, mrn: 'MRN-1', mrnIssuer: 'ISSUER', dob: null, dobUnknownReason: null, language: 'en' }, duplicates: [] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  correlationId = 'corr-1',
) {
  return new TransportError(kind, {
    correlationId,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

const chartPatterns = ['/patients/:id/chart'];

function element(
  ui: ReactElement,
  organizationId: string,
  locale: 'en' | 'ar' = 'en',
  path = '/patients/patient-1/chart',
) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={chartPatterns} initialPath={path}>
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  sendMock.mockReset();
  document.documentElement.dir = 'ltr';
  document.documentElement.lang = 'en';
});

function resolveByUrl(chart: ChartViewResponse = chartView(), displayName = 'Layla Haddad'): void {
  sendMock.mockImplementation((request) => {
    const url = (request as { url: string }).url;
    return Promise.resolve(url.startsWith('/api/v1/patients/') ? patientView(displayName) : chart);
  });
}

describe('ChartPage edge cases (WEB-09 / UX-01)', () => {
  it('renders long Arabic and mixed-script patient name and chart entry text', async () => {
    resolveByUrl(
      chartView({
        entries: [
          entry({
            originalText: LONG_MIXED_ENTRY,
            originalCode: 'كود-طويل-123',
          }),
        ],
      }),
      LONG_ARABIC_NAME,
    );

    render(element(<ChartPage />, 'org-a'));

    expect((await screen.findAllByText(LONG_ARABIC_NAME)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(LONG_MIXED_ENTRY)).length).toBeGreaterThan(0);
    expect(screen.getByText('patient-1')).toBeTruthy();
  });

  it('renders Arabic locale with right-to-left document direction and chart labels', async () => {
    resolveByUrl();

    render(element(<ChartPage />, 'org-a', 'ar'));

    expect(await screen.findByRole('table', { name: chartText('ar', 'problems') })).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: chartText('ar', 'chart') }),
    ).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
  });

  it('double-clicking Load more while loading issues only one next-page request', async () => {
    sendMock.mockReset();
    let chartCall = 0;
    const secondPage = deferred<ChartViewResponse>();
    sendMock.mockImplementation((request) => {
      const url = (request as { url: string }).url;
      if (url.startsWith('/api/v1/patients/')) {
        return Promise.resolve(patientView());
      }
      chartCall += 1;
      if (chartCall === 1) {
        return Promise.resolve(chartView({ nextCursor: 'cursor-2' }));
      }
      return secondPage.promise;
    });

    render(element(<ChartPage />, 'org-a'));

    const more = await screen.findByRole('button', { name: chartText('en', 'loadMore') });
    fireEvent.click(more);

    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: chartText('en', 'loadMore') })
          .disabled,
      ).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'loadMore') }));

    const cursorCalls = sendMock.mock.calls.filter(([request]) =>
      (request as { url: string }).url.includes('cursor=cursor-2'),
    );
    expect(cursorCalls).toHaveLength(1);

    secondPage.resolve(
      chartView({
        entries: [entry({ id: 'entry-2', originalText: 'Asthma' })],
        nextCursor: null,
      }),
    );

    expect((await screen.findAllByText('Asthma')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: chartText('en', 'loadMore') })).toBeNull();
    expect(
      sendMock.mock.calls.filter(([request]) =>
        (request as { url: string }).url.includes('cursor=cursor-2'),
      ),
    ).toHaveLength(1);
  });

  it('ignores a chart response that resolves after unmount without state-update warnings', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pendingChart = deferred<ChartViewResponse>();
    const pendingPatient = deferred<PatientViewResponse>();
    sendMock.mockImplementation((request) => {
      const url = (request as { url: string }).url;
      if (url.startsWith('/api/v1/patients/')) {
        return pendingPatient.promise;
      }
      return pendingChart.promise;
    });

    const view = render(element(<ChartPage />, 'org-a'));
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

    view.unmount();

    pendingPatient.resolve(patientView());
    pendingChart.resolve(chartView());

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const messages = [...consoleError.mock.calls, ...consoleWarn.mock.calls]
      .flat()
      .map((value) => String(value))
      .join('\n');
    expect(messages).not.toMatch(/unmounted|not wrapped in act|state update/i);

    consoleError.mockRestore();
    consoleWarn.mockRestore();
  });

  it('shows the session-expired state with words for a 401-kind response', async () => {
    sendMock.mockRejectedValue(transportFailure('session-expired', 'corr-401'));

    render(element(<ChartPage />, 'org-a'));

    expect(
      await screen.findByRole('heading', { name: stateViewText('en', 'sessionExpired') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'signIn') })).toBeTruthy();
  });

  it('shows the forbidden state with words for a 403 response', async () => {
    sendMock.mockRejectedValue(transportFailure('forbidden', 'corr-403'));

    render(element(<ChartPage />, 'org-a'));

    expect(
      await screen.findByRole('heading', { name: stateViewText('en', 'forbidden') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
  });

  it('shows the conflict state with words for a 409 response', async () => {
    sendMock.mockRejectedValue(transportFailure('conflict', 'corr-409'));

    render(element(<ChartPage />, 'org-a'));

    expect(
      await screen.findByRole('heading', { name: stateViewText('en', 'conflict') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'conflictDetail'))).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'compare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'reload') })).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') })).toBeTruthy();
  });

  it('shows the server error state with words and correlation id for a 500-kind response', async () => {
    sendMock.mockRejectedValue(transportFailure('server', 'corr-500'));

    render(element(<ChartPage />, 'org-a'));

    expect(
      await screen.findByRole('heading', { name: stateViewText('en', 'error') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
    expect(screen.getByText('corr-500')).toBeTruthy();
  });
});
