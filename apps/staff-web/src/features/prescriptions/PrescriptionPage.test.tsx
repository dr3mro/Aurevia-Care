import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { prescriptionText } from './messages';
import { PrescriptionPage } from './PrescriptionPage';
import type { PrescriptionView } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function wrap(ui: ReactElement, organizationId = 'org-a', locale: Locale = 'en', path = '/pharmacy/prescriptions/rx-1') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={['/pharmacy/prescriptions/:id']} initialPath={path}>
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = `corr-${kind}`) {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

function prescriptionView(overrides: Partial<NonNullable<PrescriptionView['prescription']>> = {}, events: NonNullable<PrescriptionView['events']> = []): PrescriptionView {
  return {
    prescription: {
      id: 'rx-1',
      version: 1,
      patientId: 'p1',
      medication: 'amox',
      prescriberSubject: 'dr-1',
      state: 'draft',
      submissionId: 'sub-1',
      retryAllowed: false,
      ...overrides,
    },
    events,
  };
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('PrescriptionPage states', () => {
  it('shows loading then ready', async () => {
    const pending = deferred<PrescriptionView>();
    sendMock.mockReturnValueOnce(pending.promise);
    wrap(<PrescriptionPage />);
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
    pending.resolve(prescriptionView());
    expect(await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') })).toBeTruthy();
    expect(screen.getByText(prescriptionText('en', 'noEvents'))).toBeTruthy();
  });

  it('shows empty state when no prescription', async () => {
    sendMock.mockResolvedValueOnce({ prescription: undefined, events: [] });
    wrap(<PrescriptionPage />);
    expect(await screen.findByRole('heading', { name: stateViewText('en', 'empty') })).toBeTruthy();
  });

  it('shows error with correlation id and retry', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-1'));
    wrap(<PrescriptionPage />);
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-1')).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'retry') })).toBeTruthy();
  });

  it('shows forbidden state for 403', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));
    wrap(<PrescriptionPage />);
    expect(await screen.findByText(stateViewText('en', 'forbidden'))).toBeTruthy();
  });

  it('shows session-expired state for 401', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));
    wrap(<PrescriptionPage />);
    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
  });

  it('shows timeout error state', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('timeout', 'corr-t'));
    wrap(<PrescriptionPage />);
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-t')).toBeTruthy();
  });

  it('shows offline error state', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('offline', 'corr-off'));
    wrap(<PrescriptionPage />);
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-off')).toBeTruthy();
  });
});

describe('PrescriptionPage actions', () => {
  it('renders in Arabic and keeps no blind resend for ambiguous transmission', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'ambiguous', retryAllowed: false, submissionId: 'sub-1' }, [{ id: 'e1', eventType: 'submitted', occurredAt: '2026-01-01T00:00:00Z' }]));
    wrap(<PrescriptionPage />, 'org-a', 'ar');
    expect(await screen.findByRole('heading', { level: 2, name: prescriptionText('ar', 'prescriptions') })).toBeTruthy();
    expect(screen.getByText(prescriptionText('ar', 'ambiguousNotice'))).toBeTruthy();
    expect(screen.getByText(prescriptionText('ar', 'noBlindResend'))).toBeTruthy();
    expect(screen.getByRole('button', { name: prescriptionText('ar', 'verifyAction') })).toBeTruthy();
    const retry = screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('ar', 'retryAction') });
    expect(retry.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('ar', 'transmitAction') }).disabled).toBe(true);
    expect(screen.getByText('submitted')).toBeTruthy();
  });

  it('enables retry only when verified absent and retryAllowed', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1' }));
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });
    const retry = () => screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') });
    // default partnerStatus is unknown and not verified => disabled
    expect(retry().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'present' } });
    expect(retry().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    // selected absent but not verified yet => still disabled
    expect(retry().disabled).toBe(true);
    sendMock.mockResolvedValueOnce({ ...prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1', version: 2 }).prescription });
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1', version: 2 }));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });
    expect(retry().disabled).toBe(false);
  });

  it('verifies partner status and retries when absent', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1', version: 2 }));
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'present' } });
    const presentVerifyCalls = sendMock.mock.calls.length;
    sendMock.mockResolvedValueOnce({ id: 'rx-1', state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBe(presentVerifyCalls + 2));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') }).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    sendMock.mockResolvedValueOnce({ ...prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1', version: 3 }).prescription });
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'ambiguous', retryAllowed: true, submissionId: 'sub-1', version: 3 }));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') }).disabled).toBe(false));

    const retryCalls = sendMock.mock.calls.length;
    sendMock.mockResolvedValueOnce({ id: 'rx-1', state: 'submitted', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', state: 'submitted', submissionId: 'sub-1', retryAllowed: false }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'retryAction') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBe(retryCalls + 2));
    await screen.findByText(/submitted/);
  });

});

describe('PrescriptionPage actions (2)', () => {
  it('attests, transmits and prints', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'draft', submissionId: null, version: 1 }));
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: 'ok' } });
    sendMock.mockResolvedValueOnce({ ...prescriptionView({ state: 'attested', version: 2 }).prescription });
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'attested', version: 2 }));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/attested/);

    sendMock.mockResolvedValueOnce({ ...prescriptionView({ state: 'submitted', version: 3, submissionId: 'sub-1' }).prescription });
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'submitted', version: 3, submissionId: 'sub-1' }));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    await screen.findByText(/submitted/);

    sendMock.mockResolvedValueOnce({ prescriptionId: 'rx-1', channel: 'printable' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'printAction') }));
    expect(await screen.findByTestId('printable-ready')).toBeTruthy();
  });

  it('handles precondition-required conflict on transmit', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'attested', version: 2, submissionId: 'sub-1' }));
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: 'my note' } });
    sendMock.mockRejectedValueOnce(transportFailure('precondition-required', 'corr-p'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'attestNote')).value).toBe('my note');
  });

  it('keeps typed work on stale version conflict and offers compare/reload/copy', async () => {
    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'attested', version: 2, submissionId: 'sub-1' }));
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: 'my note' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));

    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'attestNote')).value).toBe('my note');

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'compare') }));
    expect(screen.getByTestId('compare-panel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'close') }));

    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') }));
    expect(await screen.findByTestId('copied-draft')).toBeTruthy();

    sendMock.mockResolvedValueOnce(prescriptionView({ state: 'attested', version: 3, submissionId: 'sub-1' }));
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'reload') }));
    await screen.findByText(prescriptionText('en', 'reloadNotice'));
    // typed work preserved
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'attestNote')).value).toBe('my note');
  });

});

describe('PrescriptionPage actions (3)', () => {
  it('clears data on tenant switch', async () => {
    sendMock.mockResolvedValue(prescriptionView({ state: 'draft', version: 1 }));
    const { rerender } = wrap(<PrescriptionPage />, 'org-a');
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });
    // switch tenant
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-b' }}>
            <RouterProvider patterns={['/pharmacy/prescriptions/:id']} initialPath="/pharmacy/prescriptions/rx-1">
              <PrescriptionPage />
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    // after switch, a new load happens; we resolve it
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });
    // at least the send was called again for org-b
    const calls = sendMock.mock.calls.map((c) => c[0].headers['X-Active-Organization']);
    expect(calls).toContain('org-b');
  });

  it('handles missing route id param', async () => {
    sendMock.mockResolvedValueOnce({ prescription: undefined, events: [] });
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-a' }}>
            <RouterProvider patterns={['/pharmacy/prescriptions/:id?']} initialPath="/pharmacy/prescriptions">
              <PrescriptionPage />
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('heading', { name: stateViewText('en', 'empty') })).toBeTruthy();
  });

  it('covers nullish version/event fallbacks on reload and actions', async () => {
    sendMock.mockResolvedValueOnce({
      prescription: { id: 'rx-1', version: undefined, patientId: 'p1', medication: 'amox', prescriberSubject: 'dr-1', state: undefined, submissionId: 'sub-1', retryAllowed: false },
      events: undefined,
    });
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    // attest returns no version, reload returns no prescription/events
    sendMock.mockResolvedValueOnce({ id: 'rx-1', state: 'attested', submissionId: 'sub-1' });
    sendMock.mockResolvedValueOnce({ prescription: undefined, events: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    // transmit returns no version
    sendMock.mockResolvedValueOnce({ id: 'rx-1', state: 'submitted', submissionId: 'sub-1' });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'submitted', submissionId: 'sub-1' }, events: [] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'transmitChannel')), { target: { value: 'printable' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    await screen.findByText(/submitted/);
  });

});

describe('PrescriptionPage actions (4)', () => {
  it('covers command errors, missing submission guards, and nullish display branches', async () => {
    // ambiguous with missing submissionId, missing version/state, events with missing fields
    sendMock.mockResolvedValueOnce({
      prescription: { id: 'rx-1', version: undefined, patientId: 'p1', medication: 'amox', prescriberSubject: 'dr-1', state: 'ambiguous', submissionId: undefined, retryAllowed: true },
      events: [{ id: undefined, eventType: undefined, occurredAt: undefined }],
    });
    wrap(<PrescriptionPage />);
    await screen.findByRole('heading', { level: 2, name: prescriptionText('en', 'prescriptions') });

    // verify click with missing submissionId hits guard (no API call)
    const before = sendMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    const retry = screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') });
    expect(retry.disabled).toBe(true);
    fireEvent.click(retry);
    expect(sendMock.mock.calls.length).toBe(before);

    // command error (non-TransportError) shows CommandError with kind fallback
    sendMock.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    expect(await screen.findByTestId('command-error')).toBeTruthy();
    expect(screen.getByTestId('command-error').textContent).toContain('server');

    // attest with empty note sends null note (covers ternary)
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 1, state: 'attested', submissionId: null });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 1, state: 'attested', submissionId: null }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/attested/);

    // print returns printable with no channel
    sendMock.mockResolvedValueOnce({ prescriptionId: 'rx-1', channel: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'printAction') }));
    expect(await screen.findByTestId('printable-ready')).toBeTruthy();
  });
});
