import type { ReactElement } from 'react';
import { Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { RadReportPage } from './RadReportPage';
import type { AddendumReceiptWire, ReportDeliveryWire } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const org = 'org-1';
const orderId = 'ord-1';

function reportWire(overrides: Partial<ReportDeliveryWire> = {}): ReportDeliveryWire {
  return {
    organizationId: org,
    orderId,
    patientId: 'pat-1',
    referrer: 'ref-1',
    version: 1,
    revisions: [
      {
        organizationId: org,
        orderId,
        version: 1,
        supersedesVersion: null,
        kind: 'INITIAL',
        patientId: 'pat-1',
        studyInstanceUid: 'study-1',
        technique: 'CT chest',
        comparison: 'Prior',
        findings: 'No acute',
        impression: 'Normal',
        followUp: 'None',
        signer: 'dr-1',
        attestation: 'I attest',
        signedAt: '2026-01-01T00:00:00Z',
        templateVersion: 'v1',
        reason: null,
      },
    ],
    addenda: [],
    ...overrides,
  };
}

function receiptWire(overrides: Partial<AddendumReceiptWire> = {}): AddendumReceiptWire {
  return {
    organizationId: org,
    orderId,
    version: 2,
    referrer: 'ref-1',
    notifiedAt: '2026-01-02T00:00:00Z',
    state: 'OPEN',
    acknowledgedAt: null,
    acknowledgedBy: null,
    ...overrides,
  };
}

function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  correlationId = 'corr-1',
) {
  return new TransportError(kind, {
    correlationId,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}

function descriptorAt(call: number): RequestDescriptor {
  return required(sendMock.mock.calls[call])[0];
}

function wrap(locale: Locale = 'en', path = `/radiology/reports/${orderId}`): ReactElement {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId: org }}>
          <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath={path}>
            <RadReportPage />
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function renderPage(locale: Locale = 'en', path = `/radiology/reports/${orderId}`) {
  return render(wrap(locale, path));
}

/** Mock the 4-load sequence: report, revisions, open addenda, overdue addenda. */
function mockLoad(
  report: ReportDeliveryWire | TransportError,
  revisions: ReportDeliveryWire['revisions'] | TransportError = report instanceof TransportError ? [] : report.revisions,
  open: AddendumReceiptWire[] = [],
  overdue: AddendumReceiptWire[] = [],
) {
  if (report instanceof TransportError) {
    sendMock.mockRejectedValueOnce(report);
  } else {
    sendMock.mockResolvedValueOnce(report);
  }
  if (revisions instanceof TransportError) {
    sendMock.mockRejectedValueOnce(revisions);
  } else {
    sendMock.mockResolvedValueOnce(revisions);
  }
  sendMock.mockResolvedValueOnce(open);
  sendMock.mockResolvedValueOnce(overdue);
}

beforeEach(() => {
  sendMock.mockReset();
  window.history.pushState(null, '', `/radiology/reports/${orderId}`);
});

afterEach(() => {
  window.history.pushState(null, '', '/');
});

describe('RadReportPage loading states', () => {
  it('shows loading state while request is pending', async () => {
    const pending = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(pending.promise);
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce([]);
    renderPage();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
    pending.resolve(reportWire());
    expect(await screen.findByText('Imaging report')).toBeTruthy();
  });

  it.each(['server', 'timeout', 'offline', 'invalid', 'rate-limited'] as const)(
    'shows error state with correlation id for %s',
    async (kind) => {
      mockLoad(transportFailure(kind, `corr-${kind}`));
      // when report errors non-404, load throws before Promise.all completes? in our code Promise.all awaits all; but reportResult is captured as error.
      // Actually we await Promise.all which will reject if open/overdue reject; but we passed them as resolved.
      renderPage();
      expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
      expect(screen.getByText(`corr-${kind}`)).toBeTruthy();
    },
  );

  it('shows forbidden state', async () => {
    mockLoad(transportFailure('forbidden'));
    renderPage();
    expect(await screen.findByText(stateViewText('en', 'forbidden'))).toBeTruthy();
  });

  it('shows session-expired state and reloads on sign in', async () => {
    mockLoad(transportFailure('session-expired'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: stateViewText('en', 'signIn') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(4));
  });

  it('shows conflict state for precondition-required load failure', async () => {
    mockLoad(transportFailure('precondition-required'));
    renderPage();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
  });

  it('retries a failed load', async () => {
    mockLoad(transportFailure('server'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: stateViewText('en', 'retry') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(4));
  });
});

describe('RadReportPage publish flow', () => {
  it('shows publish form when report is not found (404) and publishes', async () => {
    mockLoad(transportFailure('not-found'));
    // after publish, reload will happen
    mockLoad(reportWire());
    renderPage();
    expect(await screen.findByText('No report has been published for this order yet.')).toBeTruthy();
    expect(screen.getByText('No revisions yet.')).toBeTruthy();
    expect(screen.getByText('No addenda for this report.')).toBeTruthy();
    expect(screen.queryByLabelText('Addendum reason')).toBeNull();

    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'ref-1' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'pat-1' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'study-1' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'CT chest' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: 'Prior' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'No acute' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'Normal' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: 'None' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: 'I attest' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: 'v2' } });

    fireEvent.click(screen.getByRole('button', { name: 'Publish signed report' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(9));
    // calls: 4 load + 1 publish + 4 reload
    const publish = descriptorAt(4);
    expect(publish.method).toBe('POST');
    expect(publish.url).toBe('/api/v1/radiology/reports');
    expect(publish.headers['Idempotency-Key']).toBeTruthy();
    expect(publish.body).toMatchObject({
      orderId: 'ord-1',
      referrer: 'ref-1',
      patientId: 'pat-1',
      studyInstanceUid: 'study-1',
      technique: 'CT chest',
      comparison: 'Prior',
      findings: 'No acute',
      impression: 'Normal',
      followUp: 'None',
      attestation: 'I attest',
      signedAt: '2026-01-01T00:00:00Z',
      templateVersion: 'v2',
    });
    expect(screen.getByTestId('radreport-announcement').textContent).toBe('Command sent to the report API');
  });

  it('shows server 422 on publish and preserves draft', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');

    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'ref-1' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'pat-1' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'study-1' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: 'C' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'F' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'I' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: 'FU' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: 'v1' } });

    sendMock.mockRejectedValueOnce(transportFailure('invalid', 'corr-422'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish signed report' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-422')).toBeTruthy();
    // draft preserved
    expect(screen.getByLabelText<HTMLInputElement>('Patient identifier').value).toBe('pat-1');
    expect(screen.getByLabelText<HTMLInputElement>('Impression').value).toBe('I');
  });
});


function signedReportWithAddendum() {
  const base = reportWire().revisions[0];
  if (base === undefined) {
    throw new Error('missing');
  }
  return reportWire({
    version: 2,
    revisions: [
      base,
      { ...base, version: 2, supersedesVersion: 1, kind: 'ADDENDUM', impression: 'Updated impression', reason: 'Clarification' },
    ],
    addenda: [receiptWire({ version: 2, state: 'ACKNOWLEDGED', acknowledgedAt: '2026-01-03T00:00:00Z', acknowledgedBy: 'ref-1' })],
  });
}
describe('RadReportPage signed report and addenda', () => {
  it('shows a signed report as read-only and keeps revision history', async () => {
    const report = signedReportWithAddendum();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    expect(await screen.findByText('This signed report is read-only. Use an addendum for changes.')).toBeTruthy();
    expect(screen.getAllByText('Updated impression').length).toBeGreaterThan(0);
    expect(screen.getByText('Initial')).toBeTruthy();
    expect(screen.getAllByText('Addendum').length).toBeGreaterThan(0);
    expect(screen.getByText('Normal')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publish signed report' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add signed addendum' })).toBeTruthy();
  });

  it('shows acknowledged addendum without acknowledge action', async () => {
    const report = signedReportWithAddendum();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    expect(screen.getByText(/Acknowledged/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acknowledge addendum v2' })).toBeNull();
    expect(screen.queryByLabelText('Addendum reason')).toBeTruthy();
  });

  it('adds an addendum with expectedVersion and reason and reloads', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    // reload after addendum
    const base = report.revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const updated = reportWire({
      version: 2,
      revisions: [
        base,
        { ...base, version: 2, supersedesVersion: 1, kind: 'ADDENDUM', reason: 'Correction' },
      ],
      addenda: [receiptWire({ version: 2, state: 'OPEN' })],
    });
    mockLoad(updated, updated.revisions, [receiptWire({ version: 2, state: 'OPEN' })], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'Corrected impression' } });
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Correction' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(9));
    const cmd = descriptorAt(4);
    expect(cmd.method).toBe('POST');
    expect(cmd.url).toBe('/api/v1/radiology/reports/ord-1/addenda');
    expect(cmd.headers['Idempotency-Key']).toBeTruthy();
    expect(cmd.headers['If-Match']).toBe('1');
    expect(cmd.body).toMatchObject({
      expectedVersion: 1,
      reason: 'Correction',
      impression: 'Corrected impression',
      patientId: 'pat-1',
      studyInstanceUid: 'study-1',
    });
  });

  it('refuses a wrong-patient study locally and does not send addendum', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'wrong-patient' } });
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });

    expect(screen.getByTestId('study-context-error')).toBeTruthy();
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    // no command sent (only the 4 load calls)
    expect(sendMock).toHaveBeenCalledTimes(4);
  });

  it('refuses a wrong-study study locally', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'wrong-study' } });
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });

    expect(screen.getByTestId('study-context-error')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' }).disabled).toBe(true);
  });

  it('acknowledges an open addendum', async () => {
    const base = reportWire().revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const report = reportWire({
      version: 2,
      revisions: [
        base,
        { ...base, version: 2, supersedesVersion: 1, kind: 'ADDENDUM', reason: 'Correction' },
      ],
      addenda: [receiptWire({ version: 2, state: 'OPEN' })],
    });
    mockLoad(report, report.revisions, [receiptWire({ version: 2, state: 'OPEN' })], []);
    // reload after ack
    const acked = reportWire({
      version: 2,
      revisions: report.revisions,
      addenda: [receiptWire({ version: 2, state: 'ACKNOWLEDGED', acknowledgedAt: '2026-01-03T00:00:00Z', acknowledgedBy: 'ref-1' })],
    });
    mockLoad(acked, acked.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge addendum v2' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(9));
    const cmd = descriptorAt(4);
    expect(cmd.method).toBe('POST');
    expect(cmd.url).toBe('/api/v1/radiology/reports/ord-1/addenda/2/acknowledge');
    expect(cmd.headers['Idempotency-Key']).toBeTruthy();
  });

  it('shows open and overdue addenda distinctly and scopes to current order', async () => {
    const base = reportWire().revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const report = reportWire({
      version: 3,
      revisions: [
        base,
        { ...base, version: 2, supersedesVersion: 1, kind: 'ADDENDUM', reason: 'r1' },
        { ...base, version: 3, supersedesVersion: 2, kind: 'ADDENDUM', reason: 'r2' },
      ],
      addenda: [
        receiptWire({ version: 2, state: 'OPEN' }),
        receiptWire({ version: 3, state: 'OPEN' }),
      ],
    });
    mockLoad(
      report,
      report.revisions,
      [receiptWire({ version: 2, state: 'OPEN' }), receiptWire({ orderId: 'other-order', version: 9, state: 'OPEN' })],
      [receiptWire({ version: 3, state: 'OPEN' })],
    );
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    expect(screen.getByText(/Version 2/)).toBeTruthy();
    expect(screen.getByText(/Version 3/)).toBeTruthy();
    // overdue marker shown for version 3
    expect(screen.getAllByText(/Overdue/).length).toBeGreaterThan(0);
    // other-order addendum not shown
    expect(screen.queryByText(/Version 9/)).toBeNull();
  });
});

describe('RadReportPage conflict and navigation', () => {
  it('shows conflict on command and preserves draft with compare/copy', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');

    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'ref-1' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'pat-1' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'study-1' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: 'C' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'Critical finding' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'I' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: 'FU' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: 'v1' } });

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-conflict'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish signed report' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    // draft preserved
    expect(screen.getByLabelText<HTMLInputElement>('Findings').value).toBe('Critical finding');

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'compare') }));
    expect(screen.getByTestId<HTMLTextAreaElement>('draft-disclosure').value).toContain('Critical finding');

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') }));
    expect(screen.getByTestId<HTMLTextAreaElement>('draft-disclosure').value).toContain('Critical finding');
  });

  it('navigates to critical-result workflow', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');
    fireEvent.click(screen.getByRole('button', { name: 'Open critical-result workflow' }));
    expect(window.location.pathname).toBe('/results/critical');
  });

  it('renders in Arabic and keeps RTL route usable', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage('ar');
    expect(await screen.findByText('تقرير الأشعة')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'فتح مسار النتيجة الحرجة' })).toBeTruthy();
  });

  it('shows empty state when orderId is missing', async () => {
    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: org }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/other">
              <RadReportPage />
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText(stateViewText('en', 'empty'))).toBeTruthy();
  });
});

describe('RadReportPage extra branches', () => {
  it('falls back to report revisions when revisions endpoint fails', async () => {
    const report = reportWire();
    // report ok, revisions fails, open ok, overdue ok
    sendMock.mockResolvedValueOnce(report);
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-rev'));
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText('This signed report is read-only. Use an addendum for changes.')).toBeTruthy();
    // revision from report still shown
    expect(screen.getAllByText('Normal').length).toBeGreaterThan(0);
  });

  it('keeps report visible when open/overdue addenda lookups fail and shows warning', async () => {
    const report = reportWire();
    sendMock.mockResolvedValueOnce(report);
    sendMock.mockResolvedValueOnce(report.revisions);
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-open'));
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-overdue'));
    renderPage();
    expect(await screen.findByText('This signed report is read-only. Use an addendum for changes.')).toBeTruthy();
    expect(screen.getAllByText('Normal').length).toBeGreaterThan(0);
    expect(screen.getByTestId('addenda-lookup-warning').textContent).toContain('Addendum acknowledgment status could not be loaded');
    expect(screen.queryByText('No open addenda.')).toBeNull();
  });

  it('shows warning when overdue lookup fails but open addenda lookup succeeds', async () => {
    const report = reportWire();
    sendMock.mockResolvedValueOnce(report);
    sendMock.mockResolvedValueOnce(report.revisions);
    sendMock.mockResolvedValueOnce([]); // open addenda ok
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-overdue')); // overdue fails
    renderPage();
    expect(await screen.findByText('This signed report is read-only. Use an addendum for changes.')).toBeTruthy();
    expect(screen.getByTestId('addenda-lookup-warning').textContent).toContain('Addendum acknowledgment status could not be loaded');
  });

  it('shows server error on addendum and preserves draft (wrong-patient study refused by server)', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'Changed' } });
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });

    sendMock.mockRejectedValueOnce(transportFailure('invalid', 'corr-wrong'));
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-wrong')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Impression').value).toBe('Changed');
    expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe('Reason');
  });

  it('shows conflict on addendum and keeps draft for compare/copy', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'compare') }));
    expect(screen.getByTestId<HTMLTextAreaElement>('draft-disclosure').value).toContain('Reason');
  });

  it('normalizes non-transport command failures to a server error', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');

    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'ref-1' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'pat-1' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'study-1' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: 'C' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'F' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'I' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: 'FU' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: 'v1' } });

    sendMock.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish signed report' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
  });

  it('seeds empty draft when report has no current revision and merges open addenda', async () => {
    const report = reportWire({ patientId: null, revisions: [], addenda: [] });
    mockLoad(report, [], [receiptWire({ version: 2, state: 'OPEN' })], [receiptWire({ version: 2, state: 'OPEN' })]);
    renderPage();
    expect(await screen.findByText('No signed report yet.')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText(/Version 2/)).toBeTruthy();
    expect(screen.getAllByText(/Overdue/).length).toBeGreaterThan(0);
  });

  it('renders null revision fields safely in history', async () => {
    const base = reportWire().revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const report = reportWire({
      revisions: [
        {
          ...base,
          signer: null,
          signedAt: null,
          impression: null,
          technique: null,
          comparison: null,
          findings: null,
          followUp: null,
          attestation: null,
          templateVersion: null,
          patientId: null,
          studyInstanceUid: null,
        },
      ],
    });
    mockLoad(report, report.revisions, [], []);
    renderPage();
    expect(await screen.findByText('No signed report yet.')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'x' } });
    expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe('x');
  });

  it('resets draft and command state when order changes', async () => {
    mockLoad(transportFailure('not-found'));
    mockLoad(transportFailure('not-found'));
    renderPage('en', `/radiology/reports/${orderId}`);
    expect(await screen.findByText('No report has been published for this order yet.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'typed' } });
    window.history.pushState(null, '', '/radiology/reports/ord-2');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => expect(screen.getByTestId('report-order-id').textContent).toBe('ord-2'));
    expect(screen.getByLabelText<HTMLInputElement>('Referring clinician').value).toBe('');
  });
});

describe('RadReportPage review fixes', () => {
  it('clears stale addendum reason and blocks submit until a new reason is entered', async () => {
    const base = reportWire().revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const report = reportWire({
      version: 2,
      revisions: [
        base,
        {
          ...base,
          version: 2,
          supersedesVersion: 1,
          kind: 'ADDENDUM',
          reason: 'Old reason',
          impression: 'Updated impression',
        },
      ],
      addenda: [],
    });
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    const reason = screen.getByLabelText<HTMLInputElement>('Addendum reason');
    expect(reason.value).toBe('');
    const addButton = screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' });
    expect(addButton.disabled).toBe(true);

    fireEvent.change(reason, { target: { value: 'New reason' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' }).disabled).toBe(false);
  });

  it('clears command error after reload following a conflict', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    // failing addendum command
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-conflict'));
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(screen.getByTestId('radreport-command-error')).toBeTruthy();

    // reload after conflict clears command error and reloads data
    mockLoad(report, report.revisions, [], []);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(5));
    expect(screen.queryByTestId('radreport-command-error')).toBeNull();
  });

  it('resets draft and state when organization changes', async () => {
    mockLoad(reportWire(), reportWire().revisions, [], []);
    // reload for new org
    const other = reportWire({ organizationId: 'org-2', referrer: 'ref-2', patientId: 'pat-2' });
    const otherRev = other.revisions[0];
    if (otherRev === undefined) {
      throw new Error('missing');
    }
    const otherReport = { ...other, revisions: [{ ...otherRev, organizationId: 'org-2', patientId: 'pat-2' }] };
    mockLoad(otherReport, otherReport.revisions, [], []);

    let org = 'org-1';
    const view = render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: org }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/radiology/reports/ord-1">
              <Suspense fallback={<div>loading</div>}>
                <RadReportPage />
              </Suspense>
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'typed' } });
    expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe('typed');

    org = 'org-2';
    view.rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: org }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/radiology/reports/ord-1">
              <Suspense fallback={<div>loading</div>}>
                <RadReportPage />
              </Suspense>
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe('');
      expect(screen.getByLabelText<HTMLInputElement>('Patient identifier').value).toBe('pat-2');
      expect(screen.getByText('ref-2')).toBeTruthy();
    });
  });
});

describe('RadReportPage concurrency and abort', () => {
  it('forwards AbortSignal to all GET calls and aborts on unmount', () => {
    const pReport = deferred<ReportDeliveryWire>();
    const pRevs = deferred<ReportDeliveryWire['revisions']>();
    const pOpen = deferred<AddendumReceiptWire[]>();
    const pOverdue = deferred<AddendumReceiptWire[]>();
    sendMock.mockReturnValueOnce(pReport.promise);
    sendMock.mockReturnValueOnce(pRevs.promise);
    sendMock.mockReturnValueOnce(pOpen.promise);
    sendMock.mockReturnValueOnce(pOverdue.promise);

    const view = renderPage();
    expect(sendMock).toHaveBeenCalledTimes(4);
    const signals = sendMock.mock.calls.map((call) => required(call[1]?.signal));
    for (const signal of signals) {
      expect(signal.aborted).toBe(false);
    }

    view.unmount();
    for (const signal of signals) {
      expect(signal.aborted).toBe(true);
    }
    pReport.resolve(reportWire());
    pRevs.resolve([]);
    pOpen.resolve([]);
    pOverdue.resolve([]);
  });

  it('prevents double-submit while publish/addendum/acknowledge commands are pending', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');
    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: ' ref-1 ' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: ' pat-1 ' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: ' study-1 ' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: ' T ' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: ' C ' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: ' F ' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: ' I ' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: ' FU ' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: ' A ' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: ' v1 ' } });

    const pendingPublish = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(pendingPublish.promise);
    const publishBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Publish signed report' });
    act(() => {
      publishBtn.click();
      publishBtn.click();
    });
    expect(publishBtn.disabled).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(5);
    expect(descriptorAt(4).body).toMatchObject({
      referrer: 'ref-1',
      patientId: 'pat-1',
      studyInstanceUid: 'study-1',
      technique: 'T',
      comparison: 'C',
      findings: 'F',
      impression: 'I',
      followUp: 'FU',
      attestation: 'A',
      signedAt: '2026-01-01T00:00:00Z',
      templateVersion: 'v1',
    });

    const loadedAfterPublish = reportWire({
      addenda: [receiptWire({ version: 2, state: 'OPEN' })],
    });
    mockLoad(loadedAfterPublish, loadedAfterPublish.revisions, [receiptWire({ version: 2, state: 'OPEN' })], []);
    await act(async () => {
      pendingPublish.resolve(loadedAfterPublish);
      await pendingPublish.promise;
    });

    await waitFor(() => expect(screen.getByText('This signed report is read-only. Use an addendum for changes.')).toBeTruthy());
    // The guard is removed in a passive effect, which can run after the new text is in the DOM.
    await waitFor(() => {
      const afterPublishUnload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(afterPublishUnload);
      expect(afterPublishUnload.defaultPrevented).toBe(false);
    });

    // Addendum double-click + acknowledge double-click
    expect(screen.queryByLabelText('Referring clinician')).toBeNull();
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: ' Clarify ' } });
    const pendingAck = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(pendingAck.promise);
    const ackBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Acknowledge addendum v2' });
    fireEvent.click(ackBtn);
    fireEvent.click(ackBtn);
    expect(ackBtn.disabled).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(10);

    mockLoad(loadedAfterPublish, loadedAfterPublish.revisions, [], []);
    await act(async () => {
      pendingAck.resolve(loadedAfterPublish);
      await pendingAck.promise;
    });
    // In-progress addendum draft and dirty guard preserved across acknowledge.
    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Acknowledge addendum v2' }).disabled,
      ).toBe(false);
    });
    expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe(' Clarify ');
    const afterAckUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterAckUnload);
    expect(afterAckUnload.defaultPrevented).toBe(true);

    const pendingAddendum = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(pendingAddendum.promise);
    const addBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' });
    fireEvent.click(addBtn);
    fireEvent.click(addBtn);
    expect(addBtn.disabled).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(15);
    expect(descriptorAt(14).body).toMatchObject({ reason: 'Clarify' });

    const updated = reportWire({ version: 2 });
    mockLoad(updated, updated.revisions, [], []);
    await act(async () => {
      pendingAddendum.resolve(updated);
      await pendingAddendum.promise;
    });
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe(''));
    await waitFor(() => {
      const afterAddendumUnload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(afterAddendumUnload);
      expect(afterAddendumUnload.defaultPrevented).toBe(false);
    });
  });
});

describe('RadReportPage stale command isolation', () => {
  it('ignores stale command resolution/rejection across order switch and keeps newer lock', async () => {
    mockLoad(reportWire(), reportWire().revisions, [], []);
    renderPage('en', '/radiology/reports/ord-1');
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Old reason' } });

    const oldCmd = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(oldCmd.promise);
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));

    // Switch order while oldCmd is still in flight.
    const ord2 = reportWire({ orderId: 'ord-2' });
    mockLoad(ord2, ord2.revisions, [], []);
    act(() => {
      window.history.pushState(null, '', '/radiology/reports/ord-2');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(screen.getByTestId('report-order-id').textContent).toBe('ord-2'));

    // Start a second command on ord-2 BEFORE oldCmd settles.
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'New reason' } });
    const newCmd = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(newCmd.promise);
    const addBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' });
    fireEvent.click(addBtn);
    expect(addBtn.disabled).toBe(true);
    const callsAfterNew = sendMock.mock.calls.length;

    // Resolving oldCmd must not announce, reload, or release newCmd's lock.
    await act(async () => {
      oldCmd.resolve(reportWire());
      await oldCmd.promise;
    });
    expect(screen.getByTestId('radreport-announcement').textContent).toBe('');
    expect(sendMock.mock.calls.length).toBe(callsAfterNew);
    expect(addBtn.disabled).toBe(true);

    // Rejecting a stale command after unmount must not crash or mutate state.
    const callsBeforeFinish = sendMock.mock.calls.length;
    await act(async () => {
      newCmd.resolve(ord2);
      await newCmd.promise;
    });
    expect(sendMock.mock.calls.length).toBeGreaterThan(callsBeforeFinish);
  });

  it('ignores stale command rejection after scope switch and unmount', async () => {
    mockLoad(reportWire(), reportWire().revisions, [], []);
    const view = renderPage('en', '/radiology/reports/ord-1');
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Old reason' } });

    const oldFail = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(oldFail.promise);
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));

    const ord2 = reportWire({ orderId: 'ord-2' });
    mockLoad(ord2, ord2.revisions, [], []);
    act(() => {
      window.history.pushState(null, '', '/radiology/reports/ord-2');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(screen.getByTestId('report-order-id').textContent).toBe('ord-2'));

    await act(async () => {
      oldFail.reject(transportFailure('server', 'corr-stale'));
      await oldFail.promise.catch(() => undefined);
    });
    expect(screen.queryByTestId('radreport-command-error')).toBeNull();

    // Also cover unmount while pending.
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Before unmount' } });
    const unmountCmd = deferred<ReportDeliveryWire>();
    sendMock.mockReturnValueOnce(unmountCmd.promise);
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));
    view.unmount();
    await act(async () => {
      unmountCmd.resolve(ord2);
      await unmountCmd.promise;
    });
  });
});

describe('RadReportPage validation, cues, and leave guard', () => {
  it('shows inline signedAt error, critical-finding cue, compare summary, table caption, and BiDi tokens', async () => {
    const base = reportWire().revisions[0];
    if (base === undefined) {
      throw new Error('missing');
    }
    const criticalReport = reportWire({
      revisions: [{ ...base, findings: 'Critical hemorrhage', impression: null }],
    });
    mockLoad(criticalReport, criticalReport.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');

    expect(screen.getByTestId('critical-finding-cue').textContent).toContain('critical-result workflow');
    const table = screen.getByRole('table');
    expect(table.querySelector('caption')?.textContent).toBe('Revision history');
    expect(screen.getByTestId('report-order-id').querySelector('bdi[dir="ltr"]')?.textContent).toBe('ord-1');
    expect(table.querySelector('bdi[dir="ltr"]')?.textContent).toBe('v1');

    // Invalid signedAt shows inline alert and disables submit.
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Reason' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: 'not-a-timestamp' } });
    const signedAtInput = screen.getByLabelText<HTMLInputElement>('Signed at (UTC ISO)');
    expect(signedAtInput.getAttribute('aria-invalid')).toBe('true');
    expect(signedAtInput.getAttribute('aria-describedby')).toBe('report-signed-at-error');
    expect(screen.getByText(/UTC ISO-8601/).getAttribute('role')).toBe('alert');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add signed addendum' }).disabled).toBe(true);

    // Valid instant clears error and triggers conflict compare with server revision summary.
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'Draft impression' } });
    fireEvent.change(signedAtInput, { target: { value: '2026-01-01T00:00:00Z' } });
    expect(signedAtInput.getAttribute('aria-invalid')).toBeNull();
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'compare') }));
    expect(screen.getByTestId('server-revision-summary').textContent).toContain('Version 1');
    expect(screen.getByTestId<HTMLTextAreaElement>('draft-disclosure').value).toContain('Reason');

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'copyMyChanges') }));
    expect(screen.queryByTestId('server-revision-summary')).toBeNull();
    expect(screen.getByTestId<HTMLTextAreaElement>('draft-disclosure').value).toContain('Reason');

    // Reload after conflict resets dirty state so beforeunload allows leaving.
    const dirtyBeforeReload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyBeforeReload);
    expect(dirtyBeforeReload.defaultPrevented).toBe(true);
    mockLoad(criticalReport, criticalReport.revisions, [], []);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe(''));
    await waitFor(() => {
      const cleanAfterReload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(cleanAfterReload);
      expect(cleanAfterReload.defaultPrevented).toBe(false);
    });
  });

  it('shows unpublished server summary when comparing conflict before first publish and hides critical cue for normal text', async () => {
    mockLoad(transportFailure('not-found'));
    renderPage();
    await screen.findByText('No report has been published for this order yet.');
    expect(screen.queryByTestId('critical-finding-cue')).toBeNull();

    // Clean initial publish form allows leaving.
    const cleanUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Referring clinician'), { target: { value: 'ref-1' } });
    fireEvent.change(screen.getByLabelText('Patient identifier'), { target: { value: 'pat-1' } });
    fireEvent.change(screen.getByLabelText('Study Instance UID'), { target: { value: 'study-1' } });
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Comparison'), { target: { value: 'C' } });
    fireEvent.change(screen.getByLabelText('Findings'), { target: { value: 'Normal' } });
    fireEvent.change(screen.getByLabelText('Impression'), { target: { value: 'Normal' } });
    fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: 'FU' } });
    fireEvent.change(screen.getByLabelText('Signer attestation'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Signed at (UTC ISO)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.change(screen.getByLabelText('Template version'), { target: { value: 'v1' } });

    const dirtyUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyUnload);
    expect(dirtyUnload.defaultPrevented).toBe(true);

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c2'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish signed report' }));
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'compare') }));
    expect(screen.getByTestId('server-revision-summary').textContent).toContain(
      'No report has been published for this order yet.',
    );
  });
});

describe('RadReportPage tenant re-seed and retry', () => {
  it('re-seeds draft from new tenant report even when orderId and version match', async () => {
    const first = reportWire({ version: 1, referrer: 'ref-1', patientId: 'pat-1' });
    const secondBase = reportWire({ organizationId: 'org-2', version: 1, referrer: 'ref-2', patientId: 'pat-2' });
    const secondRev = required(secondBase.revisions[0]);
    const second = {
      ...secondBase,
      revisions: [{ ...secondRev, organizationId: 'org-2', patientId: 'pat-2', impression: 'Org two impression' }],
    };
    mockLoad(first, first.revisions, [], []);
    mockLoad(second, second.revisions, [], []);

    const view = render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-1' }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/radiology/reports/ord-1">
              <RadReportPage />
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    expect(screen.getByLabelText<HTMLInputElement>('Impression').value).toBe('Normal');

    view.rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-2' }}>
            <RouterProvider patterns={['/radiology/reports/:orderId']} initialPath="/radiology/reports/ord-1">
              <RadReportPage />
            </RouterProvider>
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('Impression').value).toBe('Org two impression');
      expect(screen.getByLabelText<HTMLInputElement>('Patient identifier').value).toBe('pat-2');
      expect(screen.getByText('ref-2')).toBeTruthy();
    });
  });

  it('retries failed command without clearing typed draft', async () => {
    const report = reportWire();
    mockLoad(report, report.revisions, [], []);
    renderPage();
    await screen.findByText('This signed report is read-only. Use an addendum for changes.');
    fireEvent.change(screen.getByLabelText('Addendum reason'), { target: { value: 'Keep me' } });

    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-retry'));
    fireEvent.click(screen.getByRole('button', { name: 'Add signed addendum' }));
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();

    mockLoad(report, report.revisions, [], []);
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'retry') }));
    await waitFor(() => expect(screen.queryByTestId('radreport-command-error')).toBeNull());
    expect(screen.getByLabelText<HTMLInputElement>('Addendum reason').value).toBe('Keep me');
  });
});
