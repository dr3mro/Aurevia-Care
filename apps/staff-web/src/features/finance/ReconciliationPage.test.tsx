import { defined } from '../../components/invariant';
import { Suspense } from 'react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { alphaOrganizationId, betaOrganizationId, syntheticReconciliation } from './fixtures';
import { financeText } from './messages';
import { formatMoney } from './money';
import { ReconciliationPage } from './ReconciliationPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function element(ui: ReactElement, organizationId = alphaOrganizationId, locale: Locale = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={['/finance/reconciliation']} initialPath="/finance/reconciliation">
            <Suspense fallback={<div>loading chunk</div>}>{ui}</Suspense>
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function wrap(ui: ReactElement = <ReconciliationPage />, organizationId?: string, locale?: Locale) {
  return render(element(ui, organizationId, locale));
}

function descriptorAt(call: number): RequestDescriptor {
  return defined(sendMock.mock.calls[call], 'expected value')[0];
}

function failure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = 'corr-1') {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('ReconciliationPage states', () => {
  it('shows loading then renders the finance-only daily totals', async () => {
    let resolve!: (value: ReturnType<typeof syntheticReconciliation>) => void;
    sendMock.mockReturnValueOnce(new Promise<ReturnType<typeof syntheticReconciliation>>((done) => { resolve = done; }));

    wrap();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

    resolve(syntheticReconciliation());
    const table = await screen.findByRole('table', { name: financeText('en', 'dailyReconciliation') });
    expect(within(table).getByText('USD')).toBeTruthy();
    expect(within(table).getByText(formatMoney(5000, 'USD', 'en'))).toBeTruthy();
    expect(within(table).getByText(formatMoney(1200, 'USD', 'en'))).toBeTruthy();
    expect(within(table).getByText('3')).toBeTruthy();
    // Finance-only: no clinical narrative fields.
    expect(within(table).queryByText(/diagnosis|clinical|note/i)).toBeNull();
    expect(descriptorAt(0).url).toBe('/api/v1/finance/reconciliation');
  });

  it('shows the empty state for an empty report', async () => {
    sendMock.mockResolvedValueOnce({ days: [] });
    wrap();
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it.each(['server', 'timeout', 'offline', 'invalid', 'rate-limited'] as const)(
    'shows the error state with a correlation id for %s',
    async (kind) => {
      sendMock.mockRejectedValueOnce(failure(kind, `corr-${kind}`));
      wrap();
      expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
      expect(screen.getByText(`corr-${kind}`)).toBeTruthy();
    },
  );

  it('shows the forbidden and session-expired states from the transport kind', async () => {
    sendMock.mockRejectedValueOnce(failure('forbidden'));
    const view = wrap();
    expect(await screen.findByText(stateViewText('en', 'forbidden'))).toBeTruthy();
    view.unmount();

    sendMock.mockRejectedValueOnce(failure('session-expired'));
    wrap();
    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
  });

  it('shows the conflict state when the reconciliation read is stale', async () => {
    sendMock.mockRejectedValueOnce(failure('conflict', 'corr-conflict-recon'));

    wrap();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
  });

  it('clears previous rows when the active organization changes', async () => {
    sendMock.mockResolvedValue(syntheticReconciliation());
    const view = wrap();
    expect(await screen.findByRole('table', { name: financeText('en', 'dailyReconciliation') })).toBeTruthy();

    view.rerender(element(<ReconciliationPage />, betaOrganizationId));

    expect(screen.queryByRole('table', { name: financeText('en', 'dailyReconciliation') })).toBeNull();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
    expect(descriptorAt(1).headers['X-Active-Organization']).toBe(betaOrganizationId);
  });

  it('renders Arabic right-to-left without losing the table', async () => {
    sendMock.mockResolvedValueOnce(syntheticReconciliation());
    wrap(<ReconciliationPage />, alphaOrganizationId, 'ar');
    expect(await screen.findByRole('table', { name: financeText('ar', 'dailyReconciliation') })).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
  });
});
