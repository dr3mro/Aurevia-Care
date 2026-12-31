import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { RequestDescriptor } from '../../api/client';
import { GovernancePage, extractRows, isEmptyView, summarizeView, loadEmergencyAccess } from './GovernancePage';
import { governanceText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const org = 'org-1';

function wrap(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId: org }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function descriptorAt(call: number): RequestDescriptor {
  const entry = sendMock.mock.calls[call];
  if (!entry) {
    throw new Error('missing call');
  }
  return entry[0];
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], code?: string) {
  return new TransportError(kind, { correlationId: `corr-${kind}`, code, retryAfterSeconds: undefined });
}

async function renderLoaded(active: Record<string, unknown> = { items: [] }, queue: Record<string, unknown> = { items: [] }) {
  sendMock.mockResolvedValueOnce(active);
  sendMock.mockResolvedValueOnce(queue);
  wrap(<GovernancePage />);
  await screen.findByRole('heading', { name: governanceText('en', 'pageTitle') });
  await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
}

function change(id: string, value: string) {
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
}

function clickButton(name: string, index = 0) {
  const buttons = screen.getAllByRole('button', { name });
  const btn = buttons[index];
  if (!btn) {
    throw new Error(`missing button ${name}`);
  }
  fireEvent.click(btn);
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('governance helpers', () => {
  it('extracts rows and handles empty views', () => {
    expect(extractRows({ items: [{ id: '1' }] })).toEqual([{ id: '1' }]);
    expect(extractRows({ requests: [{ id: '2' }] })).toEqual([{ id: '2' }]);
    expect(extractRows({ events: [{ id: '3' }] })).toEqual([{ id: '3' }]);
    expect(extractRows({ results: [{ id: '4' }] })).toEqual([{ id: '4' }]);
    expect(extractRows({ holds: [{ id: '5' }] })).toEqual([{ id: '5' }]);
    expect(extractRows({ exports: [{ id: '6' }] })).toEqual([{ id: '6' }]);
    expect(extractRows({})).toEqual([]);
    expect(extractRows({ items: ['bad'] })).toEqual([]);

    expect(isEmptyView({})).toBe(true);
    expect(isEmptyView({ items: [] })).toBe(true);
    expect(isEmptyView({ a: null, b: '', c: undefined })).toBe(true);
    expect(isEmptyView({ items: [{ id: '1' }] })).toBe(false);
    expect(isEmptyView({ status: 'ACTIVE' })).toBe(false);
  });

  it('summarizes views safely', () => {
    expect(summarizeView({ id: '1', status: 'ACTIVE', reason: 'break' })).toContain('id=1');
    expect(summarizeView({ foo: 'bar', n: 2, b: true })).toContain('foo=bar');
    expect(summarizeView({ nested: { a: 1 } })).toBe('');
  });

  it('loads emergency access in parallel', async () => {
    sendMock.mockResolvedValueOnce({ items: [{ id: 'a' }] });
    sendMock.mockResolvedValueOnce({ items: [{ id: 'q' }] });
    const result = await loadEmergencyAccess(org);
    expect(result.active).toEqual({ items: [{ id: 'a' }] });
    expect(result.queue).toEqual({ items: [{ id: 'q' }] });
    expect(descriptorAt(0).url).toBe('/api/v1/access/emergency/active');
    expect(descriptorAt(1).url).toBe('/api/v1/access/emergency/review-queue');
  });
});

describe('GovernancePage', () => {
  it('renders sections and empty states', async () => {
    await renderLoaded();
    expect(screen.getByRole('heading', { name: governanceText('en', 'emergencyAccess') })).toBeTruthy();
    expect(screen.getByRole('heading', { name: governanceText('en', 'messagingGovernance') })).toBeTruthy();
    expect(screen.getByRole('heading', { name: governanceText('en', 'staffMessageGovernance') })).toBeTruthy();
    expect(screen.getByText(governanceText('en', 'noActiveRequests'))).toBeTruthy();
    expect(screen.getByText(governanceText('en', 'noReviewQueue'))).toBeTruthy();
    expect(screen.getByText(governanceText('en', 'selfReviewWarning'))).toBeTruthy();
    expect(screen.getAllByText(governanceText('en', 'noRetention')).length).toBeGreaterThan(0);
  });

  it('renders active and queue rows and raw object fallback', async () => {
    sendMock.mockResolvedValueOnce({ status: 'ACTIVE', actor: 'user-1' });
    sendMock.mockResolvedValueOnce({ items: [{ requestId: 'req-1', status: 'PENDING' }] });
    wrap(<GovernancePage />);
    expect(await screen.findByTestId('active-raw')).toBeTruthy();
    expect(await screen.findByText(/requestId=req-1/)).toBeTruthy();
  });

  it('shows load error state for emergency access', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));
    sendMock.mockResolvedValueOnce({ items: [] });
    wrap(<GovernancePage />);
    expect(await screen.findByRole('heading', { name: 'You do not have access' })).toBeTruthy();
  });

  it('validates and submits grant', async () => {
    await renderLoaded();
    clickButton(governanceText('en', 'requestAccess'));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);

    change('grant-subject', 'user-1');
    change('grant-reason', 'break-glass');
    change('grant-scope', 'chart');
    change('grant-time-limit', '15m');
    sendMock.mockResolvedValueOnce({ id: 'g1' }); // grant
    sendMock.mockResolvedValueOnce({ items: [] }); // refresh active
    sendMock.mockResolvedValueOnce({ items: [] }); // refresh queue
    clickButton(governanceText('en', 'requestAccess'));
    expect(await screen.findByText(governanceText('en', 'accessGranted'))).toBeTruthy();
    const grantCall = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/access/emergency');
    expect(grantCall?.[0].method).toBe('POST');
    expect(grantCall?.[0].body).toMatchObject({ subject: 'user-1', reason: 'break-glass', scope: 'chart', timeLimit: '15m' });
  });

  it('submits grant without optional fields', async () => {
    await renderLoaded();
    change('grant-subject', 'user-1');
    change('grant-reason', 'reason');
    sendMock.mockResolvedValueOnce({ id: 'g1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickButton(governanceText('en', 'requestAccess'));
    await screen.findByText(governanceText('en', 'accessGranted'));
    const grantCall = sendMock.mock.calls.find((c) => c[0].url === '/api/v1/access/emergency');
    expect(grantCall?.[0].body).toEqual({ subject: 'user-1', reason: 'reason' });
  });

  it('revokes with confirmation and refresh', async () => {
    sendMock.mockResolvedValueOnce({ items: [{ id: 'a1', status: 'ACTIVE' }] });
    sendMock.mockResolvedValueOnce({ items: [] });
    wrap(<GovernancePage />);
    await screen.findByText(/id=a1/);

    clickButton(governanceText('en', 'revoke'));
    expect(screen.getByText(governanceText('en', 'confirmRevokeDetail'))).toBeTruthy();
    clickButton(governanceText('en', 'cancel'));
    expect(screen.queryByText(governanceText('en', 'confirmRevokeDetail'))).toBeNull();

    clickButton(governanceText('en', 'revoke'));
    sendMock.mockResolvedValueOnce({ ok: true });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickButton(governanceText('en', 'confirm'));
    expect(await screen.findByText(governanceText('en', 'accessRevoked'))).toBeTruthy();
    expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/access/emergency/a1/revoke')).toBe(true);
  });

  it('reviews with confirmation and refresh', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [{ id: 'q1', status: 'PENDING' }] });
    wrap(<GovernancePage />);
    await screen.findByText(/id=q1/);

    clickButton(governanceText('en', 'review'));
    expect(screen.getAllByText(governanceText('en', 'selfReviewWarning')).length).toBeGreaterThan(0);
    clickButton(governanceText('en', 'cancel'));
    expect(screen.queryByText(governanceText('en', 'confirmReviewDetail'))).toBeNull();
    clickButton(governanceText('en', 'review'));
    sendMock.mockResolvedValueOnce({ ok: true });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickButton(governanceText('en', 'confirm'));
    expect(await screen.findByText(governanceText('en', 'accessReviewed'))).toBeTruthy();
    expect(sendMock.mock.calls.some((c) => c[0].url === '/api/v1/access/emergency/q1/review')).toBe(true);
  });

  it('surfaces 409 self-review conflict', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [{ id: 'q1' }] });
    wrap(<GovernancePage />);
    await screen.findByText(/id=q1/);
    clickButton(governanceText('en', 'review'));
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'CONFLICT'));
    clickButton(governanceText('en', 'confirm'));
    expect(await screen.findByRole('heading', { name: 'This record changed' })).toBeTruthy();
  });
});
