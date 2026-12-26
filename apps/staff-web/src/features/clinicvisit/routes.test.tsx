import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

import type * as RouterModuleType from '../../app/router';
import type * as RoleModuleType from '../../app/useRole';
type RouterModule = typeof RouterModuleType;
type RoleModule = typeof RoleModuleType;

vi.mock('../../app/router', async (importOriginal) => {
  const actual = await importOriginal<RouterModule>();
  return { ...actual, navigate: vi.fn() };
});

vi.mock('../../app/useRole', async (importOriginal) => {
  const actual = await importOriginal<RoleModule>();
  return { ...actual, useRole: vi.fn(() => 'reception') };
});

import { routes } from './routes';

const sendMock = vi.mocked(send);

describe('clinicvisit routes', () => {
  it('exports /checkin route and lazy loads page', async () => {
    sendMock.mockResolvedValue([]);
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/checkin');
    const route = routes[0];
    if (route === undefined) {
      throw new Error('expected clinic visit route');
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
    expect(await screen.findByRole('heading', { name: 'Clinic visit worklist' })).toBeTruthy();
  });
});
