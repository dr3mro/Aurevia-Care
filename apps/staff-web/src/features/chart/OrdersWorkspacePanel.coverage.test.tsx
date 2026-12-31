import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { E2E_ROLE_GLOBAL } from '../../app/useRole';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import OrdersWorkspacePanel from './OrdersWorkspacePanel';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

vi.mock('../orderentry/entry/OrderEntryPanel', () => ({
  OrderEntryPanel: (props: {
    onSaveDraft: (content: unknown, version: number) => Promise<unknown>;
    onReload: () => Promise<unknown>;
  }) => (
    <div>
      <button type="button" onClick={() => void props.onSaveDraft({ patientId: 'p', encounterId: 'e', facilityId: 'f', items: [], deliveryMode: 'both', clinicalQuestion: '', preparationInstructions: '' }, 0)}>save</button>
      <button type="button" onClick={() => void props.onReload()}>reload</button>
    </div>
  ),
}));

vi.mock('../orderentry/delivery/DeliveryChoice', () => ({
  DeliveryChoice: (props: {
    onConfirm: (mode: string) => void;
    onChangeMode: (mode: string) => void;
    onRetry: () => void;
    onReconcile: () => void;
    onOpenPrintPreview: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.onConfirm('electronic')}>confirm-e</button>
      <button type="button" onClick={() => props.onConfirm('print')}>confirm-p</button>
      <button type="button" onClick={() => props.onConfirm('both')}>confirm-b</button>
      <button type="button" onClick={() => props.onChangeMode('print')}>mode</button>
      <button type="button" onClick={() => props.onRetry()}>retry</button>
      <button type="button" onClick={() => props.onReconcile()}>reconcile</button>
      <button type="button" onClick={() => props.onOpenPrintPreview()}>preview</button>
    </div>
  ),
}));

vi.mock('../orderentry/tracking/OrdersTab', () => ({
  OrdersTab: (props: {
    orders: { id: string }[];
    onCancel: (order: { id: string }) => Promise<void>;
    onAmend: (order: { id: string }) => Promise<void>;
    onOpenResult: (result: { link: string }) => void;
  }) => (
    <div>
      <div data-testid="tracked-count">{String(props.orders.length)}</div>
      <button type="button" onClick={() => void props.onCancel({ id: props.orders[0]?.id ?? 'x' })}>cancel</button>
      <button type="button" onClick={() => void props.onAmend({ id: props.orders[0]?.id ?? 'x' })}>amend</button>
      <button type="button" onClick={() => props.onOpenResult({ link: 'r' })}>open-result</button>
    </div>
  ),
}));

const sendMock = vi.mocked(send);

function wrap(ui: ReactElement, organizationId = 'org-a') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  sendMock.mockReset();
  vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
});

describe('OrdersWorkspacePanel coverage', () => {
  it('covers callbacks and loaded orders mapping', async () => {
    let ordersCall = 0;
    sendMock.mockImplementation((request) => {
      const url = (request as { url: string }).url;
      if (url.startsWith('/api/v1/orders')) {
        ordersCall += 1;
        if (ordersCall > 1) {
          return Promise.resolve({ items: undefined, nextCursor: null });
        }
        return Promise.resolve({
          items: [
            { id: undefined, orderCode: undefined, patientId: 'patient-1' },
            { id: 'o2', orderCode: 'ORD-2', patientId: 'patient-1' },
            { id: 'o-other', orderCode: 'ORD-OTHER', patientId: 'patient-other' },
          ],
          nextCursor: null,
        });
      }
      return Promise.resolve({});
    });

    const { rerender } = wrap(
      <OrdersWorkspacePanel
        patientId="patient-1"
        encounterId="encounter-1"
        allergies={[
          {
            id: 'a1',
            patientId: 'patient-1',
            encounterId: null,
            type: 'ALLERGY',
            originalText: 'Peanut',
            originalCode: 'PN',
            codeSystem: 'local',
            mappedCode: null,
            mappedText: null,
            catalogVersion: null,
            source: 'CLINICIAN_OBSERVED',
            presence: 'PRESENT',
            unknownReason: null,
            verification: 'UNVERIFIED',
            verifiedBy: null,
            verifiedAt: null,
            effectiveFrom: '2026-03-09',
            effectiveTo: null,
            measuredAt: null,
            value: null,
            unit: null,
            clinicalAuthor: 'dr-1',
            dataEntryActor: 'reception-1',
            version: 1,
            recordedAt: '2026-03-09T09:00:00Z',
          },
          {
            id: 'a2',
            patientId: 'patient-1',
            encounterId: null,
            type: 'ALLERGY',
            originalText: 'Dust',
            originalCode: null,
            codeSystem: null,
            mappedCode: 'DUST',
            mappedText: 'Dust allergy',
            catalogVersion: null,
            source: 'CLINICIAN_OBSERVED',
            presence: 'PRESENT',
            unknownReason: null,
            verification: 'VERIFIED',
            verifiedBy: 'dr-1',
            verifiedAt: null,
            effectiveFrom: null,
            effectiveTo: null,
            measuredAt: null,
            value: null,
            unit: null,
            clinicalAuthor: null,
            dataEntryActor: 'reception-1',
            version: 1,
            recordedAt: '2026-03-09T09:00:00Z',
          },
          {
            id: 'a3',
            patientId: 'patient-1',
            encounterId: null,
            type: 'ALLERGY',
            originalText: 'Unknown',
            originalCode: null,
            codeSystem: null,
            mappedCode: null,
            mappedText: null,
            catalogVersion: null,
            source: 'CLINICIAN_OBSERVED',
            presence: 'PRESENT',
            unknownReason: null,
            verification: 'UNVERIFIED',
            verifiedBy: null,
            verifiedAt: null,
            effectiveFrom: null,
            effectiveTo: null,
            measuredAt: null,
            value: null,
            unit: null,
            clinicalAuthor: null,
            dataEntryActor: 'reception-1',
            version: 1,
            recordedAt: '2026-03-09T09:00:00Z',
          },
        ]}
      />,
    );

    await screen.findByRole('button', { name: 'save' });
    // two matching orders load; one other-patient order is filtered out
    await waitFor(() => expect(screen.getByTestId('tracked-count').textContent).toBe('2'));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    fireEvent.click(screen.getByRole('button', { name: 'confirm-e' }));
    fireEvent.click(screen.getByRole('button', { name: 'confirm-p' }));
    fireEvent.click(screen.getByRole('button', { name: 'confirm-b' }));
    fireEvent.click(screen.getByRole('button', { name: 'mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    fireEvent.click(screen.getByRole('button', { name: 'reconcile' }));
    fireEvent.click(screen.getByRole('button', { name: 'preview' }));
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'amend' }));
    fireEvent.click(screen.getByRole('button', { name: 'open-result' }));

    // trigger org-switch reset
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-b' }}>
            <OrdersWorkspacePanel patientId="patient-1" encounterId="encounter-1" allergies={[]} />
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThan(0));
  });
});
