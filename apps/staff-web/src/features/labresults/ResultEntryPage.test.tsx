import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterProvider } from '../../app/router';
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

vi.mock('./api', () => ({
  readReport: (...args: unknown[]): unknown => readReport(...args),
  readAccession: (...args: unknown[]): unknown => readAccession(...args),
  enterResults: (...args: unknown[]): unknown => enterResults(...args),
  verifyReport: (...args: unknown[]): unknown => verifyReport(...args),
  correctReport: (...args: unknown[]): unknown => correctReport(...args),
  enterReportInError: (...args: unknown[]): unknown => enterReportInError(...args),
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

function makeAccession() {
  return {
    accession: { id: 's-1', accessionNo: 'ACC-1', accessionIssuer: 'LAB', patientId: 'p-1', version: 1 },
  };
}

function renderPage(options: { locale?: Locale; currentUser?: string; id?: string } = {}) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={options.locale ?? 'en'}>
        <RouterProvider initialPath={`/lab/results/entry/${options.id ?? 'r-1'}`} patterns={['/lab/results/entry/:id']}>
          <ResultEntryPage currentUser={options.currentUser} />
        </RouterProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

describe('LAB-02 result-entry page (API-connected)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readReport.mockResolvedValue(makeReport());
    readAccession.mockResolvedValue(makeAccession());
  });

  it('loads a real report by route ID and renders ready state', async () => {
    renderPage();
    expect(await screen.findByText('Laboratory result entry and verification')).toBeTruthy();
    expect(screen.getByDisplayValue('<5')).toBeTruthy();
    expect(screen.getByDisplayValue('5.5')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Verification and release summary' })).toBeTruthy();
  });

  it('qualified value "<5" keeps its qualifier through save and display', async () => {
    enterResults.mockResolvedValue(makeReport({
      observations: [
        { code: 'CRP', kind: 'qualified_numeric', presence: 'present', value: '3', qualifier: '<', unit: 'mg/L', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'none' },
        { code: 'GLU', kind: 'numeric', presence: 'present', value: '5.5', qualifier: null, unit: 'mmol/L', textValue: null, codedValue: null, method: null, instrument: null, abnormalFlag: 'high' },
      ],
    }));
    renderPage({ currentUser: 'lab-tech-2' });
    const input = await screen.findByLabelText('Result value for CRP');
    expect((input as HTMLInputElement).value).toBe('<5');

    // edit but keep qualifier
    fireEvent.change(input, { target: { value: '<3' } });
    expect(screen.getByLabelText<HTMLInputElement>('Result value for CRP').value).toBe('<3');

    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    await waitFor(() => expect(enterResults).toHaveBeenCalled());
    const body = enterResults.mock.calls[0]?.[1] as { observations: { code: string; qualifier: string | null; value: string | null }[] };
    const crp = body.observations.find((o) => o.code === 'CRP');
    expect(crp?.qualifier).toBe('<');
    expect(crp?.value).toBe('3');
    // still shown after save
    expect(screen.getByLabelText<HTMLInputElement>('Result value for CRP').value).toBe('<3');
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

  it('stale version (conflict) keeps typed values and shows conflict message', async () => {
    verifyReport.mockRejectedValue(new TransportError('conflict', { correlationId: 'c2', code: 'STALE', retryAfterSeconds: undefined }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '7.7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));

    const err = await screen.findByTestId('result-error');
    expect(err.textContent).toContain('changed by someone else');
    expect(screen.queryByTestId('result-status')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Result value for GLU').value).toBe('7.7');
  });

  it('precondition-required keeps typed values and shows conflict message', async () => {
    enterResults.mockRejectedValue(new TransportError('precondition-required', { correlationId: 'c-pre', code: 'PRECOND', retryAfterSeconds: undefined }));
    renderPage();
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '8.8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));

    const err = await screen.findByTestId('result-error');
    expect(err.textContent).toContain('changed by someone else');
    expect(screen.queryByTestId('result-status')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Result value for GLU').value).toBe('8.8');
  });

  it('correction action reopens review and shows corrected state from API response', async () => {
    correctReport.mockResolvedValue(makeReport({ state: 'corrected', version: 3, reason: 'wrong value' }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    // reason required
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record correction' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'wrong value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));

    await waitFor(() => expect(correctReport).toHaveBeenCalled());
    expect((await screen.findByTestId('result-status')).textContent).toContain('open for review again');
    expect(screen.getByTestId('report-state').textContent).toContain('Corrected report');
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

  it('verify uses session-supplied verifier and blocks self-verification client-side', async () => {
    renderPage({ currentUser: 'lab-tech-1' }); // same as actor
    await screen.findByText('Laboratory result entry and verification');
    expect(screen.getByTestId('verify-blocked')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify and prepare release' }).disabled).toBe(true);
    expect(verifyReport).not.toHaveBeenCalled();
  });

  it('surfaces backend 403 without losing drafts', async () => {
    verifyReport.mockRejectedValue(new TransportError('forbidden', { correlationId: 'c3', code: 'FORBIDDEN', retryAfterSeconds: undefined }));
    renderPage({ currentUser: 'lab-tech-2' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.change(screen.getByLabelText('Result value for GLU'), { target: { value: '6.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect(await screen.findByTestId('result-error')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Result value for GLU').value).toBe('6.1');
  });

  it('shows loading then 404/not-found state from API', async () => {
    readReport.mockRejectedValue(new TransportError('not-found', { correlationId: 'c4', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    renderPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('renders empty state when report has no observations', async () => {
    readReport.mockResolvedValue(makeReport({ observations: [] }));
    renderPage();
    expect(await screen.findByText('Nothing to show')).toBeTruthy();
  });

  it('renders 401/403 session/forbidden state via transport error', async () => {
    readReport.mockRejectedValue(new TransportError('session-expired', { correlationId: 'c5', code: 'UNAUTH', retryAfterSeconds: undefined }));
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toContain('Sign in');
  });

  it('localizes to Arabic', async () => {
    renderPage({ locale: 'ar' });
    expect(await screen.findByText('إدخال نتائج المختبر والتحقق منها')).toBeTruthy();
  });
});

describe('LAB-02 result-entry page (API-connected) edge cases', () => {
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

  it('verify with unknown verifier still calls API and shows status', async () => {
    verifyReport.mockResolvedValue(makeReport({ state: 'final', version: 3, verifier: 'backend-user' }));
    renderPage({ currentUser: '' });
    await screen.findByText('Laboratory result entry and verification');
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    await waitFor(() => expect(verifyReport).toHaveBeenCalled());
    expect((await screen.findByTestId('result-status')).textContent).toContain('Verified');
  });

  it('falls back to empty report id when route has no id param', async () => {
    readReport.mockRejectedValueOnce(new TransportError('not-found', { correlationId: 'c6', code: 'NOT_FOUND', retryAfterSeconds: undefined }));
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <RouterProvider initialPath="/lab/results/entry" patterns={['/lab/results/entry']}>
            <ResultEntryPage />
          </RouterProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(readReport).toHaveBeenCalledWith('', expect.any(String));
  });

  it('handles non-TransportError failures as server errors', async () => {
    enterResults.mockRejectedValue(new Error('network down'));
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
    // clear drafts to cover empty-draft fallback to original row values
    fireEvent.change(screen.getByLabelText('Result value for NOTE'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Result value for CODED'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    await waitFor(() => expect(enterResults).toHaveBeenCalledTimes(1));
    const firstBody = enterResults.mock.calls[0]?.[1] as {
      observations: { code: string; presence: string; textValue: string | null; codedValue: string | null }[];
    };
    expect(firstBody.observations.find((o) => o.code === 'NOTE')?.textValue).toBe('hello');
    expect(firstBody.observations.find((o) => o.code === 'CODED')?.codedValue).toBe('POS');

    // set non-empty drafts to cover typed-value path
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
});
