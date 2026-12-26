import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { routes } from './routes';

vi.mock('./api', () => ({
  readRelease: vi.fn().mockResolvedValue({
    releaseId: 'rel-1',
    revisionId: 'rev-1',
    revisionVersion: 1,
    releaseState: 'RELEASED',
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
  it('registers one laboratory release route', () => {
    expect(routes).toHaveLength(1);
    expect(required(routes[0]).pattern).toBe('/lab/release/:id');
  });

  it('lazily loads a page that renders the comparison and release status', async () => {
    const Page = required(routes[0]).component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/rel-1" patterns={['/lab/release/:id']}>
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
});

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}
