import { Suspense } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { routes } from './routes';

describe('availability routes', () => {
  it('exports the /admin/scheduling route', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/admin/scheduling');
    expect(typeof routes[0]?.component).toBe('object');
  });

  it('lazy loads the availability admin page', async () => {
    const Page = routes[0]?.component;
    if (Page === undefined) {
      throw new Error('Expected route component');
    }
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
    expect(await screen.findByTestId('availability-admin-page')).toBeTruthy();
  });
});
