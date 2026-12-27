import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { syntheticOrganizations } from '../../fixtures/synthetic';
import { OrderDetailPage } from './OrderDetailPage';
import { ordersText } from './messages';

const alphaOrganizationId = (syntheticOrganizations[0]?.id ?? '');
const betaOrganizationId = (syntheticOrganizations[1]?.id ?? '');

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function orderWire(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-001',
    version: 3,
    patientId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    encounterRef: 'enc-1',
    orderCode: 'ORD-1',
    priority: 'urgent' as const,
    clinicalQuestion: 'Synthetic question',
    destinationOrg: '22222222-2222-2222-2222-222222222222',
    sourceActor: 'synthetic.source',
    responsibleClinician: 'synthetic.clinician',
    workQueue: 'queue-1',
    authorizationId: 'auth-1',
    snapshotId: 'snapshot-1',
    snapshotFingerprint: 'fingerprint-1',
    disclosureId: 'disclosure-1',
    workItemId: 'work-1',
    createdAt: '2026-11-21T09:00:00Z',
    ...overrides,
  };
}

function eventWire(overrides: Record<string, unknown> = {}) {
  return {
    id: 'event-1',
    orderVersion: 3,
    action: 'accept',
    fromState: 'requested',
    toState: 'accepted',
    reason: null,
    actorId: 'synthetic.clinician',
    occurredAt: '2026-11-21T10:00:00Z',
    ...overrides,
  };
}

let handler: (descriptor: RequestDescriptor) => Promise<unknown>;

function respond(history: readonly unknown[] = [eventWire()]) {
  handler = (descriptor) => {
    if (descriptor.method === 'GET') {
      return Promise.resolve(descriptor.url.includes('/history') ? history : orderWire());
    }
    return Promise.resolve({});
  };
  sendMock.mockImplementation((descriptor) => handler(descriptor));
}

function element(ui: ReactElement, organizationId = alphaOrganizationId, locale: 'en' | 'ar' = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function wrap(
  ui: ReactElement = <OrderDetailPage roleOverride="clinician" />,
  options: { withRouter?: boolean; organizationId?: string; locale?: 'en' | 'ar' } = {},
) {
  const { withRouter = true, organizationId = alphaOrganizationId, locale = 'en' } = options;
  const content = withRouter ? (
    <RouterProvider patterns={['/orders/:id']} initialPath="/orders/order-001">
      {ui}
    </RouterProvider>
  ) : (
    ui
  );
  return render(element(content, organizationId, locale));
}

function posts(): RequestDescriptor[] {
  return sendMock.mock.calls
    .map((call) => call[0])
    .filter((descriptor) => descriptor.method === 'POST');
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = 'corr-1') {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

function submitReason() {
  const form = screen.getByRole('button', { name: 'Send response' }).closest('form');
  if (!form) {throw new Error('form not found');}
  fireEvent.submit(form);
}

beforeEach(() => {
  sendMock.mockReset();
  respond();
  window.history.replaceState(null, '', '/');
});

describe('OrderDetailPage load states', () => {
  it('shows loading then renders detail', async () => {
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    handler = (descriptor) =>
      barrier.then(() => (descriptor.url.includes('/history') ? [eventWire()] : orderWire()));
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();
    release();
    expect(await screen.findByText('ORD-1')).toBeTruthy();
  });

  it.each(['server', 'timeout', 'offline', 'invalid', 'rate-limited'] as const)(
    'shows error state for %s',
    async (kind) => {
      sendMock.mockRejectedValue(transportFailure(kind, `corr-${kind}`));
      wrap();
      expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
      expect(screen.getByText(`corr-${kind}`)).toBeTruthy();
    },
  );

  it('shows forbidden state', async () => {
    sendMock.mockRejectedValue(transportFailure('forbidden'));
    wrap();
    expect(await screen.findByText(stateViewText('en', 'forbidden'))).toBeTruthy();
  });

  it('shows session-expired state', async () => {
    sendMock.mockRejectedValue(transportFailure('session-expired'));
    wrap();
    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
  });

  it('shows not-found (404) as WEB-09 error state without crashing', async () => {
    sendMock.mockRejectedValue(transportFailure('not-found', 'corr-404'));
    wrap();
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-404')).toBeTruthy();
  });

  it('shows error when history endpoint is missing (404)', async () => {
    handler = (descriptor) =>
      descriptor.url.includes('/history')
        ? Promise.reject(transportFailure('not-found', 'corr-h404'))
        : Promise.resolve(orderWire());
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-h404')).toBeTruthy();
  });
});

describe('OrderDetailPage detail and states', () => {
  it('shows workflow, transmission, and clinical review as three separate states', async () => {
    respond([eventWire({ toState: 'accepted' })]);
    wrap();
    expect(await screen.findByTestId('orders-workflow-state')).toBeTruthy();
    expect(screen.getByTestId('orders-workflow-state').textContent).toBe('Accepted');
    expect(screen.getByTestId('orders-transmission-state').textContent).toBe('Not available');
    expect(screen.getByTestId('orders-clinical-review-state').textContent).toBe('Not available');
    // all three labeled separately
    expect(screen.getByText('Workflow state')).toBeTruthy();
    expect(screen.getByText('Transmission state')).toBeTruthy();
    expect(screen.getByText('Clinical review state')).toBeTruthy();
  });

  it('renders no-history state for a newly released order', async () => {
    respond([]);
    wrap();
    expect(await screen.findByText(ordersText('en', 'noHistory'))).toBeTruthy();
    expect(screen.getByTestId('orders-workflow-state').textContent).toBe('Requested');
  });

  it('shows timeline reason and success status after command', async () => {
    respond([eventWire({ toState: 'requested', reason: 'needs specimen' })]);
    wrap();
    expect(await screen.findByText('needs specimen')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByTestId('orders-action-status')).toBeTruthy();
    expect(screen.getByTestId('orders-action-status').textContent).toBe(ordersText('en', 'commandSent'));
  });

  it('shows no-reason fallback for timeline events without reason', async () => {
    respond([eventWire({ toState: 'requested', reason: null })]);
    wrap();
    expect(await screen.findByText(ordersText('en', 'noEventReason'))).toBeTruthy();
  });

  it('renders Arabic labels', async () => {
    respond([]);
    wrap(<OrderDetailPage roleOverride="clinician" />, { locale: 'ar' });
    expect(await screen.findByText(ordersText('ar', 'workflowState'))).toBeTruthy();
    expect(screen.getByText(ordersText('ar', 'transmissionState'))).toBeTruthy();
    expect(screen.getByText(ordersText('ar', 'clinicalReviewState'))).toBeTruthy();
  });
});

describe('OrderDetailPage actions', () => {
  it('offers accept/reject/clarify for requested order and sends accept with If-Match and idempotency', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/accept');
    expect(post.headers['If-Match']).toBe('3');
    expect(post.headers['Idempotency-Key']).toBeTruthy();
    expect(post.headers['X-Active-Organization']).toBe(alphaOrganizationId);
  });

  it('reject requires reason and keeps typed work on conflict with compare/copy', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }));
    expect((await screen.findAllByText('Enter a reason before sending this response.')).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'wrong specimen' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    const reasonField = screen.getByLabelText('Reason (required)');
    if (!(reasonField instanceof HTMLTextAreaElement)) { throw new Error('expected textarea'); }
    expect(reasonField.value).toBe('wrong specimen');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('orders-compare').textContent).toContain('wrong specimen');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(writeText).toHaveBeenCalledWith('wrong specimen');
  });

  it('412 precondition-required keeps typed work and offers compare/reload/copy', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('precondition-required', 'corr-412')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'stale reason' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    const reasonField = screen.getByLabelText('Reason (required)');
    if (!(reasonField instanceof HTMLTextAreaElement)) { throw new Error('expected textarea'); }
    expect(reasonField.value).toBe('stale reason');
    expect(screen.getByRole('button', { name: 'Compare' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy my changes' })).toBeTruthy();
  });

  it('copy ignores clipboard rejection and missing clipboard', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'reason' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    const rejecting = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: rejecting }, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(rejecting).toHaveBeenCalledWith('reason');

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
  });

  it('retries initial detail load failure', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-load'));
    sendMock.mockRejectedValueOnce(transportFailure('server', 'corr-load'));
    sendMock.mockResolvedValueOnce(orderWire());
    sendMock.mockResolvedValueOnce([eventWire({ toState: 'requested', orderVersion: 3 })]);
    wrap();
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'retry') }));
    expect(await screen.findByText('ORD-1')).toBeTruthy();
  });

  it('reload after conflict clears conflict banner but preserves typed reason', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'keep me' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: stateViewText('en', 'reload') }));
    await waitFor(() => expect(screen.queryByText(stateViewText('en', 'conflict'))).toBeNull());
    const reasonField = screen.getByLabelText('Reason (required)');
    if (!(reasonField instanceof HTMLTextAreaElement)) { throw new Error('expected textarea'); }
    expect(reasonField.value).toBe('keep me');
  });

});

describe('OrderDetailPage actions (continued)', () => {
  it('compare uses action-specific field labels for clarify and propose-change', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Request clarification' }));
    fireEvent.change(screen.getByLabelText('Question for the sender (required)'), { target: { value: 'which tube?' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('orders-compare').textContent).toContain(ordersText('en', 'question'));
  });

  it('compare uses change summary label for propose-change conflict', async () => {
    respond([eventWire({ toState: 'accepted', orderVersion: 5 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'accepted', orderVersion: 5 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Propose change' }));
    fireEvent.change(screen.getByLabelText('Change summary (required)'), { target: { value: 'new summary' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('orders-compare').textContent).toContain(ordersText('en', 'changeSummary'));
  });

  it('reload after conflict keeps typed work', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.reject(transportFailure('conflict', 'corr-c')); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'wrong specimen' } });
    submitReason();
    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    handler = (descriptor) => {
      if (descriptor.method === 'POST') { return Promise.resolve({}); }
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 4 })] : orderWire({ version: 4 }));
    };
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.getByText('ORD-1')).toBeTruthy());
    const reasonAfterReload = screen.getByLabelText('Reason (required)');
    if (!(reasonAfterReload instanceof HTMLTextAreaElement)) { throw new Error('expected textarea'); }
    expect(reasonAfterReload.value).toBe('wrong specimen');
  });

  it('sends clarify with question', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 2 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Request clarification' }));
    fireEvent.change(screen.getByLabelText('Question for the sender (required)'), { target: { value: 'which tube?' } });
    submitReason();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/clarify');
    expect(post.body).toEqual({ question: 'which tube?' });
  });

  it('shows propose-change and request-cancellation for accepted order and sends them', async () => {
    respond([eventWire({ toState: 'accepted', orderVersion: 5 })]);
    wrap();
    expect(await screen.findByRole('button', { name: 'Propose change' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Request cancellation' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Request cancellation' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'duplicate' } });
    submitReason();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/request-cancellation');
    expect(post.headers['If-Match']).toBe('5');
  });

});

describe('OrderDetailPage actions (extended)', () => {
  it('sends propose-change with checksum', async () => {
    respond([eventWire({ toState: 'accepted', orderVersion: 5 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Propose change' }));
    fireEvent.change(screen.getByLabelText('Change summary (required)'), { target: { value: 'update dosage' } });
    submitReason();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    const body = post.body as { changeSummary: string; contentChecksum: string };
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/propose-change');
    expect(body.changeSummary).toBe('update dosage');
    expect(body.contentChecksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('shows change response actions for change_pending and sends reject with reason', async () => {
    respond([eventWire({ toState: 'change_pending', orderVersion: 6 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject change' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'not acceptable' } });
    submitReason();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/change-response');
    expect(post.body).toEqual({ decision: 'reject', reason: 'not acceptable' });
  });

  it('sends accept-change without reason', async () => {
    respond([eventWire({ toState: 'change_pending', orderVersion: 6 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Accept change' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.body).toEqual({ decision: 'accept' });
  });

  it('shows cancellation response actions and sends decline with reason / confirm', async () => {
    respond([eventWire({ toState: 'cancellation_pending', orderVersion: 7 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Decline cancellation' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'still needed' } });
    submitReason();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.url).toBe('/api/v1/xch03/orders/order-001/cancellation-response');
    expect(post.body).toEqual({ decision: 'decline', reason: 'still needed' });
  });

  it('sends confirm cancellation without reason', async () => {
    respond([eventWire({ toState: 'cancellation_pending', orderVersion: 7 })]);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm cancellation' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    const post = posts()[0];
    if (!post) {throw new Error('missing post');}
    expect(post.body).toEqual({ decision: 'confirm' });
  });

  it('hides actions for forbidden role and for non-actionable state', async () => {
    respond([eventWire({ toState: 'requested' })]);
    wrap(<OrderDetailPage roleOverride="tenant_admin" />);
    expect(await screen.findByText(ordersText('en', 'noActions'))).toBeTruthy();
  });

  it('clears previous tenant data on tenant switch', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    const ui = <OrderDetailPage roleOverride="clinician" />;
    const content = (
      <RouterProvider patterns={['/orders/:id']} initialPath="/orders/order-001">
        {ui}
      </RouterProvider>
    );
    const { rerender } = render(element(content, alphaOrganizationId));
    expect(await screen.findByText('ORD-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'typed draft' } });
    rerender(element(content, betaOrganizationId));
    await waitFor(() => {
      const lastCall = sendMock.mock.calls[sendMock.mock.calls.length - 1];
      if (!lastCall) { throw new Error('missing call'); }
      expect((lastCall[0]).headers['X-Active-Organization']).toBe(betaOrganizationId);
    });
    expect(screen.queryByLabelText('Reason (required)')).toBeNull();
    expect(screen.queryByText('typed draft')).toBeNull();
  });

  it('falls back to session role when no override is supplied', async () => {
    respond([eventWire({ toState: 'requested' })]);
    wrap(<OrderDetailPage />);
    expect(await screen.findByText(ordersText('en', 'noActions'))).toBeTruthy();
  });

  it('falls back to empty id when no route provider is mounted', async () => {
    respond();
    wrap(<OrderDetailPage roleOverride="clinician" />, { withRouter: false });
    await screen.findByText('ORD-1');
    const firstCall = sendMock.mock.calls[0];
    if (!firstCall) {throw new Error('missing call');}
    const first = firstCall[0];
    expect(first.url).toBe('/api/v1/orders/');
  });

  it('cancel closes reason form and non-conflict command error is shown', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    handler = (descriptor) => {
      if (descriptor.method === 'POST') {return Promise.reject(transportFailure('server', 'corr-srv'));}
      return Promise.resolve(descriptor.url.includes('/history') ? [eventWire({ toState: 'requested', orderVersion: 3 })] : orderWire());
    };
    sendMock.mockImplementation((descriptor) => handler(descriptor));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'reason' } });
    // cancel clears form
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Reason (required)')).toBeNull();

    // trigger server error on accept
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText('corr-srv')).toBeTruthy();
  });

  it('registers beforeunload when typed work exists and cleans up', async () => {
    respond([eventWire({ toState: 'requested', orderVersion: 3 })]);
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'draft' } });
    await waitFor(() => expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function)));
    // trigger the handler
    const handlerEntry = addSpy.mock.calls.find((c) => c[0] === 'beforeunload');
    const warn = handlerEntry?.[1] as ((e: BeforeUnloadEvent) => void) | undefined;
    const preventDefault = vi.fn();
    const event = { preventDefault, returnValue: '' } as unknown as BeforeUnloadEvent;
    warn?.(event);
    expect(preventDefault).toHaveBeenCalled();
    // cleanup when reason cleared
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: '' } });
    await waitFor(() => expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function)));
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});
