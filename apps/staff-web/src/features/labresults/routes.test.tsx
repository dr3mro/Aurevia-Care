import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { routes } from './routes';

vi.mock('./api', () => ({
  readReport: vi.fn().mockResolvedValue({
    reportId: 'r-1',
    version: 1,
    supersedesVersion: null,
    state: 'preliminary',
    patientId: 'p-1',
    specimenId: 's-1',
    orderId: 'o-1',
    actor: 'lab-tech-1',
    verifier: null,
    effectiveAt: '2026-11-21T10:00:00Z',
    reason: null,
    observations: [
      {
        code: 'GLU',
        kind: 'numeric',
        presence: 'present',
        value: '5.5',
        qualifier: null,
        unit: 'mmol/L',
        textValue: null,
        codedValue: null,
        method: null,
        instrument: null,
        abnormalFlag: 'none',
      },
    ],
  }),
  readAccession: vi.fn().mockResolvedValue({
    accession: { id: 's-1', accessionNo: 'LAB-1042', accessionIssuer: 'LAB', patientId: 'p-1', version: 1 },
  }),
  enterResults: vi.fn(),
  verifyReport: vi.fn(),
  correctReport: vi.fn(),
  enterReportInError: vi.fn(),
}));

describe('LAB-02 result-entry feature route', () => {
  it('registers one laboratory results route', () => {
    expect(routes).toHaveLength(1);
    expect(required(routes[0]).pattern).toBe('/lab/results/entry/:id');
  });

  it('lazily loads a page that renders the entry grid and verification summary', async () => {
    const Page = required(routes[0]).component;
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/results/entry/r-1" patterns={['/lab/results/entry/:id']}>
            <Suspense fallback={<div>loading results</div>}>
              <Page />
            </Suspense>
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Laboratory result entry and verification')).toBeTruthy();
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Verification and release summary' })).toBeTruthy();
  });
});

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}
