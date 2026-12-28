import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { SessionContext } from '../../components/SessionContext';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { UnitsPage } from './UnitsPage';
import { unitsText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const history = { versions: [{ id: 'profile-1', organizationId: 'org-1', unitId: 'unit-1', version: 1, status: 'draft', hours: { zone: 'Africa/Cairo', windows: [{ day: 'MONDAY', start: '09:00', end: '17:00' }] }, responseTargetMinutes: 30, topics: ['appointments'], urgentInstructions: [{ language: 'en', value: 'Call urgent line' }], queueOwner: 'Nurse A', backupCoverage: ['Nurse B'], escalationChannel: 'phone', urgentChannel: 'phone', downtimeChannel: 'sms', createdBy: 'admin-1', approvedBy: null, approvedAt: null, approvalNote: null, effectiveFrom: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }] };
const availability = { open: false, nextHandlingAt: '2026-01-02T09:00:00Z', timeZone: 'Africa/Cairo' };
const snapshot = { organizationId: 'org-1', unitId: 'unit-1', backlog: 5, unassigned: 2, failedNotifications: 1, overdueResponses: 3, generatedAt: '2026-01-01T12:00:00Z' };
function element(ui: ReactElement, organizationId = 'org-1', locale: 'en' | 'ar' = 'en'): ReactElement {
  return <ThemeProvider><I18nProvider initialLocale={locale}><ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider></I18nProvider></ThemeProvider>;
}
function wrap(ui: ReactElement = <UnitsPage unitId="unit-1" />, organizationId = 'org-1', locale: 'en' | 'ar' = 'en') { return render(element(ui, organizationId, locale)); }
function mockLoadSuccess() {
  sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
    const url = descriptor.url;
    if (url.includes('/service-profile/versions')) { return history; }
    if (url.includes('/availability')) { return availability; }
    if (url.includes('/supervisor-snapshot')) { return snapshot; }
    if (url.includes('/approve')) { return { ...history.versions[0], status: 'approved', approvedBy: 'admin-2', approvedAt: '2026-01-01T01:00:00Z', approvalNote: 'ok' }; }
    if (url.includes('/service-profiles')) { return { ...history.versions[0], id: 'profile-2', version: 2 }; }
    throw new Error('unexpected ' + url);
  });
}

describe('UnitsPage commands (MSG-06, WEB-09)', () => {
  beforeEach(() => { sendMock.mockReset(); Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true }); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows conflict on 409/412 and keeps typed draft with copy/reload', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Changed owner' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profiles') && (descriptor as { method: string }).method === 'POST' && !url.includes('/approve')) { throw new TransportError('conflict', { correlationId: 'corr-409', code: 'STALE_VERSION', retryAfterSeconds: undefined }); }
      if (url.includes('/service-profile/versions')) { return history; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'conflict') });
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Changed owner');
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') }));
    await waitFor(() => expect(screen.getByTestId('units-copy-notice')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'reload') }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: stateViewText('en', 'conflict') })).toBeNull());
  });

  it('clears data and reloads on tenant switch', async () => {
    mockLoadSuccess();
    const view = wrap(<UnitsPage unitId="unit-1" />, 'org-1');
    await screen.findByText(unitsText('en', 'versionHistory'));
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, organizationId: 'org-2', backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    view.rerender(element(<UnitsPage unitId="unit-1" />, 'org-2'));
    await screen.findByRole('heading', { name: stateViewText('en', 'empty') });
    const orgs = sendMock.mock.calls.map((c) => (c[0] as { headers: Record<string, string> }).headers['X-Active-Organization']);
    expect(orgs).toContain('org-2');
  });

  it('renders Arabic labels', async () => {
    mockLoadSuccess();
    wrap(<UnitsPage unitId="unit-1" />, 'org-1', 'ar');
    await screen.findByText(unitsText('ar', 'versionHistory'));
    expect(screen.getByRole('heading', { name: unitsText('ar', 'serviceProfile') })).toBeTruthy();
  });

  it('rejects invalid payload as error state', async () => {
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profile/versions')) { return { versions: [{ bad: true }] }; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected');
    });
    wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
  });

  it('handles offline load, retry and command session-expired', async () => {
    sendMock.mockRejectedValue(new TransportError('offline', { correlationId: 'corr-off', code: undefined, retryAfterSeconds: undefined }));
    const first = wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'retry') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(1));
    first.unmount();

    mockLoadSuccess();
    const onSignIn = vi.fn();
    render(
      <SessionContext.Provider value={{ onSessionExpired: () => undefined, onSignIn }}>
        {element(<UnitsPage unitId="unit-2" />, 'org-1', 'en')}
      </SessionContext.Provider>,
    );
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Changed' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profiles') && (descriptor as { method: string }).method === 'POST' && !url.includes('/approve')) { throw new TransportError('session-expired', { correlationId: 'corr-401', code: undefined, retryAfterSeconds: undefined }); }
      if (url.includes('/service-profile/versions')) { return history; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'sessionExpired') });
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Changed');
    fireEvent.click(within(screen.getByTestId('units-command-error')).getByRole('button', { name: stateViewText('en', 'signIn') }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });
});

describe('UnitsPage commands (MSG-06, WEB-09) - errors and empty unit', () => {
  beforeEach(() => { sendMock.mockReset(); Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true }); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows sign-in action on session-expired load error', async () => {
    const onSignIn = vi.fn();
    sendMock.mockRejectedValue(new TransportError('session-expired', { correlationId: 'corr-401', code: undefined, retryAfterSeconds: undefined }));
    render(
      <SessionContext.Provider value={{ onSessionExpired: () => undefined, onSignIn }}>
        {element(<UnitsPage unitId="unit-sess" />, 'org-1', 'en')}
      </SessionContext.Provider>,
    );
    await screen.findByRole('heading', { name: stateViewText('en', 'sessionExpired') });
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'signIn') }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('shows command conflict on empty unit and preserves draft with expectedVersion 0', async () => {
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    wrap(<UnitsPage unitId="unit-empty" />);
    await screen.findByRole('heading', { name: stateViewText('en', 'empty') });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'timeZone')), { target: { value: 'Africa/Cairo' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'windows')), { target: { value: 'MONDAY|09:00|17:00' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'responseTargetMinutes')), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Nurse A' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'escalationChannel')), { target: { value: 'phone' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'urgentChannel')), { target: { value: 'phone' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'downtimeChannel')), { target: { value: 'sms' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'effectiveFrom')), { target: { value: '2026-01-01T00:00:00Z' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profiles') && (descriptor as { method: string }).method === 'POST' && !url.includes('/approve')) {
        expect((descriptor as { body: Record<string, unknown> }).body.expectedVersion).toBe(0);
        throw new TransportError('conflict', { correlationId: 'corr-409-empty', code: 'STALE_VERSION', retryAfterSeconds: undefined });
      }
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'conflict') });
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Nurse A');
  });

  it('shows command forbidden error on empty unit', async () => {
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    wrap(<UnitsPage unitId="unit-empty-403" />);
    await screen.findByRole('heading', { name: stateViewText('en', 'empty') });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'timeZone')), { target: { value: 'Africa/Cairo' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'windows')), { target: { value: 'MONDAY|09:00|17:00' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'responseTargetMinutes')), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Nurse A' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'escalationChannel')), { target: { value: 'phone' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'urgentChannel')), { target: { value: 'phone' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'downtimeChannel')), { target: { value: 'sms' } });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'effectiveFrom')), { target: { value: '2026-01-01T00:00:00Z' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profiles') && (descriptor as { method: string }).method === 'POST' && !url.includes('/approve')) {
        throw new TransportError('forbidden', { correlationId: 'corr-403-empty', code: 'FORBIDDEN', retryAfterSeconds: undefined });
      }
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'forbidden') });
  });
});
