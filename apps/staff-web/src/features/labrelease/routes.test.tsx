import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { readRelease } from './api';
import { routes } from './routes';

vi.mock('./api', () => ({
  readRelease: vi.fn().mockResolvedValue({
    releaseId: 'rel-1',
    revisionId: 'rev-1',
    revisionVersion: 1,
    releaseState: 'AUTHORIZED',
    issuingOrganizationId: 'org-1',
    effectiveFrom: '2026-11-21T10:00:00Z',
    patientVisibleNow: true,
    correctionContext: null,
    withdrawalNotice: null,
  }),
  readReleaseHistory: vi.fn().mockResolvedValue([]),
  correctRelease: vi.fn(),
  withdrawRelease: vi.fn(),
}));

describe('LAB-02 release feature route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers both parameterized and bare laboratory release routes', () => {
    expect(routes.map((route) => route.pattern)).toEqual([
      '/lab/release/:id',
      '/lab/release',
    ]);
  });

  it('lazily loads a page that renders the comparison and release status', async () => {
    const Page = required(routes[0]).component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/rel-1" patterns={['/lab/release/:id', '/lab/release']}>
            <Suspense fallback={<div>loading release</div>}>
              <Page />
            </Suspense>
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Laboratory report release and corrections')).toBeTruthy();
    expect(screen.getByTestId('release-status-clinician')).toBeTruthy();
  });

  it('renders EmptyState with zero API calls on the bare route', async () => {
    const Page = required(routes[1]).component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release" patterns={['/lab/release/:id', '/lab/release']}>
            <Suspense fallback={<div>loading release</div>}>
              <Page />
            </Suspense>
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Nothing to show')).toBeTruthy();
    expect(readRelease).not.toHaveBeenCalled();
  });
});

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}
