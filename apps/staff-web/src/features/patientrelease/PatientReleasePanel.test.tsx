import type { ReactElement } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import type { PatientRelease, ReleaseEvent } from './domain';
import type { PatientReleaseApi } from './PatientReleasePanel';
import { PatientReleasePanel } from './PatientReleasePanel';

function wrap(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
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
    action: 'AUTHORIZED',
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
  issuingOrganizationId: 'org-issuer',
  now: () => Date.parse('2026-02-01T00:00:00Z'),
  generateIdempotencyKey: () => 'idem-fixed',
};

beforeEach(() => {
  // Ensure clipboard exists for copy tests.
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PatientReleasePanel', () => {
  it('shows loading then loads an existing release by id', async () => {
    const api = makeApi({
      getRelease: vi.fn().mockResolvedValue(makeRelease()),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent()]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    expect(screen.getByText(/Loading/i)).toBeTruthy();
    expect(await screen.findByTestId('current-release')).toBeTruthy();
    expect(screen.getByText(/Authorized/)).toBeTruthy();
    expect(screen.getByTestId('release-history')).toBeTruthy();
    expect(api.getRelease).toHaveBeenCalledWith('rel-1', 'org-1');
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

  it('authorizes a timed release with effectiveFrom', async () => {
    const created = makeRelease({ kind: 'TIMED', effectiveFrom: '2026-06-01T00:00:00Z' });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    expect(api.authorizeRelease).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'TIMED', effectiveFrom: '2026-06-01T00:00:00Z' }),
      'org-1',
      'idem-fixed',
    );
  });

  it('shows validation error for timed release missing effectiveFrom and keeps input', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByTestId('authorize-error')).toBeTruthy();
    expect(screen.getByTestId('authorize-error').textContent).toContain('effective');
    // typed selection preserved
    expect(screen.getByLabelText<HTMLSelectElement>(/Release timing/i).value).toBe('TIMED');
    expect(api.authorizeRelease).not.toHaveBeenCalled();
  });

  it('authorizes a held release with reason and review date', async () => {
    const created = makeRelease({ kind: 'HOLD', state: 'HELD', holdReason: 'Review', holdExpiresAt: '2026-06-01T00:00:00Z' });
    const api = makeApi({
      authorizeRelease: vi.fn().mockResolvedValue(created),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'HOLD' } });
    fireEvent.change(screen.getByLabelText(/Hold reason/i), { target: { value: 'Review' } });
    fireEvent.change(screen.getByLabelText(/Hold review date/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    expect(api.authorizeRelease).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'HOLD', holdReason: 'Review', holdExpiresAt: '2026-06-01T00:00:00Z' }),
      'org-1',
      'idem-fixed',
    );
  });

  it('shows validation errors for hold missing reason and review date and keeps input', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'HOLD' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('why this release is on hold');

    fireEvent.change(screen.getByLabelText(/Hold reason/i), { target: { value: 'Need review' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect((await screen.findByTestId('authorize-error')).textContent).toContain('review date');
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
    const { unmount: u1 } = wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'HELD', kind: 'HOLD', holdReason: 'r', holdExpiresAt: '2026-02-01T00:00:00Z' })} initialHistory={[]} releaseApi={liftApi} />);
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

  it('lifts a hold with note and If-Match version', async () => {
    const held = makeRelease({ state: 'HELD', kind: 'HOLD', version: 2, holdReason: 'wait', holdExpiresAt: '2026-06-01' });
    const lifted = makeRelease({ state: 'AUTHORIZED', kind: 'HOLD', version: 3 });
    const api = makeApi({
      liftReleaseHold: vi.fn().mockResolvedValue(lifted),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ action: 'LIFT_HOLD', fromState: 'HELD', toState: 'AUTHORIZED' })]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={held} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Review note/i), { target: { value: 'Clinician reviewed' } });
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

  it('withdraws a release with reason and If-Match', async () => {
    const rel = makeRelease({ state: 'AUTHORIZED', version: 5 });
    const withdrawn = makeRelease({ state: 'WITHDRAWN', version: 6 });
    const api = makeApi({ withdrawRelease: vi.fn().mockResolvedValue(withdrawn), getReleaseHistory: vi.fn().mockResolvedValue([]) });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Wrong patient' } });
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

  it('corrects a release, switches to new release and reloads history', async () => {
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const corrected = makeRelease({ id: 'rel-2', state: 'AUTHORIZED', version: 1, supersedesId: 'rel-1' });
    const api = makeApi({
      correctRelease: vi.fn().mockResolvedValue(corrected),
      getReleaseHistory: vi.fn().mockResolvedValue([makeEvent({ id: 'ev-new', releaseId: 'rel-2', action: 'CORRECTED' })]),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Corrected revision ID/i), { target: { value: 'rev-2' } });
    fireEvent.change(screen.getByLabelText(/Corrected revision version/i), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Correction reason/i), { target: { value: 'Fixed values' } });
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    await waitFor(() => expect(api.correctRelease).toHaveBeenCalled());
    expect(api.correctRelease).toHaveBeenCalledWith('rel-1', 2, { correctedRevisionId: 'rev-2', correctedRevisionVersion: 3, reason: 'Fixed values' }, { organizationId: 'org-1', idempotencyKey: 'idem-fixed' });
    // switched to new release
    expect(await screen.findByText(/rel-2/)).toBeTruthy();
    expect(api.getReleaseHistory).toHaveBeenCalledWith('rel-2', 'org-1');
    expect(screen.getByTestId('release-status').textContent).toContain('Correction recorded');
  });

  it('shows correct validation errors for missing fields', async () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Record correction/i }));
    expect((await screen.findByTestId('correct-error')).textContent).toContain('corrected revision identifier');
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
    // typed work preserved
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('My reason');
  });

  it('conflict compare/copy/reload actions work', async () => {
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
    expect(screen.getByTestId('release-status').textContent).toContain('Server:');

    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect(await screen.findByTestId('copied-draft')).toBeTruthy();
    expect(screen.getByTestId('copied-draft').textContent).toContain('Reason kept');

    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    await waitFor(() => expect(api.getRelease).toHaveBeenCalledWith('rel-1', 'org-1'));
    // form value preserved after reload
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

  it('compare shows local draft when no release was loaded', async () => {
    const api = makeApi({
      authorizeRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Compare/i }));
    const status = screen.getByTestId('release-status').textContent;
    expect(status).toContain('no release loaded');
    expect(status).toContain('kind: IMMEDIATE');
  });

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
    // same logical submission: resubmit without changing draft
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const calls = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0]?.[2]).toBe(calls[1]?.[2]);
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
    // timed field cleared by kind switch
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
    // change draft -> different logical submission
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-02T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    await screen.findByTestId('current-release');
    const calls = (api.authorizeRelease as ReturnType<typeof vi.fn>).mock.calls;
    expect(typeof calls[0]?.[2]).toBe('string');
    expect(calls[1]?.[2]).not.toBe(calls[0]?.[2]);
  });
});

describe('PatientReleasePanel history and edge cases', () => {

  it('shows empty history message', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[]} releaseApi={api} />);
    expect(screen.getByTestId('no-history')).toBeTruthy();
  });

  it('renders history events with reason and from/to states', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[makeEvent({ fromState: 'HELD', toState: 'AUTHORIZED', reason: 'Clinical reason' })]} releaseApi={api} />);
    const row = screen.getByTestId('history-ev-1');
    expect(row.textContent).toContain('HELD');
    expect(row.textContent).toContain('AUTHORIZED');
    expect(screen.getByText(/Clinical reason/)).toBeTruthy();
  });

  it('renders history event with null fromState and null reason', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease()} initialHistory={[makeEvent({ fromState: null, reason: null, action: 'AUTHORIZED' })]} releaseApi={api} />);
    const row = screen.getByTestId('history-ev-1');
    expect(row.textContent).toContain('—');
    expect(row.textContent).not.toContain('Reason:');
  });

  it('shows not visible for held release', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'HELD', kind: 'HOLD' })} initialHistory={[]} releaseApi={api} />);
    expect(screen.getByTestId('release-visibility').textContent).toContain('Not visible');
  });

  it('shows visible now for an authorized effective release', () => {
    const api = makeApi();
    wrap(<PatientReleasePanel {...baseProps} initialRelease={makeRelease({ state: 'AUTHORIZED', kind: 'IMMEDIATE', effectiveFrom: '2026-01-01T00:00:00Z' })} initialHistory={[]} releaseApi={api} />);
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
  it('conflict on authorize keeps form and reload clears conflict when no release exists', async () => {
    const api = makeApi({
      authorizeRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-06-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Authorize release/i }));
    expect(await screen.findByText(/This record changed/i)).toBeTruthy();
    // typed work preserved
    expect(screen.getByLabelText<HTMLInputElement>(/Effective from/i).value).toBe('2026-06-01T00:00:00Z');
    // compare with no release loaded
    fireEvent.click(screen.getByRole('button', { name: /Compare/i }));
    expect(screen.getByTestId('release-status').textContent).toContain('no release loaded');
    // reload with no release id just clears conflict
    fireEvent.click(screen.getByRole('button', { name: /Reload/i }));
    await waitFor(() => expect(screen.queryByText(/changed elsewhere/i)).toBeNull());
    expect(screen.getByLabelText<HTMLInputElement>(/Effective from/i).value).toBe('2026-06-01T00:00:00Z');
  });

  it('copy falls back when clipboard write fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('nope')) },
      configurable: true,
    });
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Keep me' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect(await screen.findByTestId('copied-draft')).toBeTruthy();
    expect(screen.getByTestId('copied-draft').textContent).toContain('Keep me');
  });

  it('copy works when clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const rel = makeRelease({ id: 'rel-1', state: 'AUTHORIZED', version: 2 });
    const api = makeApi({
      withdrawRelease: vi.fn().mockRejectedValue(new TransportError('conflict', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined })),
    });
    wrap(<PatientReleasePanel {...baseProps} initialRelease={rel} releaseApi={api} />);
    fireEvent.change(screen.getByLabelText(/Withdrawal reason/i), { target: { value: 'Still here' } });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw release/i }));
    await screen.findByText(/This record changed/i);
    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    expect((await screen.findByTestId('copied-draft')).textContent).toContain('Still here');
  });

});

describe('PatientReleasePanel lifecycle and defaults', () => {
  it('registers beforeunload when form is dirty and cleans up', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const api = makeApi();
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseApi={api} />);
    // make dirty
    fireEvent.change(screen.getByLabelText(/Release timing/i), { target: { value: 'TIMED' } });
    const addCalls = addSpy.mock.calls.filter((c) => c[0] === 'beforeunload');
    expect(addCalls.length).toBeGreaterThan(0);
    const handler = addCalls[addCalls.length - 1]?.[1] as (e: BeforeUnloadEvent) => void;
    const preventDefault = vi.fn();
    const event = { preventDefault } as unknown as BeforeUnloadEvent;
    handler(event);
    expect(preventDefault).toHaveBeenCalled();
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
    // omit now and generateIdempotencyKey to cover defaults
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
    expect(api.authorizeRelease).toHaveBeenCalled();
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
    // refresh failed: shows error, but typed work preserved
    expect(screen.getByText(/Something went wrong/i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Withdrawal reason/i).value).toBe('Keep');
  });


  it('ignores in-flight load success after unmount', async () => {
    let resolveRelease!: (v: PatientRelease) => void;
    const api = makeApi({
      getRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((r) => { resolveRelease = r; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    unmount();
    resolveRelease(makeRelease());
    await Promise.resolve();
    await Promise.resolve();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('ignores in-flight load error after unmount', async () => {
    let rejectRelease!: (e: unknown) => void;
    const api = makeApi({
      getRelease: vi.fn().mockReturnValue(new Promise<PatientRelease>((_r, rej) => { rejectRelease = rej; })),
      getReleaseHistory: vi.fn().mockResolvedValue([]),
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = wrap(<PatientReleasePanel {...baseProps} releaseId="rel-1" releaseApi={api} />);
    unmount();
    rejectRelease(new TransportError('offline', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    await Promise.resolve();
    await Promise.resolve();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});