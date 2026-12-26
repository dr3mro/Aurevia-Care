import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import { ReleasePage } from './ReleasePage';

const readRelease = vi.fn();
const readReleaseHistory = vi.fn();
const correctRelease = vi.fn();
const withdrawRelease = vi.fn();

vi.mock('./api', () => ({
  readRelease: (...args: unknown[]): unknown => readRelease(...args),
  readReleaseHistory: (...args: unknown[]): unknown => readReleaseHistory(...args),
  correctRelease: (...args: unknown[]): unknown => correctRelease(...args),
  withdrawRelease: (...args: unknown[]): unknown => withdrawRelease(...args),
}));

function makeRelease(overrides: Record<string, unknown> = {}) {
  return {
    releaseId: 'rel-1',
    revisionId: 'rev-1',
    revisionVersion: 1,
    releaseState: 'RELEASED',
    issuingOrganizationId: 'org-1',
    effectiveFrom: '2026-11-21T10:00:00Z',
    patientVisibleNow: true,
    correctionContext: null,
    withdrawalNotice: null,
    ...overrides,
  };
}

function renderPage(options: { locale?: Locale; id?: string; actor?: string } = {}) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={options.locale ?? 'en'}>
        <RouterProvider initialPath={`/lab/release/${options.id ?? 'rel-1'}`} patterns={['/lab/release/:id']}>
          <ReleasePage actor={options.actor} />
        </RouterProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

describe('LAB-02 release page (API-connected)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readRelease.mockResolvedValue(makeRelease());
    readReleaseHistory.mockResolvedValue([]);
  });

  it('loads a real release by route ID and renders ready state', async () => {
    renderPage();
    expect(await screen.findByText('Laboratory report release and corrections')).toBeTruthy();
    expect(screen.getByTestId('release-state').textContent).toContain('Final');
  });

  it('withdraws through API and shows withdrawn state from response', async () => {
    withdrawRelease.mockResolvedValue(
      makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: 'Wrong accession', revisionVersion: 2 }),
    );
    renderPage({ actor: 'lab-user' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'Wrong accession' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));

    await waitFor(() => expect(withdrawRelease).toHaveBeenCalled());
    expect((await screen.findByTestId('withdrawn-notice')).textContent).toContain('Wrong accession');
    expect(screen.getByTestId('release-state').textContent).toContain('Withdrawn');
  });

  it('keeps typed withdrawal reason on stale version conflict and shows no success', async () => {
    withdrawRelease.mockRejectedValue(new TransportError('conflict', { correlationId: 'c1', code: 'STALE', retryAfterSeconds: undefined }));
    renderPage();
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'Wrong accession' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));

    expect((await screen.findByTestId('release-error')).textContent).toContain('changed by someone else');
    expect(screen.queryByTestId('withdrawn-notice')).toBeNull();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for withdrawal (required)').value).toBe('Wrong accession');
  });

  it('keeps typed correction values on precondition-required and shows no success', async () => {
    correctRelease.mockRejectedValue(new TransportError('precondition-required', { correlationId: 'c-pre', code: 'PRECOND', retryAfterSeconds: undefined }));
    renderPage();
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'Fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    expect((await screen.findByTestId('release-error')).textContent).toContain('changed by someone else');
    expect(screen.queryByTestId('correction-status')).toBeNull();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for correction (required)').value).toBe('Fix');
  });

  it('failed correction is never shown as saved and keeps typed values', async () => {
    correctRelease.mockRejectedValue(new TransportError('server', { correlationId: 'c2', code: 'ERR', retryAfterSeconds: undefined }));
    renderPage();
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'Fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    expect(await screen.findByTestId('release-error')).toBeTruthy();
    expect(screen.queryByTestId('correction-status')).toBeNull();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for correction (required)').value).toBe('Fix');
  });

  it('correction action shows corrected state from API response', async () => {
    correctRelease.mockResolvedValue(
      makeRelease({ correctionContext: 'corrected by lab', revisionVersion: 2 }),
    );
    renderPage({ actor: 'lab-user' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('What changed'), { target: { value: 'Fixed K value' } });
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'Transcription error' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    await waitFor(() => expect(correctRelease).toHaveBeenCalled());
    const body = correctRelease.mock.calls[0]?.[1] as { reason: string };
    expect(body.reason).toBe('Fixed K value\nTranscription error');
    expect((await screen.findByTestId('correction-status')).textContent).toContain('Corrected by lab-user');
    expect(screen.getByTestId('release-state').textContent).toContain('Corrected');
  });

  it('shows 404/forbidden/401 errors via state view', async () => {
    readRelease.mockRejectedValue(new TransportError('forbidden', { correlationId: 'c3', code: 'FORBIDDEN', retryAfterSeconds: undefined }));
    renderPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('renders loading and then empty state when release missing', async () => {
    readRelease.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText('Nothing to show')).toBeTruthy();
  });

  it('localizes the page to Arabic', async () => {
    renderPage({ locale: 'ar' });
    expect(await screen.findByText('إصدار تقارير المختبر والتصحيحات')).toBeTruthy();
  });

  it('handles non-TransportError failures and null withdrawal notice', async () => {
    withdrawRelease.mockRejectedValue(new Error('boom'));
    readRelease.mockResolvedValue(makeRelease({ correctionContext: '' }));
    renderPage({ actor: '' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect(await screen.findByTestId('release-error')).toBeTruthy();
  });

  it('uses releaseId prop and shows withdrawn notice with null reason fallback', async () => {
    readRelease.mockResolvedValue(makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: null }));
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/ignored" patterns={['/lab/release/:id']}>
            <ReleasePage releaseId="rel-1" actor="nurse" />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByTestId('withdrawn-notice')).toBeTruthy();
  });

  it('handles missing route id fallback', async () => {
    readRelease.mockRejectedValue(new TransportError('not-found', { correlationId: 'c', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/" patterns={['/lab/release/:id']}>
            <ReleasePage />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(readRelease).toHaveBeenCalledWith('', expect.any(String));
  });
});
