import type { ReactElement } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider, useI18n } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import type { PatientRelease, ReleaseEvent } from './domain';
import type { PatientReleaseApi } from './PatientReleasePanel';
import { PatientReleasePanel } from './PatientReleasePanel';

function wrap(ui: ReactElement, initialLocale: 'en' | 'ar' = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={initialLocale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

function LocaleToggleHarness({ children }: { children: ReactElement }) {
  const { locale, setLocale } = useI18n();
  return (
    <div>
      <button type="button" onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}>
        toggle-locale
      </button>
      {children}
    </div>
  );
}

function makeRelease(overrides: Partial<PatientRelease> = {}): PatientRelease {
  return {
    id: 'rel-1',
    organizationId: 'org-1',
    patientId: 'pat-1',
    revisionId: 'rev-1',
    revisionVersion: 2,
    issuingOrganizationId: 'org-issuer',
    policyVersion: 3,
    kind: 'IMMEDIATE',
    state: 'AUTHORIZED',
    effectiveFrom: '2026-01-01T00:00:00Z',
    holdReason: null,
    holdExpiresAt: null,
    reviewedBy: null,
    reviewedAt: null,
    supersedesId: null,
    version: 1,
    createdBy: 'user-1',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeEvent(overrides: Partial<ReleaseEvent> = {}): ReleaseEvent {
  return {
    id: 'ev-1',
    releaseId: 'rel-1',
    action: 'RELEASE_AUTHORIZE',
    fromState: null,
    toState: 'AUTHORIZED',
    reason: null,
    actorId: 'user-1',
    occurredAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeApi(overrides: Partial<PatientReleaseApi> = {}): PatientReleaseApi {
  return {
    authorizeRelease: vi.fn(),
    liftReleaseHold: vi.fn(),
    withdrawRelease: vi.fn(),
    correctRelease: vi.fn(),
    getRelease: vi.fn(),
    getReleaseHistory: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

const baseProps = {
  organizationId: 'org-1',
  patientId: 'pat-1',
  revisionId: 'rev-1',
  revisionVersion: 2,
  policyVersion: 3,
  now: () => Date.parse('2026-02-01T00:00:00Z'),
  generateIdempotencyKey: () => 'idem-fixed',
};

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PatientReleasePanel', () => {
  it('shows loading then loads an existing release by id with AbortSignal', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockResolvedValue(makeRelease()),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent()]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(screen.getByText(/Loading/i)).toBeTruthy();
    expect(await screen.findByTestId('current-release')).toBeTruthy();
    expect(screen.getByTestId('current-release').textContent).toContain('Authorized');
    expect(screen.getByTestId('release-history')).toBeTruthy();
    expect(api.getRelease).toHaveBeenCalledWith('rel-1', 'org-1', expect.any(AbortSignal));
    expect(api.getReleaseHistory).toHaveBeenCalledWith('rel-1', 'org-1', expect.any(AbortSignal));
  });

  it('shows session-expired on load 401', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockRejectedValue(new TransportError('session-expired', { correlationId: 'c1', code: undefined, retryAfterSeconds: undefined })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(/session/i)).toBeTruthy();
  });

  it('shows forbidden on load 403', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockRejectedValue(new TransportError('forbidden', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(await screen.findByText(/do not have access/i)).toBeTruthy();
  });

  it('shows error state on load failure and retries', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockRejectedValueOnce(new TransportError('offline', { correlationId: 'c2', code: undefined, retryAfterSeconds: undefined }))
        .mockResolvedValueOnce(makeRelease()),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByTestId('current-release')).toBeTruthy();
  });

  it('renders empty state with authorize form when no release exists', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    expect(screen.getByText(/No release has been authorized/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Authorize release/i })).toBeTruthy();
    expect(screen.getByTestId('release-separate-decision').textContent).toContain(
      'separate decision from signing and from acknowledging a result',
    );
  });

  it('authorizes an immediate release', async () => {
    const created = makeRelease({ id: 'rel-new', version: 1 });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ releaseId: 'rel-new' })]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByTestId('current-release')).toBeTruthy();
    expect(api.authorizeRelease).toHaveBeenCalledWith(
      {
        revisionId: 'rev-1',
        revisionVersion: 2,
        patientId: 'pat-1',
        policyVersion: 3,
        kind: 'IMMEDIATE',
        effectiveFrom: null,
        holdReason: null,
        holdExpiresAt: null,
      },
      'org-1',
      'idem-fixed',
    );
    expect(screen.getByTestId('release-status').textContent).toContain('Release authorized');
  });

  it('authorizes a timed release with trimmed effectiveFrom', async () => {
    const created = makeRelease({ kind: 'TIMED', effectiveFrom: '2026-06-01T00:00:00Z' });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '  2026-06-01T00:00:00Z  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    expect(api.authorizeRelease).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'TIMED', effectiveFrom: '2026-06-01T00:00:00Z' }),
      'org-1',
      'idem-fixed',
    );
  });

  it('shows validation errors for timed release missing or invalid effectiveFrom', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByTestId('authorize-error')).toBeTruthy();
    expect(screen.getByTestId('authorize-error').textContent).toContain('effective');
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('UTC instant');
    expect(screen.getByLabelText<HTMLSelectElement>(/Release timing/i).value).toBe('TIMED');
    expect(api.authorizeRelease).not.toHaveBeenCalled();
  });

  it('authorizes a held release with trimmed reason and future UTC review instant', async () => {
    const created = makeRelease({ kind: 'HOLD', state: 'HELD', holdReason: 'Review', holdExpiresAt: '2026-06-01T00:00:00Z' });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'HOLD' } });
    fireEvent.change(screen.getByLabelText(/Hold reason/i), { target: { value: '  Review  ' } });
    fireEvent.change(screen.getByLabelText(/Hold review date/i), { target: { value: '  2026-06-01T00:00:00Z  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    expect(api.authorizeRelease).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'HOLD', holdReason: 'Review', holdExpiresAt: '2026-06-01T00:00:00Z' }),
      'org-1',
      'idem-fixed',
    );
  });

  it('shows validation errors for hold missing reason, missing date, and past date', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'HOLD' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('why this release is on hold');

    fireEvent.change(screen.getByLabelText(/Hold reason/i), { target: { value: 'Need review' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('review date');

    fireEvent.change(screen.getByLabelText(/Hold review date/i), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('future');
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Hold reason/i).value).toBe('Need review');
    expect(api.authorizeRelease).not.toHaveBeenCalled();
  });
});

describe('PatientReleasePanel actions', () => {
  it('disables lift/withdraw/correct submit while pending', async () => {
    let resolveLift!: (v: PatientRelease) => void;
    const liftApi = makeApi({
      liftReleaseHold: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveLift = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { unmount: u1 } = wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'HELD', kind: 'HOLD', holdReason: 'r', holdExpiresAt: '2026-06-01T00:00:00Z' })} initialHistory={[]} releaseApi={liftApi} />);
    fireEvent.change(screen.getByLabelText(/Review note/i), { target: { value: 'ok' } });
    fireEvent.click(screen.getByRole('button', { name: /Lift hold/i }));
    const liftSaving = screen.getAllByRole('button', { name: /Saving/i });
    expect(liftSaving.length).toBeGreaterThan(0);
    expect(liftSaving.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    resolveLift(makeRelease({ state: 'AUTHORIZED', kind: 'HOLD', version: 2 }));
    await waitFor(() => expect(screen.getByTestId('release-status').textContent).toContain('Hold lifted'));
    u1();

    let resolveWithdraw!: (v: PatientRelease) => void;
    const wApi = makeApi({
      withdrawRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveWithdraw = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { unmount: u2 } = wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[]} releaseApi={wApi} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    const withdrawSaving = screen.getAllByRole('button', { name: /Saving/i });
    expect(withdrawSaving.length).toBeGreaterThan(0);
    expect(withdrawSaving.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    resolveWithdraw(makeRelease({ state: 'WITHDRAWN', version: 2 }));
    await waitFor(() => expect(screen.getByTestId('release-status').textContent).toContain('Release withdrawn'));
    u2();

    let resolveCorrect!: (v: PatientRelease) => void;
    const cApi = makeApi({
      correctRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveCorrect = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[]} releaseApi={cApi} />);
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText(/Corrected revision version/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Correction reason/i), { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    const correctSaving = screen.getAllByRole('button', { name: /Saving/i });
    expect(correctSaving.length).toBeGreaterThan(0);
    expect(correctSaving.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    resolveCorrect(makeRelease({ id: 'rel-2', version: 1, state: 'AUTHORIZED' }));
    await waitFor(() => expect(screen.getByTestId('release-status').textContent).toContain('Correction recorded'));
  });

  it('blocks synchronous double-submit and overlapping mutation calls via ref guard', async () => {
    let resolveAuth!: (v: PatientRelease) => void;
    const api = makeApi({
      authorizeRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveAuth = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    const form = screen.getByRole('form', { name: /Patient release decision/i });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.authorizeRelease).toHaveBeenCalledTimes(1);
    resolveAuth(makeRelease());
    await screen.findByTestId('current-release');
  });

  it('disables authorize submit while pending', async () => {
    let resolve!: (v: PatientRelease) => void;
    const pending = new Promise<PatientRelease>((r) => { resolve = r; });
    const api = makeApi({ authorizeRelease: vi.fn().mockReturnValue(pending), getReleaseHistory: vi.fn().mockResolvedValue([]) });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Saving/i }).disabled).toBe(true);
    resolve(makeRelease());
    await screen.findByTestId('current-release');
  });

  it('lifts a hold with trimmed note and If-Match version', async () => {
    const held = makeRelease({ state: 'HELD', kind: 'HOLD', version: 2, holdReason: 'wait', holdExpiresAt: '2026-06-01T00:00:00Z' });
    const lifted = makeRelease({ state: 'AUTHORIZED', kind: 'HOLD', version: 3 });
    const api = makeApi({
      liftReleaseHold: vi.fn().mockResolvedValue(lifted),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ action: 'RELEASE_LIFT_HOLD', fromState: 'HELD', toState: 'AUTHORIZED' })]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={held} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Review note/i), { target: { value: '  Clinician reviewed  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Lift hold/i }));
    await waitFor(() => expect(api.liftReleaseHold).toHaveBeenCalled());
    expect(api.liftReleaseHold).toHaveBeenCalledWith('rel-1', 2, { note: 'Clinician reviewed' }, { organizationId: 'org-1', idempotencyKey: 'idem-fixed' });
    expect(screen.getByTestId('release-status').textContent).toContain('Hold lifted');
  });

  it('shows lift validation error when note missing', async () => {
    const held = makeRelease({ state: 'HELD', kind: 'HOLD' });
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={held} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Lift hold/i }));
    expect((await screen.findByTestId('lift-error')).textContent).toContain('review note');
    expect(api.liftReleaseHold).not.toHaveBeenCalled();
  });

  it('withdraws a release with trimmed reason and If-Match', async () => {
    const rel = makeRelease({ state: 'AUTHORIZED', version: 5 });
    const withdrawn = makeRelease({ state: 'WITHDRAWN', version: 6 });
    const api = makeApi({ withdrawRelease: vi.fn().mockResolvedValue(withdrawn), getReleaseHistory: vi.fn().mockResolvedValue([]) });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: '  Wrong patient  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await waitFor(() => expect(api.withdrawRelease).toHaveBeenCalled());
    expect(api.withdrawRelease).toHaveBeenCalledWith('rel-1', 5, { reason: 'Wrong patient' }, { organizationId: 'org-1', idempotencyKey: 'idem-fixed' });
    expect(screen.getByTestId('release-status').textContent).toContain('withdrawn');
  });

  it('shows withdraw validation error when reason missing', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    expect((await screen.findByTestId('withdraw-error')).textContent).toContain('why this release is being withdrawn');
    expect(api.withdrawRelease).not.toHaveBeenCalled();
  });

  it('corrects a release, trims inputs, switches to new release and reloads history', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const corrected = makeRelease({ id: 'rel-2', state: 'AUTHORIZED', version: 1, supersedesId: 'rel-1' });
    const api = makeApi({
      correctRelease: vi.fn().mockResolvedValue(corrected),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ id: 'ev-new', releaseId: 'rel-2', action: 'RELEASE_CORRECT' })]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: '  rev-2  ' } });
    fireEvent.change(screen.getByLabelText(/Corrected revision version/i), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Correction reason/i), { target: { value: '  Fixed values  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    await waitFor(() => expect(api.correctRelease).toHaveBeenCalled());
    expect(api.correctRelease).toHaveBeenCalledWith(
      'rel-1',
      2,
      { correctedRevisionId: 'rev-2', correctedRevisionVersion: 3, reason: 'Fixed values' },
      { organizationId: 'org-1', idempotencyKey: 'idem-fixed' },
    );
    expect(await screen.findByText(/rel-2/)).toBeTruthy();
    expect(api.getReleaseHistory).toHaveBeenCalledWith('rel-2', 'org-1', expect.any(AbortSignal));
    expect(screen.getByTestId('release-status').textContent).toContain('Correction recorded');
  });

  it('shows correct validation errors for missing, invalid, and same revision ID', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ revisionId: 'rev-1' })} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    expect((await screen.findByTestId('correct-error')).textContent).toContain('corrected revision identifier');
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: 'rev-1' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    expect((await screen.findByTestId('correct-error')).textContent).toContain('differ from the current revision');
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: 'rev-2' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    expect((await screen.findByTestId('correct-error')).textContent).toContain('positive number');
    fireEvent.change(screen.getByLabelText(/Corrected revision version/i), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    expect((await screen.findByTestId('correct-error')).textContent).toContain('why this release is being corrected');
    expect(api.correctRelease).not.toHaveBeenCalled();
  });
});

describe('PatientReleasePanel action conflicts and error mapping', () => {
  it('shows conflict state on stale version (409/412) and preserves typed drafts', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: 'c9', code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'My reason' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    expect(await screen.findByText(/This record changed/i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('My reason');
  });

  it('treats HTTP 428 precondition-required as conflict and preserves typed drafts', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('precondition-required', { correlationId: 'c428', code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Precondition draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    expect(await screen.findByText(/This record changed/i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('Precondition draft');
    expect(screen.queryByText(/Something went wrong/i)).toBeNull();
  });

  it('conflict compare/copy/reload actions work with localized output', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const reloaded = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 3 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
      getRelease: vi.fn().mockResolvedValue(reloaded),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Reason kept' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);

    fireEvent.click(screen.getByRole('button', { name: /Compare/i }));
    const statusText = screen.getByTestId('release-status').textContent;
    expect(statusText).toContain('Server: State: Authorized, Kind: Immediate, v2');
    expect(statusText).toContain('Withdrawal reason (required): Reason kept');

    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect(await screen.findByTestId('copied-draft')).toBeTruthy();
    expect(screen.getByTestId('copied-draft').textContent).toContain('Reason kept');

    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    await waitFor(() => expect(api.getRelease).toHaveBeenCalledWith('rel-1', 'org-1', expect.any(AbortSignal)));
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('Reason kept');
  });

  it('maps 401 action error to session expired', async () => {
    const api = makeApi({ authorizeRelease: vi.fn().mockRejectedValue(new TransportError('session-expired', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })) });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/Sign in again/i)).toBeTruthy();
  });

  it('maps 403 action error to forbidden', async () => {
    const api = makeApi({ authorizeRelease: vi.fn().mockRejectedValue(new TransportError('forbidden', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })) });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/do not have access/i)).toBeTruthy();
  });

  it('maps 404/429/offline/timeout/server action errors to error state', async () => {
    const kinds = ['not-found', 'rate-limited', 'offline', 'timeout', 'server'] as const;
    for (const kind of kinds) {
      const api = makeApi({ authorizeRelease: vi.fn().mockRejectedValue(new TransportError(kind, { correlationId: 'cid', code: undefined, retryAfterSeconds: undefined })) });
      const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
      fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
      expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
      unmount();
    }
  });

  it('ignores unknown release kind values from the select', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'BOGUS' } });
    expect(screen.queryByLabelText(/Effective from/i)).toBeNull();
    expect(screen.queryByLabelText(/Hold reason/i)).toBeNull();
  });

  it('compare shows localized empty server text and draft when no release was loaded', async () => {
    const api = makeApi({
      authorizeRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Compare/i }));
    const status = screen.getByTestId('release-status').textContent;
    expect(status).toContain('No release loaded');
    expect(status).toContain('Release timing: Immediate');
  });

});

describe('PatientReleasePanel idempotency and kind switching', () => {
  it('reuses idempotency key for the same logical submission after ambiguous failure', async () => {
    let seq = 0;
    const gen = vi.fn(() => { seq += 1; return `idem-${seq}`; });
    const api = makeApi({
      authorizeRelease: vi.fn()
        .mockRejectedValueOnce(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockResolvedValueOnce(makeRelease({ id: 'rel-new', version: 1 })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} generateIdempotencyKey={gen} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const calls = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0]?.[2]).toBe(calls[1]?.[2]);
  });

  it('scopes idempotency keys per action across simultaneous withdraw and correct forms', async () => {
    let seq = 0;
    const gen = vi.fn(() => { seq += 1; return `idem-${seq}`; });
    const api = makeApi({
      withdrawRelease: vi.fn()
        .mockRejectedValueOnce(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockResolvedValueOnce(makeRelease({ state: 'WITHDRAWN', version: 2 })),
      correctRelease: vi.fn().mockResolvedValue(makeRelease({ id: 'rel-2', supersedesId: 'rel-1' })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} generateIdempotencyKey={gen} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Keep key' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    // Editing the correction form must not rotate the withdraw key.
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText(/Corrected revision version/i), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Correction reason/i), { target: { value: 'Other action' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await waitFor(() => expect(api.withdrawRelease).toHaveBeenCalledTimes(2));
    const withdrawCalls = (api.withdrawRelease as ReturnType<typeof vi.fn>).mock.calls as [string, number, object, { idempotencyKey: string }][];
    expect(withdrawCalls[0]?.[3].idempotencyKey).toBe(withdrawCalls[1]?.[3].idempotencyKey);
  });

  it('clears stale kind fields when switching kind and sends only kind-relevant body', async () => {
    let seq = 0;
    const gen = vi.fn(() => { seq += 1; return `idem-${seq}`; });
    const created = makeRelease({ id: 'rel-hold', kind: 'HOLD', state: 'HELD', holdReason: 'Needs review', holdExpiresAt: '2026-07-01T00:00:00Z' });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} generateIdempotencyKey={gen} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'HOLD' } });
    expect(screen.queryByLabelText(/Effective from/i)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Hold reason/i), { target: { value: 'Needs review' } });
    fireEvent.change(screen.getByLabelText(/Hold review date/i), { target: { value: '2026-07-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const body = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body.kind).toBe('HOLD');
    expect(body.effectiveFrom).toBeNull();
    expect(body.holdReason).toBe('Needs review');
    expect(body.holdExpiresAt).toBe('2026-07-01T00:00:00Z');
  });

  it('generates a new idempotency key after draft changes make a different submission', async () => {
    let seq = 0;
    const gen = vi.fn(() => { seq += 1; return `idem-${seq}`; });
    const api = makeApi({
      authorizeRelease: vi.fn()
        .mockRejectedValueOnce(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockResolvedValueOnce(makeRelease({ id: 'rel-timed', kind: 'TIMED', state: 'AUTHORIZED', effectiveFrom: '2026-06-02T00:00:00Z' })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} generateIdempotencyKey={gen} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-02T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const calls = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls;
    expect(typeof calls[0]?.[2]).toBe('string');
    expect(calls[1]?.[2]).not.toBe(calls[0]?.[2]);
  });
});

describe('PatientReleasePanel details, history, i18n, and BiDi', () => {
  it('renders full XCH-06/PAT-02 metadata including hold, review, and supersedes fields', () => {
    const rel = makeRelease({
      kind: 'HOLD',
      state: 'HELD',
      revisionId: 'rev-7',
      revisionVersion: 4,
      policyVersion: 5,
      issuingOrganizationId: 'org-lab',
      effectiveFrom: '2026-03-01T00:00:00Z',
      holdReason: 'Clinician review needed',
      holdExpiresAt: '2026-06-01T00:00:00Z',
      reviewedBy: 'doc-9',
      reviewedAt: '2026-02-15T10:00:00Z',
      supersedesId: 'rel-0',
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} initialHistory={[]} releaseApi={makeApi()} />);
    const details = screen.getByTestId('current-release').textContent;
    expect(details).toContain('rev-7');
    expect(details).toContain('v4');
    expect(details).toContain('v5');
    expect(details).toContain('org-lab');
    expect(details).toContain('Clinician review needed');
    expect(details).toContain('doc-9');
    expect(details).toContain('rel-0');
  });

  it('renders Arabic labels and does not refetch on locale toggle', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockResolvedValue(makeRelease({ holdReason: 'مراجعة سريرية' })),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ reason: 'سبب عربي' })]),
    });
    wrap(
      <LocaleToggleHarness>
        <PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />
      </LocaleToggleHarness>,
      'en',
    );
    await screen.findByTestId('current-release');
    expect(screen.getByTestId('release-status').textContent).toBe('Release loaded.');
    expect(api.getRelease).toHaveBeenCalledTimes(1);
    expect(api.getReleaseHistory).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'toggle-locale' }));
    expect(screen.getByRole('heading', { name: 'قرار إتاحة التقرير للمريض' })).toBeTruthy();
    expect(screen.getByTestId('release-status').textContent).toBe('تم تحميل الإتاحة.');
    expect(screen.getByTestId('history-ev-1').textContent).toContain('اعتماد الإتاحة');
    expect(api.getRelease).toHaveBeenCalledTimes(1);
    expect(api.getReleaseHistory).toHaveBeenCalledTimes(1);
  });

  it('uses unique DOM IDs when multiple panels are mounted together', () => {
    const api = makeApi();
    const { container } = wrap(
      <div>
        <PatientReleasePanel {...baseProps} releaseId={undefined} initialRelease={makeRelease({ id: 'rel-a', state: 'HELD' })} releaseApi={api} />
        <PatientReleasePanel {...baseProps} revisionId="rev-2" releaseId={undefined} initialRelease={makeRelease({ id: 'rel-b', state: 'AUTHORIZED' })} releaseApi={api} />
      </div>,
    );
    const ids = [...container.querySelectorAll('input, select, textarea')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(2);
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows empty history message', () => {
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[]} releaseApi={makeApi()} />);
    expect(screen.getByTestId('no-history')).toBeTruthy();
  });

  it('renders localized history events with reason and from/to states', () => {
    wrap(
      <PatientReleasePanel
        {...baseProps}
        initialRelease={makeRelease()}
        initialHistory={[makeEvent({ action: 'RELEASE_LIFT_HOLD', fromState: 'HELD', toState: 'AUTHORIZED', reason: 'Clinical reason' })]}
        releaseApi={makeApi()}
      />,
    );
    const row = screen.getByTestId('history-ev-1');
    expect(row.textContent).toContain('Hold lifted');
    expect(row.textContent).toContain('Held');
    expect(row.textContent).toContain('Authorized');
    expect(screen.getByText(/Clinical reason/)).toBeTruthy();
  });

  it('renders history event with null fromState and null reason', () => {
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[makeEvent({ fromState: null, reason: null, action: 'RELEASE_AUTHORIZE' })]} releaseApi={makeApi()} />);
    const row = screen.getByTestId('history-ev-1');
    expect(row.textContent).toContain('—');
    expect(row.textContent).not.toContain('Reason:');
  });

  it('shows not visible for held release and visible now for authorized effective release', () => {
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'HELD', kind: 'HOLD' })} initialHistory={[]} releaseApi={makeApi()} />);
    expect(screen.getByTestId('release-visibility').textContent).toContain('Not visible');
    unmount();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'AUTHORIZED', kind: 'IMMEDIATE', effectiveFrom: '2026-01-01T00:00:00Z' })} initialHistory={[]} releaseApi={makeApi()} />);
    expect(screen.getByTestId('release-visibility').textContent).toContain('Visible to patient now');
  });

  it('handles non-TransportError failures as server errors', async () => {
    const api = makeApi({ authorizeRelease: vi.fn().mockRejectedValue(new Error('boom')) });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
  });
});

describe('PatientReleasePanel conflict recovery and lifecycle', () => {
  it('clears prior release, drafts, and aborts in-flight requests when scope props change', async () => {
    let capturedSignal: AbortSignal | undefined;
    let resolveFirst!: (v: PatientRelease) => void;
    const api = makeApi({
      getRelease: vi.fn().mockImplementation((_id: string, _org: string, signal?: AbortSignal) => {
        if (capturedSignal === undefined) {
          capturedSignal = signal;
          return new Promise<PatientRelease>((r) => { resolveFirst = r; });
        }
        return Promise.resolve(makeRelease({ id: 'rel-2', organizationId: 'org-2', revisionId: 'rev-2' }));
      }),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { rerender } = wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <PatientReleasePanel {...baseProps} organizationId="org-2" releaseId="rel-2" releaseApi={api} />
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(capturedSignal?.aborted).toBe(true);
    resolveFirst(makeRelease({ id: 'rel-1', organizationId: 'org-1' }));
    expect(await screen.findByText(/rel-2/)).toBeTruthy();
    expect(screen.getByTestId('current-release').textContent).not.toContain('rel-1');
  });

  it('clears loaded release immediately when switching tenant without releaseId', () => {
    const api = makeApi();
    const { rerender } = wrap(
      <PatientReleasePanel {...baseProps} initialRelease={makeRelease({ id: 'rel-org-1' })} releaseApi={api} />,
    );
    expect(screen.getByTestId('current-release').textContent).toContain('rel-org-1');
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <PatientReleasePanel {...baseProps} organizationId="org-2" releaseApi={api} />
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(screen.queryByTestId('current-release')).toBeNull();
    expect(screen.getByText(/No release has been authorized/)).toBeTruthy();
  });

  it('aborts in-flight reload when superseded by another reload and ignores stale response', async () => {
    const signals: AbortSignal[] = [];
    const resolvers: ((v: PatientRelease) => void)[] = [];
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
      getRelease: vi.fn().mockImplementation((_id: string, _org: string, signal?: AbortSignal) => {
        if (signal !== undefined) { signals.push(signal); }
        return new Promise<PatientRelease>((r) => { resolvers.push(r); });
      }),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ id: 'rel-1', version: 2 })} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);

    const reloadBtn = screen.getByRole('button', { name: /Reload/i });
    fireEvent.click(reloadBtn);
    fireEvent.click(reloadBtn);
    expect(signals.length).toBe(2);
    expect(signals[0]?.aborted).toBe(true);
    resolvers[1]?.(makeRelease({ id: 'rel-1', version: 4 }));
    await waitFor(() => expect(screen.getByTestId('current-release').textContent).toContain('v4'));
    resolvers[0]?.(makeRelease({ id: 'rel-1', version: 99 }));
    await Promise.resolve();
    expect(screen.getByTestId('current-release').textContent).not.toContain('v99');
  });

  it('conflict on authorize keeps form and reload clears conflict when no release exists', async () => {
    const api = makeApi({
      authorizeRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/This record changed/i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/Effective from/i).value).toBe('2026-06-01T00:00:00Z');
    fireEvent.click(screen.getByRole('button', { name: /Compare/i }));
    expect(screen.getByTestId('release-status').textContent).toContain('No release loaded');
    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    await waitFor(() => expect(screen.queryByText(/changed elsewhere/i)).toBeNull());
    expect(screen.getByLabelText<HTMLInputElement>(/Effective from/i).value).toBe('2026-06-01T00:00:00Z');
  });

  it('copy falls back when clipboard write fails and when clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('nope')) },
      configurable: true,
    });
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Keep me' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect((await screen.findByTestId('copied-draft')).textContent).toContain('Keep me');
    unmount();

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Still here' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect((await screen.findByTestId('copied-draft')).textContent).toContain('Still here');
  });

});

describe('PatientReleasePanel lifecycle and reload guards', () => {
  it('registers beforeunload with returnValue when dirty and cleans up', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const api = makeApi();
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    const addCalls = addSpy.mock.calls.filter((c) => c[0] === 'beforeunload');
    expect(addCalls.length).toBeGreaterThan(0);
    const handler = addCalls[addCalls.length - 1]?.[1] as (e: BeforeUnloadEvent) => void;
    const preventDefault = vi.fn();
    const event = { preventDefault, returnValue: true } as unknown as BeforeUnloadEvent;
    handler(event);
    expect(preventDefault).toHaveBeenCalled();
    expect(Reflect.get(event, 'returnValue')).toBe('');
    unmount();
    const removeCalls = removeSpy.mock.calls.filter((c) => c[0] === 'beforeunload');
    expect(removeCalls.length).toBeGreaterThan(0);
  });

  it('surfaces history refresh failure after a successful action without losing release', async () => {
    const created = makeRelease({ id: 'rel-new', version: 1 });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockRejectedValue(new TransportError('offline', { correlationId: 'h1', code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByTestId('current-release')).toBeTruthy();
    expect(screen.getByText(/Something went wrong/i)).toBeTruthy();
  });

  it('uses default now and idempotency key when not injected', async () => {
    const created = makeRelease({ id: 'rel-new', version: 1 });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { organizationId, patientId, revisionId, revisionVersion, policyVersion } = baseProps;
    wrap(
      <PatientReleasePanel
        organizationId={organizationId}
        patientId={patientId}
        revisionId={revisionId}
        revisionVersion={revisionVersion}
        policyVersion={policyVersion}
        releaseApi={api}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const call = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[];
    expect(typeof call[2]).toBe('string');
    expect((call[2] as string).length).toBeGreaterThan(0);
  });

  it('session-expired load error can sign in to retry', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockRejectedValueOnce(new TransportError('session-expired', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockResolvedValueOnce(makeRelease()),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(await screen.findByText(/Sign in again/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(await screen.findByTestId('current-release')).toBeTruthy();
  });

  it('shows error when retry after initial load failure also fails', async () => {
    const api = makeApi({
      getRelease: vi.fn()
        .mockRejectedValueOnce(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockRejectedValueOnce(new TransportError('server', { correlationId: 'r2', code: undefined, retryAfterSeconds: undefined })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    expect(api.getRelease).toHaveBeenCalledTimes(2);
  });

  it('refresh failure after conflict reload shows action error but keeps form', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
      getRelease: vi.fn().mockRejectedValue(new TransportError('offline', { correlationId: 'r1', code: undefined, retryAfterSeconds: undefined })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Keep' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    await waitFor(() => expect(api.getRelease).toHaveBeenCalled());
    expect(screen.getByText(/Something went wrong/i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('Keep');
  });

  it('ignores stale reload rejection and unmount settlements during mutation/history refresh', async () => {
    const rejecters: ((e: unknown) => void)[] = [];
    const apiReload = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
      getRelease: vi.fn().mockImplementation(() => new Promise<PatientRelease>((_r, rej) => { rejecters.push(rej); })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { unmount: uReload } = wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ version: 2 })} releaseApi={apiReload} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    const reloadBtn = screen.getByRole('button', { name: /Reload/i });
    fireEvent.click(reloadBtn);
    fireEvent.click(reloadBtn);
    rejecters[0]?.(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    await Promise.resolve();
    rejecters[1]?.(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    expect(await screen.findByText(/Something went wrong/i)).toBeTruthy();
    uReload();

    let rejectAuth!: (e: unknown) => void;
    const apiMut = makeApi({
      authorizeRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((_r, rej) => { rejectAuth = rej; })),
    });
    const { unmount: uMut } = wrap(<PatientReleasePanel {...baseProps} releaseApi={apiMut} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    uMut();
    rejectAuth(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    await Promise.resolve();

    let resolveHist!: (e: ReleaseEvent[]) => void;
    const apiHistOk = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(makeRelease({ id: 'rel-h1' })),
      getReleaseHistory: vi.fn().mockReturnValue(new Promise<ReleaseEvent[]>((r) => { resolveHist = r; })),
    });
    const { unmount: uHistOk } = wrap(<PatientReleasePanel {...baseProps} releaseApi={apiHistOk} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await waitFor(() => expect(apiHistOk.getReleaseHistory).toHaveBeenCalled());
    uHistOk();
    resolveHist([]);
    await Promise.resolve();

    let rejectHist!: (e: unknown) => void;
    const apiHistErr = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(makeRelease({ id: 'rel-h2' })),
      getReleaseHistory: vi.fn().mockReturnValue(new Promise<ReleaseEvent[]>((_r, rej) => { rejectHist = rej; })),
    });
    const { unmount: uHistErr } = wrap(<PatientReleasePanel {...baseProps} releaseApi={apiHistErr} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await waitFor(() => expect(apiHistErr.getReleaseHistory).toHaveBeenCalled());
    uHistErr();
    rejectHist(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    await Promise.resolve();
  });

});

describe('PatientReleasePanel unmount and mutation guards', () => {
  it('aborts and ignores in-flight load success and error after unmount', async () => {
    let signal1: AbortSignal | undefined;
    let resolveRelease!: (v: PatientRelease) => void;
    const api1 = makeApi({
      getRelease: vi.fn().mockImplementation((_id: string, _org: string, signal?: AbortSignal) => {
        signal1 = signal;
        return new Promise<PatientRelease>((r) => { resolveRelease = r; });
      }),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount: u1 } = wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api1} />);
    u1();
    expect(signal1?.aborted).toBe(true);
    resolveRelease(makeRelease());
    await Promise.resolve();
    await Promise.resolve();

    let rejectRelease!: (e: unknown) => void;
    const api2 = makeApi({
      getRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((_r, rej) => { rejectRelease = rej; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const { unmount: u2 } = wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api2} />);
    u2();
    rejectRelease(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    await Promise.resolve();
    await Promise.resolve();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('ignores mutation and reload settlements after unmount and blocks reload during mutation', async () => {
    let resolveAuth!: (v: PatientRelease) => void;
    const api1 = makeApi({
      authorizeRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveAuth = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseApi={api1} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    unmount();
    resolveAuth(makeRelease());
    await Promise.resolve();
    await Promise.resolve();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('ignores reload click while a mutation is in flight', async () => {
    let resolveWithdraw!: (v: PatientRelease) => void;
    const api = makeApi({
      withdrawRelease: vi.fn()
        .mockRejectedValueOnce(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }))
        .mockReturnValueOnce(new Promise<PatientRelease>((r) => { resolveWithdraw = r; })),
      getRelease: vi.fn().mockResolvedValue(makeRelease({ version: 3 })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ version: 2 })} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    expect(api.getRelease).not.toHaveBeenCalled();
    resolveWithdraw(makeRelease({ state: 'WITHDRAWN', version: 3 }));
    await waitFor(() => expect(screen.getByTestId('release-status').textContent).toContain('Release withdrawn'));
  });
});
