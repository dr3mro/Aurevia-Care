import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { routes } from './routes';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

describe('radreport routes', () => {
  it('registers the report route and lazy-loads page', async () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/radiology/reports/:orderId');

    // report 404, revisions 404-not-used, open [], overdue [] -> publish state
    sendMock.mockRejectedValueOnce(new TransportError('not-found', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce([]);
    const Page = routes[0]?.component;
    if (!Page) {
      throw new Error('missing route');
    }
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-1' }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/radiology/reports/ord-1">
              <Suspense fallback={<div>loading</div>}>
                <Page />
              </Suspense>
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Imaging report')).toBeTruthy();
  });
});
