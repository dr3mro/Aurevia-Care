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
const approvedHistory = { versions: [{ ...history.versions[0], status: 'approved', approvedBy: 'admin-2', approvedAt: '2026-01-01T01:00:00Z', approvalNote: 'ok' }] };
const availability = { open: false, nextHandlingAt: '2026-01-02T09:00:00Z', timeZone: 'Africa/Cairo' };
const snapshot = { organizationId: 'org-1', unitId: 'unit-1', backlog: 5, unassigned: 2, failedNotifications: 1, overdueResponses: 3, generatedAt: '2026-01-01T12:00:00Z' };

function element(ui: ReactElement, organizationId = 'org-1', locale: 'en' | 'ar' = 'en'): ReactElement {
  return <ThemeProvider><I18nProvider initialLocale={locale}><ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider></I18nProvider></ThemeProvider>;
}
function wrap(ui: ReactElement = <UnitsPage unitId="unit-1" />, organizationId = 'org-1', locale: 'en' | 'ar' = 'en') { return render(element(ui, organizationId, locale)); }
function mockLoad(data: { history: unknown; availability: unknown; snapshot: unknown }) {
  sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
    const url = descriptor.url;
    if (url.includes('/service-profile/versions')) { return data.history; }
    if (url.includes('/availability')) { return data.availability; }
    if (url.includes('/supervisor-snapshot')) { return data.snapshot; }
    if (url.includes('/approve')) { return { ...history.versions[0], status: 'approved' }; }
    if (url.includes('/service-profiles')) { return { ...history.versions[0], id: 'profile-2', version: 2 }; }
    throw new Error('unexpected ' + url);
  });
}

describe('UnitsPage coverage (MSG-06, WEB-09)', () => {
  beforeEach(() => { sendMock.mockReset(); Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true }); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows publish validation error for invalid draft', async () => {
    mockLoad({ history, availability, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'publishDraft') }));
    expect(screen.getByTestId('units-publish-error').textContent).toContain(unitsText('en', 'missingQueueOwner'));
  });

  it('handles approve TransportError and non-TransportError failures', async () => {
    mockLoad({ history, availability, snapshot });
    const first = wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'approveNote')), { target: { value: 'ok' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/approve')) { throw new TransportError('server', { correlationId: 'corr-approve', code: undefined, retryAfterSeconds: undefined }); }
      if (url.includes('/service-profile/versions')) { return history; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'approve') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
    first.unmount();

    // non-TransportError rejection maps to server transport error
    mockLoad({ history, availability, snapshot });
    wrap(<UnitsPage unitId="unit-2" />);
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'approveNote')), { target: { value: 'ok' } });
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/approve')) { throw new Error('boom'); }
      if (url.includes('/service-profile/versions')) { return history; }
      if (url.includes('/availability')) { return availability; }
      if (url.includes('/supervisor-snapshot')) { return snapshot; }
      throw new Error('unexpected ' + url);
    });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'approve') }));
    await screen.findByRole('heading', { name: stateViewText('en', 'error') });
  });

  it('copies draft when clipboard is unavailable and when navigator is undefined', async () => {
    mockLoad({ history, availability, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    // clipboard undefined path
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: undefined, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'copyDraft') }));
    expect(screen.getByTestId('units-copy-notice').textContent).toContain('timeZone=');

    // navigator undefined path
    const original = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'copyDraft') }));
      expect(screen.getByTestId('units-copy-notice').textContent).toContain('timeZone=');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: original, configurable: true });
    }
  });

  it('handles clipboard write rejection', async () => {
    mockLoad({ history, availability, snapshot });
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'copyDraft') }));
    await waitFor(() => expect(screen.getByTestId('units-copy-notice').textContent).toContain('timeZone='));
  });

  it('resets draft and edits expected version', async () => {
    mockLoad({ history, availability, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    const expected = screen.getByLabelText<HTMLInputElement>(unitsText('en', 'expectedVersion'));
    fireEvent.change(expected, { target: { value: '' } });
    expect(expected.value).toBe('');
    // copy while expectedVersion is null (covers nullish branch in formatDraftCopy)
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'copyDraft') }));
    await waitFor(() => expect(screen.getByTestId('units-copy-notice')).toBeTruthy());
    fireEvent.change(expected, { target: { value: '2' } });
    expect(expected.value).toBe('2');
    fireEvent.change(expected, { target: { value: 'abc' } });
    // invalid number keeps previous parsed value (2)
    expect(expected.value).toBe('2');

    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Changed' } });
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Changed');
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'refresh') }));
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('Nurse A'));
  });

  it('renders open availability, missing next handling, and approved version', async () => {
    mockLoad({ history: approvedHistory, availability: { open: true, nextHandlingAt: null, timeZone: 'Africa/Cairo' }, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    expect(screen.getByTestId('units-open-state').textContent).toContain(unitsText('en', 'openNow'));
    expect(screen.getByTestId('units-next-handling').textContent).toContain(unitsText('en', 'notRecorded'));
    expect(screen.getByText(/Looks good|ok/)).toBeTruthy();
    // approved version has no approve form
    expect(screen.queryByRole('button', { name: unitsText('en', 'approve') })).toBeNull();
  });

  it('resets draft when no versions exist but availability is present', async () => {
    mockLoad({ history: { versions: [] }, availability, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'refresh') }));
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('');
  });

  it('resets draft from empty state', async () => {
    sendMock.mockImplementation(async (descriptor) => { await Promise.resolve();
      const url = descriptor.url;
      if (url.includes('/service-profile/versions')) { return { versions: [] }; }
      if (url.includes('/availability')) { throw new TransportError('not-found', { correlationId: 'c-404', code: 'NOT_FOUND', retryAfterSeconds: undefined }); }
      if (url.includes('/supervisor-snapshot')) { return { ...snapshot, backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0 }; }
      throw new Error('unexpected ' + url);
    });
    wrap();
    await screen.findByRole('heading', { name: stateViewText('en', 'empty') });
    fireEvent.change(screen.getByLabelText(unitsText('en', 'queueOwner')), { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('button', { name: unitsText('en', 'refresh') }));
    expect(screen.getByLabelText<HTMLInputElement>(unitsText('en', 'queueOwner')).value).toBe('');
  });

  it('retries command error via retry action', async () => {
    mockLoad({ history, availability, snapshot });
    wrap();
    await screen.findByText(unitsText('en', 'versionHistory'));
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
    mockLoad({ history, availability, snapshot });
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'retry') }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: stateViewText('en', 'error') })).toBeNull());
  });
});
