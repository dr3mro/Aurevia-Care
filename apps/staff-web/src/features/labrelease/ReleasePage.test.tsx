import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { SessionContext } from '../../components/SessionContext';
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
    revisionVersion: 3,
    releaseState: 'AUTHORIZED',
    issuingOrganizationId: 'org-1',
    effectiveFrom: '2026-11-21T10:00:00Z',
    patientVisibleNow: true,
    correctionContext: null,
    withdrawalNotice: null,
    ...overrides,
  };
}

function renderPage(
  options: {
    locale?: Locale;
    id?: string;
    actor?: string;
    onSessionExpired?: () => void;
    onSignIn?: () => void;
  } = {},
) {
  const onSessionExpired = options.onSessionExpired ?? vi.fn();
  const onSignIn = options.onSignIn ?? vi.fn();
  return render(
    <ThemeProvider>
      <SessionContext.Provider value={{ onSessionExpired, onSignIn }}>
        <I18nProvider initialLocale={options.locale ?? 'en'}>
          <RouterProvider
            initialPath={`/lab/release/${options.id ?? 'rel-1'}`}
            patterns={['/lab/release/:id', '/lab/release']}
          >
            <ReleasePage actor={options.actor} />
          </RouterProvider>
        </I18nProvider>
      </SessionContext.Provider>
    </ThemeProvider>,
  );
}

describe('LAB-02 release page (API-connected)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readRelease.mockResolvedValue(makeRelease());
    readReleaseHistory.mockResolvedValue([]);
  });

  it('loads an AUTHORIZED release, forwards AbortSignal, and omits synthetic notice', async () => {
    renderPage();
    expect(await screen.findByText('Laboratory report release and corrections')).toBeTruthy();
    expect(screen.getByTestId('release-state').textContent).toContain('Final');
    expect(screen.getByTestId('release-status-patient').textContent).toContain('Released');
    expect(screen.queryByText(/Synthetic data only/i)).toBeNull();
    expect(readRelease.mock.calls[0]?.[2]).toBeInstanceOf(AbortSignal);
  });

  it('shows HELD and timed AUTHORIZED releases as withheld from the patient', async () => {
    readRelease.mockResolvedValueOnce(makeRelease({ releaseState: 'HELD', patientVisibleNow: false }));
    const first = renderPage({ id: 'rel-held' });
    expect((await screen.findByTestId('release-state')).textContent).toContain('Held for review');
    expect(screen.getByTestId('release-status-patient').textContent).toContain('Not visible');
    expect(screen.queryByRole('button', { name: 'Record correction' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Withdraw report' })).toBeTruthy();
    first.unmount();

    readRelease.mockResolvedValueOnce(makeRelease({ releaseState: 'AUTHORIZED', patientVisibleNow: false }));
    renderPage({ id: 'rel-timed' });
    expect((await screen.findByTestId('release-status-patient')).textContent).toContain('Not visible');
    expect(screen.getByRole('button', { name: 'Record correction' })).toBeTruthy();
  });

  it('clears override view, drafts, status, and errors when switching releaseId', async () => {
    readRelease.mockImplementation((id: string) =>
      Promise.resolve(
        id === 'rel-1'
          ? makeRelease({ releaseId: 'rel-1', revisionId: 'rev-1', releaseState: 'AUTHORIZED' })
          : makeRelease({ releaseId: 'rel-2', revisionId: 'rev-9', releaseState: 'AUTHORIZED' }),
      ),
    );
    withdrawRelease.mockResolvedValueOnce(
      makeRelease({ releaseId: 'rel-1', releaseState: 'WITHDRAWN', withdrawalNotice: 'Wrong patient', patientVisibleNow: false }),
    );
    const { rerender } = render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/rel-1" patterns={['/lab/release/:id', '/lab/release']}>
            <ReleasePage releaseId="rel-1" actor="lab-user" />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Replacement revision ID (required)'), { target: { value: 'rev-draft' } });
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'Wrong patient' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect(await screen.findByTestId('withdrawn-notice')).toBeTruthy();

    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release/rel-2" patterns={['/lab/release/:id', '/lab/release']}>
            <ReleasePage releaseId="rel-2" actor="lab-user" />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await waitFor(() => expect(screen.queryByTestId('withdrawn-notice')).toBeNull());
    expect(screen.getByTestId('release-state').textContent).toContain('Final');
    expect(screen.getByLabelText<HTMLInputElement>('Replacement revision ID (required)').value).toBe('');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for withdrawal (required)').value).toBe('');
  });

  it('corrects with distinct replacement revisionId, sends If-Match releaseVersion ?? 1, and clears drafts on success', async () => {
    correctRelease.mockResolvedValueOnce(
      makeRelease({ releaseState: 'AUTHORIZED', revisionId: 'rev-2', revisionVersion: 4, correctionContext: 'corrected from rel-1' }),
    );
    renderPage({ actor: 'lab-user' });
    await screen.findByText('Laboratory report release and corrections');

    fireEvent.change(screen.getByLabelText('Replacement revision ID (required)'), { target: { value: 'rev-1' } });
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'Transcription error' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record correction' }).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Replacement revision ID (required)'), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText('What changed'), { target: { value: 'Fixed K value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    await waitFor(() => expect(correctRelease).toHaveBeenCalledTimes(1));
    expect(correctRelease.mock.calls[0]?.[1]).toEqual({
      correctedRevisionId: 'rev-2',
      correctedRevisionVersion: 4,
      reason: 'Fixed K value\nTranscription error',
    });
    expect(correctRelease.mock.calls[0]?.[2]).toBe(1);
    expect((await screen.findByTestId('correction-status')).textContent).toContain('Corrected by lab-user');
    expect(screen.getByTestId('release-state').textContent).toContain('Corrected');
    expect(screen.getByLabelText<HTMLInputElement>('Replacement revision ID (required)').value).toBe('');
  });

  it('uses explicit releaseVersion when emitted by backend and handles reason-only correction', async () => {
    readRelease.mockResolvedValueOnce(makeRelease({ releaseVersion: 4 }));
    correctRelease.mockResolvedValueOnce(makeRelease({ releaseVersion: 5, revisionId: 'rev-2', revisionVersion: 4 }));
    renderPage({ actor: 'lab-user' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Replacement revision ID (required)'), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'Only reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    await waitFor(() => expect(correctRelease).toHaveBeenCalledTimes(1));
    expect(correctRelease.mock.calls[0]?.[1]).toEqual({
      correctedRevisionId: 'rev-2',
      correctedRevisionVersion: 4,
      reason: 'Only reason',
    });
    expect(correctRelease.mock.calls[0]?.[2]).toBe(4);
  });

  it('withdraws through API and shows terminal withdrawn state', async () => {
    withdrawRelease.mockResolvedValueOnce(
      makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: 'Wrong accession', patientVisibleNow: false, releaseVersion: 2 }),
    );
    renderPage({ actor: 'lab-user' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'Wrong accession' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));

    await waitFor(() => expect(withdrawRelease).toHaveBeenCalledTimes(1));
    expect(withdrawRelease.mock.calls[0]?.[2]).toBe(1);
    expect((await screen.findByTestId('withdrawn-notice')).textContent).toContain('Wrong accession');
    expect(screen.getByTestId('release-state').textContent).toContain('Withdrawn');
    expect(screen.queryByRole('button', { name: 'Record correction' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw report' })).toBeNull();
  });
});

describe('LAB-02 release page resilience, errors, and lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readRelease.mockResolvedValue(makeRelease());
    readReleaseHistory.mockResolvedValue([]);
  });

  it('guards against same-tick double-click and warns on beforeunload when dirty', async () => {
    let resolveWithdraw: ((value: unknown) => void) | undefined;
    withdrawRelease.mockImplementationOnce(
      () => new Promise((resolve) => { resolveWithdraw = resolve; }),
    );
    renderPage();
    await screen.findByText('Laboratory report release and corrections');

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'bad' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Withdraw report' });
    act(() => {
      button.click();
      button.click();
    });
    expect(withdrawRelease).toHaveBeenCalledTimes(1);
    resolveWithdraw?.(makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: 'bad', patientVisibleNow: false }));
    await screen.findByTestId('withdrawn-notice');
    await waitFor(() => {
      const after = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
    });
  });

  it('keeps typed drafts and shows localized errors for conflict, precondition, forbidden, 401, invalid, and server failures', async () => {
    const onSessionExpired = vi.fn();
    renderPage({ onSessionExpired });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'Wrong accession' } });

    withdrawRelease.mockRejectedValueOnce(new TransportError('conflict', { correlationId: 'c1', code: 'STALE', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('changed by someone else');

    withdrawRelease.mockRejectedValueOnce(new TransportError('precondition-required', { correlationId: 'c2', code: 'PRECOND', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('changed by someone else');

    withdrawRelease.mockRejectedValueOnce(new TransportError('forbidden', { correlationId: 'c3', code: 'FORBIDDEN', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('permission');

    withdrawRelease.mockRejectedValueOnce(new TransportError('session-expired', { correlationId: 'c4', code: 'UNAUTH', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('session has expired');
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    withdrawRelease.mockRejectedValueOnce(new TransportError('invalid', { correlationId: 'c5', code: 'INVALID', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('rejected this release input');

    withdrawRelease.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('could not be saved');

    expect(screen.queryByTestId('withdrawn-notice')).toBeNull();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for withdrawal (required)').value).toBe('Wrong accession');
  });

  it('localizes mutation errors to Arabic and keeps drafts on failed correction', async () => {
    correctRelease.mockRejectedValueOnce(new TransportError('conflict', { correlationId: 'c-ar', code: 'STALE', retryAfterSeconds: undefined }));
    renderPage({ locale: 'ar' });
    await screen.findByText('إصدار تقارير المختبر والتصحيحات');
    fireEvent.change(screen.getByLabelText('معرّف المراجعة البديلة (مطلوب)'), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText('سبب التصحيح (مطلوب)'), { target: { value: 'تصحيح' } });
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل التصحيح' }));
    expect((await screen.findByTestId('release-error')).textContent).toContain('تم تغيير هذا الإصدار');
    expect(screen.getByLabelText<HTMLTextAreaElement>('سبب التصحيح (مطلوب)').value).toBe('تصحيح');
  });

  it('reports 401 load error to SessionContext and renders EmptyState on empty id or null response', async () => {
    const onSessionExpired = vi.fn();
    const onSignIn = vi.fn();
    readRelease.mockRejectedValueOnce(new TransportError('session-expired', { correlationId: 'c-s', code: 'UNAUTH', retryAfterSeconds: undefined }));
    const first = renderPage({ onSessionExpired, onSignIn });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    first.unmount();

    readRelease.mockResolvedValueOnce(null);
    const second = renderPage();
    expect(await screen.findByText('Nothing to show')).toBeTruthy();
    second.unmount();

    vi.clearAllMocks();
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/release" patterns={['/lab/release']}>
            <ReleasePage />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText('Nothing to show')).toBeTruthy();
    expect(readRelease).not.toHaveBeenCalled();
  });

  it('uses em-dash instead of fabricating "system" when actor is empty or whitespace', async () => {
    readRelease.mockResolvedValueOnce(
      makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: 'Wrong accession', patientVisibleNow: false }),
    );
    const first = renderPage({ actor: '   ' });
    const notice = await screen.findByTestId('withdrawn-notice');
    expect(notice.textContent).toContain('—');
    expect(notice.textContent).not.toContain('system');
    first.unmount();

    correctRelease.mockResolvedValueOnce(
      makeRelease({ releaseState: 'AUTHORIZED', revisionId: 'rev-2', revisionVersion: 4, correctionContext: 'corrected from rel-1' }),
    );
    renderPage({ actor: '' });
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Replacement revision ID (required)'), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'typo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));
    const status = await screen.findByTestId('correction-status');
    expect(status.textContent).toContain('Corrected by —');
    expect(status.textContent).not.toContain('system');
  });

  it('shows withdrawn notice with null reason fallback and ignores unmount races', async () => {
    readRelease.mockResolvedValueOnce(makeRelease({ releaseState: 'WITHDRAWN', withdrawalNotice: null, patientVisibleNow: false }));
    const first = renderPage({ actor: 'nurse' });
    expect(await screen.findByTestId('withdrawn-notice')).toBeTruthy();
    first.unmount();

    let resolveWithdraw: ((value: unknown) => void) | undefined;
    withdrawRelease.mockImplementationOnce(
      () => new Promise((resolve) => { resolveWithdraw = resolve; }),
    );
    const second = renderPage();
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    second.unmount();
    resolveWithdraw?.(makeRelease({ releaseState: 'WITHDRAWN' }));
    await waitFor(() => expect(withdrawRelease).toHaveBeenCalledTimes(1));

    let rejectWithdraw: ((reason?: unknown) => void) | undefined;
    withdrawRelease.mockImplementationOnce(
      () => new Promise((_resolve, reject) => { rejectWithdraw = reject; }),
    );
    const third = renderPage();
    await screen.findByText('Laboratory report release and corrections');
    fireEvent.change(screen.getByLabelText('Reason for withdrawal (required)'), { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    third.unmount();
    rejectWithdraw?.(new TransportError('server', { correlationId: 'c-u', code: 'ERR', retryAfterSeconds: undefined }));
    await waitFor(() => expect(withdrawRelease).toHaveBeenCalledTimes(2));
  });
});
