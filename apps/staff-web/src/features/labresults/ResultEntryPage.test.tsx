import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
import { SessionContext } from '../../components/SessionContext';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import { ResultEntryPage } from './ResultEntryPage';

const readReport = vi.fn();
const readAccession = vi.fn();
const enterResults = vi.fn();
const verifyReport = vi.fn();
const correctReport = vi.fn();
const enterReportInError = vi.fn();
const authorizeRelease = vi.fn();

vi.mock('./api', () => ({
  readReport: (...args: unknown[]): unknown => readReport(...args),
  readAccession: (...args: unknown[]): unknown => readAccession(...args),
  enterResults: (...args: unknown[]): unknown => enterResults(...args),
  verifyReport: (...args: unknown[]): unknown => verifyReport(...args),
  correctReport: (...args: unknown[]): unknown => correctReport(...args),
  enterReportInError: (...args: unknown[]): unknown => enterReportInError(...args),
}));

vi.mock('../labrelease/api', () => ({
  authorizeRelease: (...args: unknown[]): unknown => authorizeRelease(...args),
}));

function makeReport(overrides: Record<string, unknown> = {}) {
  return {
    reportId: 'r-1',
    version: 2,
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
        code: 'CRP',
        kind: 'qualified_numeric',
        presence: 'present',
        value: '5',
        qualifier: '<',
        unit: 'mg/L',
        textValue: null,
        codedValue: null,
        method: null,
        instrument: null,
        abnormalFlag: 'none',
      },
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
        abnormalFlag: 'high',
      },
    ],
    ...overrides,
  };
}

function makeAccession(overrides: Record<string, unknown> = {}) {
  return {
    accession: {
      id: 's-1',
      accessionNo: 'ACC-1',
      accessionIssuer: 'LAB',
      patientId: 'p-1',
      version: 7,
      state: 'collected',
      ...overrides,
    },
  };
}

function renderPage(
  options: {
    locale?: Locale;
    currentUser?: string;
    id?: string;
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
            initialPath={`/lab/results/entry/${options.id ?? 'r-1'}`}
            patterns={['/lab/results/entry/:id', '/lab/results/entry']}
          >
            <ResultEntryPage currentUser={options.currentUser} />
          </RouterProvider>
        </I18nProvider>
      </SessionContext.Provider>
    </ThemeProvider>,
  );
}

describe('LAB-02 result-entry page (API-connected)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readReport.mockResolvedValue(makeReport());
    readAccession.mockResolvedValue(makeAccession());
  });

  it('loads a real report by route ID, forwards AbortSignal, and omits synthetic notice', async () => {
    renderPage();
    expect(await screen.findByText('Laboratory result entry and verification')).toBeTruthy();
    expect(screen.getByDisplayValue('<5')).toBeTruthy();
    expect(screen.getByDisplayValue('5.5')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Verification and release summary' })).toBeTruthy();
    expect(screen.queryByText(/Synthetic data only/i)).toBeNull();
    expect(readReport.mock.calls[0]?.[2]).toBeInstanceOf(AbortSignal);
    expect(readAccession.mock.calls[0]?.[2]).toBeInstanceOf(AbortSignal);
  });

  it('saves "<5" with wire qualifier "lt", kind "qualified_numeric", accession version, and non-null escalation', async () => {
    enterResults.mockResolvedValue(makeReport({
      observations: [
        { code: 'CRP', kind: 'qualified_numeric', presence: 'present', value: '3', qualifier: 'lt', unit: 'mg/L', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'GLU', kind: 'numeric', presence: 'present', value: '5.5', qualifier: 'none', unit: 'mmol/L', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'high' },
      ],
    }));
    renderPage({ currentUser: 'lab-tech-2' });
    const input = await screen.findByLabelText('Result value for CRP');
    expect((input as HTMLInputElement).value).toBe('<5');

    fireEvent.change(input, { target: { value: '<3' } });
    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '5.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));

    await waitFor(() => expect(enterResults).toHaveBeenCalled());
    const body = enterResults.mock.calls[0]?.[1] as {
      expectedVersion: number;
      escalation: string | null;
      observations: { code: string; kind: string; qualifier: string | null; value: string | null }[];
    };
    expect(body.expectedVersion).toBe(7);
    expect(body.escalation).toBe('PHONE');
    expect(body.observations.find((o) => o.code === 'CRP')).toMatchObject({
      kind: 'qualified_numeric',
      qualifier: 'lt',
      value: '3',
    });
    expect(body.observations.find((o) => o.code === 'GLU')).toMatchObject({
      kind: 'numeric',
      qualifier: 'none',
      value: '5.5',
    });
    expect(screen.getByLabelText<HTMLInputElement>('Result value for CRP').value).toBe('<3');
  });

  it('captures initial results for a collected specimen when readReport returns 404', async () => {
    readReport.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    readAccession.mockResolvedValueOnce(makeAccession({ id: 's-new', version: 4, state: 'collected' }));
    enterResults.mockResolvedValueOnce(makeReport({
      reportId: 's-new',
      specimenId: 's-new',
      version: 1,
      state: 'preliminary',
      observations: [
        { code: 'CRP', kind: 'qualified_numeric', presence: 'present', value: '5', qualifier: 'lt', unit: 'mg/L', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
      ],
    }));

    renderPage({ id: 's-new', currentUser: 'lab-tech-1' });
    expect(await screen.findByText('Initial observation capture')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Capture preliminary results' }));
    expect(await screen.findByTestId('initial-capture-error')).toBeTruthy();
    expect(enterResults).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Test code'), { target: { value: 'CRP' } });
    fireEvent.change(screen.getByLabelText('Result value'), { target: { value: '<' } });
    fireEvent.change(screen.getByLabelText('Unit (required)'), { target: { value: 'mg/L' } });
    fireEvent.click(screen.getByRole('button', { name: 'Capture preliminary results' }));
    expect(await screen.findByTestId('initial-capture-error')).toBeTruthy();
    expect(enterResults).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Result value'), { target: { value: '<5' } });

    const dirtyEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Capture preliminary results' }));
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(1));
    expect(enterResults.mock.calls[0]?.[0]).toBe('s-new');
    expect(enterResults.mock.calls[0]?.[1]).toMatchObject({
      expectedVersion: 4,
      escalation: 'PHONE',
      observations: [
        expect.objectContaining({
          code: 'CRP',
          kind: 'qualified_numeric',
          qualifier: 'lt',
          value: '5',
          unit: 'mg/L',
        }),
      ],
    });
    expect(await screen.findByLabelText<HTMLInputElement>('Result value for CRP')).toBeTruthy();
    await waitFor(() => {
      const cleanEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(cleanEvent);
      expect(cleanEvent.defaultPrevented).toBe(false);
    });
  });

  it('blocks initial capture when readReport returns 404 for a non-collected specimen', async () => {
    readReport.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    readAccession.mockResolvedValueOnce(makeAccession({ id: 's-rx', state: 'received' }));

    renderPage({ id: 's-rx' });
    expect(await screen.findByTestId('specimen-not-collected')).toBeTruthy();
    expect(enterResults).not.toHaveBeenCalled();
  });

  it('rejects blank unit and keeps typed inputs on initial capture failure', async () => {
    readReport.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    readAccession.mockResolvedValueOnce(makeAccession({ id: 's-err', state: 'collected' }));
    enterResults.mockRejectedValueOnce(new TransportError('forbidden', { correlationId: 'c-f', code: 'FORBIDDEN', retryAfterSeconds: undefined }));

    renderPage({ id: 's-err', currentUser: '' });
    await screen.findByText('Initial observation capture');
    fireEvent.change(screen.getByLabelText('Test code'), { target: { value: 'GLU' } });
    fireEvent.change(screen.getByLabelText('Result value'), { target: { value: '5.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Capture preliminary results' }));
    expect((await screen.findByTestId('initial-capture-error')).textContent).toContain('unit');
    expect(enterResults).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Unit (required)'), { target: { value: 'mmol/L' } });
    fireEvent.click(screen.getByRole('button', { name: 'Capture preliminary results' }));

    expect((await screen.findByTestId('initial-capture-error')).textContent).toContain('permission');
    expect(enterResults.mock.calls[0]?.[1]).toMatchObject({
      owner: 'LAB',
      observations: [expect.objectContaining({ unit: 'mmol/L' })],
    });
    expect(screen.getByLabelText<HTMLInputElement>('Test code').value).toBe('GLU');
    expect(screen.getByLabelText<HTMLInputElement>('Result value').value).toBe('5.5');
    expect(screen.getByLabelText<HTMLInputElement>('Unit (required)').value).toBe('mmol/L');
  });
});

describe('LAB-02 result-entry page resilience and errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readReport.mockResolvedValue(makeReport());
    readAccession.mockResolvedValue(makeAccession());
  });

  it('fails closed when accession patientId mismatches report patientId', async () => {
    readAccession.mockResolvedValueOnce(makeAccession({ patientId: 'p-other' }));
    renderPage({ currentUser: 'lab-tech-2' });
    expect(await screen.findByTestId('patient-mismatch-alert')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save results' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify and prepare release' }).disabled).toBe(true);
    expect(enterResults).not.toHaveBeenCalled();
    expect(verifyReport).not.toHaveBeenCalled();
  });

  it('failed save is never shown as saved and keeps typed drafts', async () => {
    enterResults.mockRejectedValue(new TransportError('server', { correlationId: 'c1', code: 'ERR', retryAfterSeconds: undefined }));
    renderPage();
    const input = await screen.findByLabelText('Result value for GLU');
    fireEvent.change(input, { target: { value: '9.9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));

    expect(await screen.findByTestId('result-error')).toBeTruthy();
    expect(screen.queryByTestId('result-status')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Result value for GLU').value).toBe('9.9');
  });

  it('guards mutations against same-tick double-click so only one request is sent', async () => {
    let resolveSave: ((value: unknown) => void) | undefined;
    enterResults.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );
    renderPage();
    await screen.findByText('Laboratory result entry and verification');
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Save results' });
    act(() => {
      button.click();
      button.click();
    });
    expect(enterResults).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    resolveSave?.(makeReport());
    expect((await screen.findByTestId('result-status')).textContent).toContain('Results saved.');
  });

  it('warns on beforeunload while edits or reasons are dirty and clears after success', async () => {
    enterResults.mockResolvedValueOnce(makeReport());
    renderPage();
    await screen.findByText('Laboratory result entry and verification');

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '9.1' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    await screen.findByTestId('result-status');
    await waitFor(() => {
      const saved = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(saved);
      expect(saved.defaultPrevented).toBe(false);
    });
  });

  it('stale version (conflict) and precondition-required keep typed values and show conflict message', async () => {
    verifyReport.mockRejectedValueOnce(new TransportError('conflict', { correlationId: 'c2', code: 'STALE', retryAfterSeconds: undefined }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '7.7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));

    expect((await screen.findByTestId('result-error')).textContent).toContain('changed by someone else');
    expect(screen.queryByTestId('result-status')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Result value for GLU').value).toBe('7.7');

    enterResults.mockRejectedValueOnce(new TransportError('precondition-required', { correlationId: 'c-pre', code: 'PRECOND', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('changed by someone else');
  });

  it('correction requires final or corrected state, reopens review, and clears reason on success', async () => {
    readReport.mockResolvedValueOnce(makeReport({ state: 'final', version: 2 }));
    correctReport.mockResolvedValueOnce(makeReport({ state: 'corrected', version: 3, reason: 'wrong value' }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record correction' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'wrong value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    await waitFor(() => expect(correctReport).toHaveBeenCalled());
    expect((await screen.findByTestId('result-status')).textContent).toContain('open for review again');
    expect(screen.getByTestId('report-state').textContent).toContain('Corrected report');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Reason for correction (required)').value).toBe('');
  });

  it('enter-in-error requires reason and shows entered-in-error state from response', async () => {
    enterReportInError.mockResolvedValue(makeReport({ state: 'entered_in_error', version: 3 }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enter in error' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'bad sample' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter in error' }));

    await waitFor(() => expect(enterReportInError).toHaveBeenCalled());
    expect((await screen.findByTestId('result-status')).textContent).toContain('entered in error');
    expect(screen.getByTestId('report-state').textContent).toContain('Report entered in error');
  });

  it('releases a verified report through authorizeRelease', async () => {
    readReport.mockResolvedValueOnce(makeReport({ state: 'final', version: 2 }));
    authorizeRelease.mockResolvedValueOnce({
      releaseId: 'rel-1',
      revisionId: 'r-1:v2',
      revisionVersion: 2,
      releaseState: 'AUTHORIZED',
      issuingOrganizationId: 'org-1',
      effectiveFrom: '2026-11-21T10:00:00Z',
      patientVisibleNow: true,
      correctionContext: null,
      withdrawalNotice: null,
    });
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Release report' }));

    await waitFor(() => expect(authorizeRelease).toHaveBeenCalledTimes(1));
    expect(authorizeRelease.mock.calls[0]?.[0]).toEqual({
      reportId: 'r-1',
      revisionId: 'r-1:v2',
      revisionVersion: 2,
      patientId: 'p-1',
      policy: { policyVersion: 1, patientKind: 'IMMEDIATE', patientDelay: 'PT0S' },
    });
    expect((await screen.findByTestId('result-status')).textContent).toContain('AUTHORIZED');
  });

});

describe('LAB-02 result-entry page verification, errors, and lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readReport.mockResolvedValue(makeReport());
    readAccession.mockResolvedValue(makeAccession());
  });

  it('surfaces distinct localized messages for 403, 401 (with SessionContext), SELF_VERIFICATION, PATIENT_ACCESSION_MISMATCH, and generic 422', async () => {
    const onSessionExpired = vi.fn();
    renderPage({ currentUser: 'lab-tech-2', onSessionExpired });
    await screen.findByText('Laboratory result entry and verification');

    verifyReport.mockRejectedValueOnce(new TransportError('forbidden', { correlationId: 'c3', code: 'FORBIDDEN', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('permission');

    verifyReport.mockRejectedValueOnce(new TransportError('session-expired', { correlationId: 'c4', code: 'UNAUTH', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('session has expired');
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));

    verifyReport.mockRejectedValueOnce(new TransportError('invalid', { correlationId: 'c5', code: 'SELF_VERIFICATION', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('second user');

    verifyReport.mockRejectedValueOnce(new TransportError('invalid', { correlationId: 'c6', code: 'PATIENT_ACCESSION_MISMATCH', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('do not match');

    verifyReport.mockRejectedValueOnce(new TransportError('invalid', { correlationId: 'c7', code: 'INVALID_VALUE', retryAfterSeconds: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('rejected this input');
  });

  it('verify uses updated.verifier from API and never falls back to enteredBy when currentUser is empty', async () => {
    verifyReport.mockResolvedValueOnce(makeReport({ state: 'final', version: 3, verifier: 'real-verifier-9' }));
    renderPage({ currentUser: '' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    const status = await screen.findByTestId('result-status');
    expect(status.textContent).toContain('real-verifier-9');
    expect(status.textContent).not.toContain('lab-tech-1');
  });

  it('verify shows placeholder dash when API returns null verifier (never enteredBy)', async () => {
    verifyReport.mockResolvedValueOnce(makeReport({ state: 'final', version: 3, verifier: null }));
    renderPage({ currentUser: '' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    const status = await screen.findByTestId('result-status');
    expect(status.textContent).toContain('—');
    expect(status.textContent).not.toContain('lab-tech-1');
  });

  it('verify blocks self-verification client-side', async () => {
    renderPage({ currentUser: 'lab-tech-1' });
    await screen.findByText('Laboratory result entry and verification');
    expect(screen.getByTestId('verify-blocked')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify and prepare release' }).disabled).toBe(true);
    expect(verifyReport).not.toHaveBeenCalled();
  });

  it('shows loading then 404 alert when both report and accession are not found', async () => {
    readReport.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    readAccession.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    renderPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('renders empty state when report has no observations', async () => {
    readReport.mockResolvedValue(makeReport({ observations: [] }));
    renderPage();
    expect(await screen.findByText('Nothing to show')).toBeTruthy();
  });

  it('reports 401 load failure to SessionContext and passes onSignIn to StateView', async () => {
    const onSessionExpired = vi.fn();
    const onSignIn = vi.fn();
    readReport.mockRejectedValue(new TransportError('session-expired', { correlationId: 'c5', code: 'UNAUTH', retryAfterSeconds: undefined }));
    renderPage({ onSessionExpired, onSignIn });
    expect((await screen.findByRole('alert')).textContent).toContain('Sign in');
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('renders EmptyState without firing any API call when route id is empty', () => {
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/results/entry" patterns={['/lab/results/entry']}>
            <ResultEntryPage />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText('Nothing to show')).toBeTruthy();
    expect(readReport).not.toHaveBeenCalled();
    expect(readAccession).not.toHaveBeenCalled();
  });

  it('localizes to Arabic', async () => {
    renderPage({ locale: 'ar' });
    expect(await screen.findByText('إدخال نتائج المختبر والتحقق منها')).toBeTruthy();
  });
});

describe('LAB-02 result-entry page edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readReport.mockResolvedValue(makeReport());
    readAccession.mockResolvedValue(makeAccession());
  });

  it('uses reportId prop and surfaces accession load failure (no unsafe fallback)', async () => {
    readAccession.mockRejectedValueOnce(new TransportError('server', { correlationId: 'c-acc', code: 'ERR', retryAfterSeconds: undefined }));
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/results/entry/ignored" patterns={['/lab/results/entry/:id']}>
            <ResultEntryPage currentUser="lab-tech-2" reportId="r-1" />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(enterResults).not.toHaveBeenCalled();
  });

  it('handles non-TransportError failures as server errors', async () => {
    enterResults.mockRejectedValueOnce(new Error('network down'));
    renderPage();
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(await screen.findByTestId('result-error')).toBeTruthy();
    expect(screen.queryByTestId('result-status')).toBeNull();
  });

  it('saves mixed observation kinds and covers draft fallbacks', async () => {
    readReport.mockResolvedValue(makeReport({
      observations: [
        { code: 'NOTE', kind: 'text', presence: '', value: null, qualifier: null, unit: null, textValue: 'hello', codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'CODED', kind: 'coded', presence: 'present', value: null, qualifier: null, unit: null, textValue: null, codedValue: 'POS', method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'NUM', kind: 'numeric', presence: 'present', value: '1', qualifier: null, unit: 'u', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
      ],
    }));
    enterResults.mockResolvedValue(makeReport({
      observations: [
        { code: 'NOTE', kind: 'text', presence: 'present', value: null, qualifier: null, unit: null, textValue: 'hello', codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'CODED', kind: 'coded', presence: 'present', value: null, qualifier: null, unit: null, textValue: null, codedValue: 'POS', method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'NUM', kind: 'numeric', presence: 'present', value: '1', qualifier: null, unit: 'u', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
      ],
    }));
    renderPage();
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.change(screen.getByLabelText('Result value for NOTE'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Result value for CODED'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(1));
    const firstBody = enterResults.mock.calls[0]?.[1] as {
      observations: { code: string; presence: string; textValue: string | null; codedValue: string | null }[];
    };
    expect(firstBody.observations.find((o) => o.code === 'NOTE')?.textValue).toBe('hello');
    expect(firstBody.observations.find((o) => o.code === 'CODED')?.codedValue).toBe('POS');

    fireEvent.change(screen.getByLabelText('Result value for NOTE'), { target: { value: 'updated note' } });
    fireEvent.change(screen.getByLabelText('Result value for CODED'), { target: { value: 'NEG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(2));
    const secondBody = enterResults.mock.calls[1]?.[1] as {
      observations: { code: string; presence: string; textValue: string | null; codedValue: string | null }[];
    };
    expect(secondBody.observations.find((o) => o.code === 'NOTE')?.textValue).toBe('updated note');
    expect(secondBody.observations.find((o) => o.code === 'CODED')?.codedValue).toBe('NEG');
  });

  it('fails closed when readReport succeeds but readAccession returns 404 (never misroutes to initial capture)', async () => {
    readReport.mockResolvedValueOnce(makeReport({ reportId: 'r-existing', specimenId: 's-missing' }));
    readAccession.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c-miss', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    renderPage({ id: 'r-existing' });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Initial observation capture')).toBeNull();
    expect(readAccession).toHaveBeenCalledTimes(1);
    expect(readAccession).toHaveBeenCalledWith('s-missing', expect.any(String), expect.any(AbortSignal));
  });

  it('allows legitimate verifier to attempt correction on final report and surfaces backend SELF_VERIFICATION', async () => {
    readReport.mockResolvedValueOnce(makeReport({ state: 'final', actor: 'lab-tech-2', verifier: 'lab-tech-2' }));
    correctReport.mockRejectedValueOnce(new TransportError('invalid', { correlationId: 'c-self', code: 'SELF_VERIFICATION', retryAfterSeconds: undefined }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    expect(screen.queryByText(/Entered by lab-tech-2/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));
    expect((await screen.findByTestId('result-error')).textContent).toContain('second user');
  });

  it('ignores state updates if unmounted before a mutation resolves or rejects', async () => {
    let resolveSave: ((value: unknown) => void) | undefined;
    enterResults.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );
    const first = renderPage();
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    first.unmount();
    resolveSave?.(makeReport());
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(1));

    let rejectSave: ((reason?: unknown) => void) | undefined;
    enterResults.mockImplementationOnce(
      () => new Promise((_resolve, reject) => { rejectSave = reject; }),
    );
    const second = renderPage();
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    second.unmount();
    rejectSave?.(new TransportError('server', { correlationId: 'c-u', code: 'ERR', retryAfterSeconds: undefined }));
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(2));
  });
});
