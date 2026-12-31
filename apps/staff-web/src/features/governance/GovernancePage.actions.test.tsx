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

async function loaded() {
  sendMock.mockResolvedValueOnce({ items: [] });
  sendMock.mockResolvedValueOnce({ items: [] });
  wrap(<GovernancePage />);
  await screen.findByRole('heading', { name: governanceText('en', 'pageTitle') });
  await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));
}

function change(id: string, value: string) {
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
}
function click(name: string, index = 0) {
  const btns = screen.getAllByRole('button', { name });
  const btn = btns[index];
  if (!btn) {
    throw new Error(`missing ${name} at ${String(index)}`);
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

describe('GovernancePage messaging actions', () => {
  it('validates and loads messaging retention, then handles not found', async () => {
    await loaded();
    click(governanceText('en', 'loadRetention'), 0);
    expect(await screen.findAllByRole('alert')).toBeTruthy();

    change('msg-retention-resource', 'res/1');
    sendMock.mockResolvedValueOnce({ resourceId: 'res/1', status: 'HELD' });
    click(governanceText('en', 'loadRetention'), 0);
    expect(await screen.findByTestId('msg-retention')).toBeTruthy();
    expect(screen.getByText(/resourceId=res\/1/)).toBeTruthy();

    // error path
    change('msg-retention-resource', 'res/2');
    sendMock.mockRejectedValueOnce(failure('not-found'));
    click(governanceText('en', 'loadRetention'), 0);
    expect(await screen.findByText('corr-not-found')).toBeTruthy();
  });

  it('places and releases messaging hold with validation', async () => {
    await loaded();
    click(governanceText('en', 'placeHold'), 0);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);

    change('msg-hold-resource', 'm1');
    change('msg-hold-reason', 'legal');
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    click(governanceText('en', 'placeHold'), 0);
    expect(await screen.findByText(governanceText('en', 'holdPlaced'))).toBeTruthy();

    click(governanceText('en', 'releaseHold'), 0);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('msg-release-id', 'h1');
    change('msg-release-reason', 'done');
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    click(governanceText('en', 'releaseHold'), 0);
    expect(await screen.findByText(governanceText('en', 'holdReleased'))).toBeTruthy();
  });

  it('requests copy and creates export with validation', async () => {
    await loaded();
    click(governanceText('en', 'requestCopy'), 0);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('msg-copy-resource', 'm1');
    change('msg-copy-reason', 'audit');
    sendMock.mockResolvedValueOnce({ id: 'c1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    click(governanceText('en', 'requestCopy'), 0);
    expect(await screen.findByText(governanceText('en', 'copyRequested'))).toBeTruthy();

    click(governanceText('en', 'createExport'), 0);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('msg-export-resource', 'm1');
    change('msg-export-reason', 'audit');
    sendMock.mockResolvedValueOnce({ id: 'e1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    click(governanceText('en', 'createExport'), 0);
    expect(await screen.findByText(governanceText('en', 'exportCreated'))).toBeTruthy();
  });

  it('loads messaging governance audit with and without resource id', async () => {
    await loaded();
    sendMock.mockResolvedValueOnce({ items: [{ id: 'a1', action: 'HOLD' }] });
    // there are multiple runAudit buttons? no - messaging audit uses runAudit label, staff audit uses runAudit too.
    const auditButtons = screen.getAllByRole('button', { name: governanceText('en', 'runAudit') });
    const msgAuditButton = auditButtons[0];
    if (!msgAuditButton) {
      throw new Error('missing audit button');
    }
    fireEvent.click(msgAuditButton);
    expect(await screen.findByText(/id=a1/)).toBeTruthy();

    change('msg-audit-resource', 'r1');
    sendMock.mockResolvedValueOnce({ outcome: 'OK' });
    fireEvent.click(msgAuditButton);
    expect(await screen.findByTestId('msg-audit-result')).toBeTruthy();
  });
});

describe('GovernancePage staff message actions', () => {
  it('runs staff search and audit', async () => {
    await loaded();
    sendMock.mockResolvedValueOnce({ items: [{ conversationId: 'c1' }] });
    click(governanceText('en', 'runSearch'));
    expect(await screen.findByText(/conversationId=c1/)).toBeTruthy();

    const auditButtons = screen.getAllByRole('button', { name: governanceText('en', 'runAudit') });
    const staffAuditButton = auditButtons[auditButtons.length - 1];
    if (!staffAuditButton) {
      throw new Error('missing staff audit button');
    }
    sendMock.mockResolvedValueOnce({ items: [{ id: 'sa1' }] });
    fireEvent.click(staffAuditButton);
    expect(await screen.findByText(/id=sa1/)).toBeTruthy();

    change('staff-audit-resource', 'res/9');
    sendMock.mockResolvedValueOnce({ status: 'ok' });
    fireEvent.click(staffAuditButton);
    expect(await screen.findByTestId('staff-audit-result')).toBeTruthy();
  });

  it('shows staff search/audit errors and empty result objects', async () => {
    await loaded();
    sendMock.mockRejectedValueOnce(failure('timeout'));
    click(governanceText('en', 'runSearch'));
    expect(await screen.findByText('corr-timeout')).toBeTruthy();

    sendMock.mockResolvedValueOnce({});
    const auditButtons = screen.getAllByRole('button', { name: governanceText('en', 'runAudit') });
    const staffAuditButton = auditButtons[auditButtons.length - 1];
    if (!staffAuditButton) {
      throw new Error('missing staff audit button');
    }
    fireEvent.click(staffAuditButton);
    expect(await screen.findByTestId('staff-audit-result')).toBeTruthy();
  });

  it('validates and loads staff retention', async () => {
    await loaded();
    // second loadRetention button is staff retention
    clickLast(governanceText('en', 'loadRetention'));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);

    change('staff-retention-conversation', 'conv/1');
    sendMock.mockResolvedValueOnce({ conversationId: 'conv/1', status: 'RETAINED' });
    clickLast(governanceText('en', 'loadRetention'));
    expect(await screen.findByTestId('staff-retention')).toBeTruthy();
  });

  it('places/releases staff hold and creates staff export with validation', async () => {
    await loaded();
    // staff hold place is the 3rd placeHold? messaging has one, staff has one.
    clickLast(governanceText('en', 'placeHold'));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('staff-hold-conversation', 'c1');
    change('staff-hold-reason', 'legal');
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickLast(governanceText('en', 'placeHold'));
    expect(await screen.findByText(governanceText('en', 'holdPlaced'))).toBeTruthy();

    clickLast(governanceText('en', 'releaseHold'));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('staff-release-id', 'h1');
    change('staff-release-reason', 'done');
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickLast(governanceText('en', 'releaseHold'));
    expect(await screen.findByText(governanceText('en', 'holdReleased'))).toBeTruthy();

    clickLast(governanceText('en', 'createExport'));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    change('staff-export-conversation', 'c1');
    change('staff-export-reason', 'legal');
    sendMock.mockResolvedValueOnce({ id: 'e1' });
    sendMock.mockResolvedValueOnce({ items: [] });
    sendMock.mockResolvedValueOnce({ items: [] });
    clickLast(governanceText('en', 'createExport'));
    expect(await screen.findByText(governanceText('en', 'exportCreated'))).toBeTruthy();
  });

  it('surfaces action errors for staff operations', async () => {
    await loaded();
    change('staff-hold-conversation', 'c1');
    change('staff-hold-reason', 'legal');
    sendMock.mockRejectedValueOnce(failure('offline'));
    clickLast(governanceText('en', 'placeHold'));
    expect(await screen.findByText('corr-offline')).toBeTruthy();
  });
});
