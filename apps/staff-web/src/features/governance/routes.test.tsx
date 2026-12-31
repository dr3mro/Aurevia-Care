import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { routes } from './routes';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

describe('governance routes', () => {
  it('registers admin governance route and loads page', async () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/admin/governance');
    sendMock.mockRejectedValue(
      new TransportError('server', { correlationId: 'c', code: undefined, retryAfterSeconds: undefined }),
    );
    const route = routes[0];
    if (!route) {
      throw new Error('missing route');
    }
    const Page = route.component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-1' }}>
            <Suspense fallback={<div>loading</div>}>
              <Page />
            </Suspense>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Governance and emergency access' })).toBeTruthy();
  });
});
