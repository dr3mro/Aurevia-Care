import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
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
function mockLoadEmpty() {
  sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
    const url = descriptor.url;
    if (url.includes('/service-profile/versions')) { return { versions: [] }; }
    if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
    if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
    throw new Error('unexpected ' + url);
  });
}

describe('UnitsPage (MSG-06, WEB-09)', () => {
  beforeEach(() => { sendMock.mockReset(); Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true }); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows loading state', () => {
    sendMock.mockReturnValue(new Promise(() => { /* pending */ }));
    wrap();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
  });

  it('shows empty state when no profile and no availability', async () => {
    mockLoadEmpty();
    wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'empty') });
    expect(screen.getByText(unitsText('en', 'publishDraft'))).toBeTruthy();
  });

  it('renders history, availability and supervisor snapshot', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    expect(screen.getByTestId('units-next-handling').textContent).toContain('2026-01-02T09:00:00Z');
    expect(screen.getByTestId('units-backlog').textContent).toBe('5');
    expect(screen.getByTestId('units-unassigned').textContent).toBe('2');
    expect(screen.getByTestId('units-failed-notifications').textContent).toBe('1');
    expect(screen.getByTestId('units-overdue-responses').textContent).toBe('3');
  });

  it('shows error with correlation id and retry on 500', async () => {
    sendMock.mockRejectedValue(new TransportError('server', { correlationId: 'corr-500', code: undefined, retryAfterSeconds: undefined }));
    wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
    expect(screen.getByText(/corr-500/)).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'retry') })).toBeTruthy();
  });

  it('shows forbidden and session-expired states', async () => {
    sendMock.mockRejectedValue(new TransportError('forbidden', { correlationId: 'corr-403', code: undefined, retryAfterSeconds: undefined }));
    wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'forbidden') });

    sendMock.mockRejectedValue(new TransportError('session-expired', { correlationId: 'corr-401', code: undefined, retryAfterSeconds: undefined }));
    wrap(<UnitsPage unitId="unit-2" />);
    await screen.findByRole('heading', { name: stateViewText('en', 'sessionExpired') });
  });

  it('publishes draft and sends idempotency key', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await waitFor(() => expect(screen.getByTestId('units-status').textContent).toContain(unitsText('en', 'publishSuccess')));
    const publishCall = sendMock.mock.calls.find((c) => ((c[0] as { url: string }).url).includes('/care-units/unit-1/service-profiles') && (c[0] as { method: string }).method === 'POST');
    const descriptor = publishCall?.[0] as { headers: Record<string, string>; body: Record<string, unknown> };
    expect(descriptor.headers['Idempotency-Key']).toBeTruthy();
    expect(descriptor.body.windows).toEqual(['MONDAY|09:00|17:00']);
  });

  it('approves draft with note and If-Match', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'approveNote')), { target: { value: 'Looks good' } });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'approve') }));
    await waitFor(() => expect(screen.getByTestId('units-status').textContent).toContain(unitsText('en', 'approveSuccess')));
    const approveCall = sendMock.mock.calls.find((c) => ((c[0] as { url: string }).url).includes('/approve'));
    const descriptor = approveCall?.[0] as { url: string; headers: Record<string, string> };
    expect(descriptor.url).toContain('/api/v1/care-units/unit-1/service-profiles/profile-1/approve?note=Looks%20good');
    expect(descriptor.headers['If-Match']).toBe('1');
    expect(descriptor.headers['Idempotency-Key']).toBeTruthy();
  });

  it('blocks approve without note', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'approve') }));
    expect(screen.getByText(unitsText('en', 'missingApprovalNote'))).toBeTruthy();
    const approveCall = sendMock.mock.calls.find((c) => ((c[0] as { url: string }).url).includes('/approve'));
    expect(approveCall).toBeUndefined();
  });

  it('shows timeout command error and keeps typed draft', async () => {
    mockLoadSuccess();
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')), { target: { value: 'Nurse Changed' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profiles') && (descriptor as { method: string }).method === 'POST' && !url.includes('/approve')) { throw new TransportError('timeout', { correlationId: 'corr-timeout', code: undefined, retryAfterSeconds: undefined }); }
      if (url.includes('/service-profile/versions')) { return history; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Nurse Changed');
  });
});
