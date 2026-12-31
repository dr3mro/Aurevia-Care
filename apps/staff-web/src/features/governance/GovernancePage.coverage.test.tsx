import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { GovernancePage } from './GovernancePage';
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

function failure(kind: ConstructorParameters<typeof TransportError>[0]) {
  return new TransportError(kind, { correlationId: `corr-${kind}`, code: undefined, retryAfterSeconds: undefined });
}

async function loaded(active: Record<string, unknown> = { items: [] }, queue: Record<string, unknown> = { items: [] }) {
  sendMock.mockResolvedValueOnce(active);
  sendMock.mockResolvedValueOnce(queue);
  wrap(<GovernancePage />);
  await screen.findByRole('heading', { name: governanceText('en', 'pageTitle') });
  await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));
}

function change(id: string, value: string) {
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
}

function clickNamed(name: string, index: number) {
  const btns = screen.getAllByRole('button', { name });
  const btn = btns[index];
  if (!btn) {
    throw new Error(`missing ${name}`);
  }
  fireEvent.click(btn);
}
function clickLast(name: string) {
  const btns = screen.getAllByRole('button', { name });
  const btn = btns[btns.length - 1];
  if (!btn) {
    throw new Error(`missing ${name}`);
  }
  fireEvent.click(btn);
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('GovernancePage coverage edges', () => {
  it('renders rows without ids and queue raw fallback', async () => {
    sendMock.mockResolvedValueOnce({ items: [{ status: 'ACTIVE' }] });
    sendMock.mockResolvedValueOnce({ status: 'PENDING_QUEUE', reviewer: 'n/a' });
    wrap(<GovernancePage />);
    expect(await screen.findByText(/status=ACTIVE/)).toBeTruthy();
    expect(await screen.findByTestId('queue-raw')).toBeTruthy();
    expect(screen.queryByRole('button', { name: governanceText('en', 'revoke') })).toBeNull();
    expect(screen.queryByRole('button', { name: governanceText('en', 'review') })).toBeNull();
  });

  it('renders queue row without id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [{ status: 'PENDING' }] });
    wrap(<GovernancePage />);
    expect(await screen.findByText(/status=PENDING/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: governanceText('en', 'review') })).toBeNull();
  });

  it('handles messaging audit and staff lookup errors', async () => {
    await loaded();

    sendMock.mockRejectedValueOnce(failure('server'));
    const auditButtons = screen.getAllByRole('button', { name: governanceText('en', 'runAudit') });
    const msgAudit = auditButtons[0];
    if (!msgAudit) {
      throw new Error('missing');
    }
    fireEvent.click(msgAudit);
    expect(await screen.findByText('corr-server')).toBeTruthy();

    change('staff-retention-conversation', 'c1');
    sendMock.mockRejectedValueOnce(failure('forbidden'));
    clickLast(governanceText('en', 'loadRetention'));
    expect(await screen.findByRole('heading', { name: 'You do not have access' })).toBeTruthy();

    sendMock.mockRejectedValueOnce(failure('rate-limited'));
    const auditButtons2 = screen.getAllByRole('button', { name: governanceText('en', 'runAudit') });
    const staffAudit = auditButtons2[auditButtons2.length - 1];
    if (!staffAudit) {
      throw new Error('missing');
    }
    fireEvent.click(staffAudit);
    expect(await screen.findByText('corr-rate-limited')).toBeTruthy();
  });

  it('handles empty-summary results', async () => {
    await loaded();

    change('msg-retention-resource', 'r1');
    sendMock.mockResolvedValueOnce({ nested: { a: 1 } });
    clickNamed(governanceText('en', 'loadRetention'), 0);
    expect(await screen.findByTestId('msg-retention')).toBeTruthy();
    expect(screen.getByTestId('msg-retention').textContent).toContain(governanceText('en', 'retentionState'));

    sendMock.mockResolvedValueOnce({ nested: { a: 1 } });
    clickNamed(governanceText('en', 'runAudit'), 0);
    expect(await screen.findByTestId('msg-audit-result')).toBeTruthy();

    sendMock.mockResolvedValueOnce({ nested: { a: 1 } });
    clickNamed(governanceText('en', 'runSearch'), 0);
    expect(await screen.findByTestId('staff-search-result')).toBeTruthy();
    sendMock.mockResolvedValueOnce({ status: 'ok' });
    clickNamed(governanceText('en', 'runSearch'), 0);
    expect(await screen.findByTestId('staff-search-result')).toBeTruthy();

    sendMock.mockResolvedValueOnce({ nested: { a: 1 } });
    clickNamed(governanceText('en', 'runAudit'), 1);
    expect(await screen.findByTestId('staff-audit-result')).toBeTruthy();

    change('staff-retention-conversation', 'c1');
    sendMock.mockResolvedValueOnce({ nested: { a: 1 } });
    clickNamed(governanceText('en', 'loadRetention'), 1);
    expect(await screen.findByTestId('staff-retention')).toBeTruthy();
  });

  it('blocks duplicate actions while one is running', async () => {
    sendMock.mockResolvedValueOnce({ items: [{ id: 'em-1', status: 'ACTIVE' }] });
    sendMock.mockResolvedValueOnce({ items: [] });
    wrap(<GovernancePage />);
    expect(await screen.findByText(/id=em-1/)).toBeTruthy();

    let resolveRevoke: ((value: Record<string, unknown>) => void) | undefined;
    sendMock.mockImplementationOnce(() => new Promise((resolve) => { resolveRevoke = resolve; }));

    fireEvent.click(screen.getByRole('button', { name: governanceText('en', 'revoke') }));
    fireEvent.click(screen.getByRole('button', { name: governanceText('en', 'confirm') }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: governanceText('en', 'revoke') })).toHaveProperty('disabled', true);
    });

    // Re-entry guard: another action is ignored while running.
    fireEvent.change(document.getElementById('grant-subject') as HTMLInputElement, { target: { value: 'subj' } });
    fireEvent.change(document.getElementById('grant-reason') as HTMLInputElement, { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: governanceText('en', 'requestAccess') }));
    expect(sendMock).toHaveBeenCalledTimes(3);

    if (!resolveRevoke) {
      throw new Error('missing revoke resolver');
    }
    sendMock.mockResolvedValueOnce({ items: [{ id: 'em-1', status: 'ACTIVE' }] });
    sendMock.mockResolvedValueOnce({ items: [] });
    resolveRevoke({ ok: true });
    expect(await screen.findByText(governanceText('en', 'accessRevoked'))).toBeTruthy();
  });
});
