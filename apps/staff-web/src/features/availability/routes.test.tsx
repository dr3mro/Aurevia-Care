import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type * as TransportModule from '../../api/transport';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { must } from '../../../tests/must';
import { routes } from './routes';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

describe('scheduling admin routes', () => {
  it('exposes the admin scheduling route and lazy-loads the page', async () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/admin/scheduling');

    const Component = must(routes[0]).component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: '00000000-0000-0000-0000-0000000000a1' }}>
            <Suspense fallback={<div>loading-route</div>}>
              <Component />
            </Suspense>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Scheduling administration', level: 1 })).toBeTruthy();
  });
});
