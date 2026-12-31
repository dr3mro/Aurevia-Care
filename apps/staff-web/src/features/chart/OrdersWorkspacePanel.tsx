import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { useApi } from '../../api/useApi';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useRole } from '../../app/useRole';
import { listOrders } from '../orders/api';
import type { OrderWire } from '../orders/api';
import { DeliveryChoice } from '../orderentry/delivery/DeliveryChoice';
import type { SendResult } from '../orderentry/delivery/domain';
import { OrderEntryPanel } from '../orderentry/entry/OrderEntryPanel';
import type { CatalogItem, OrderDraftContent, SavedOrderDraft } from '../orderentry/entry/domain';
import {
  syntheticCatalog,
  syntheticFacilityId,
  syntheticSavedDraft,
} from '../orderentry/entry/fixtures';
import { OrdersTab } from '../orderentry/tracking/OrdersTab';
import type { OrderResultLink, TrackedOrder } from '../orderentry/tracking/domain';
import { chartText } from './messages';
import type { ChartEntryResponse } from './api';

/** Adapt an API order to the chart tracking row. */
function toTrackedOrder(order: OrderWire, organizationId: string): TrackedOrder {
  return {
    organizationId,
    id: order.id ?? '',
    display: order.orderCode ?? order.id ?? '',
    status: 'placed',
    delivery: null,
    result: null,
    cancelRequested: false,
  };
}

/** Seed a local draft for the active chart context. */
function draftFor(patientId: string, encounterId: string, organizationId: string): SavedOrderDraft {
  return {
    ...syntheticSavedDraft,
    organizationId,
    id: `draft-${organizationId}-${patientId}`,
    content: {
      ...syntheticSavedDraft.content,
      patientId,
      encounterId,
      facilityId: syntheticFacilityId,
      items: [],
      clinicalQuestion: '',
      preparationInstructions: '',
    },
  };
}

function toAllergies(allergies: readonly ChartEntryResponse[], organizationId: string) {
  return allergies
    .filter((entry) => entry.type === 'ALLERGY')
    .map((entry) => ({
      organizationId,
      id: entry.id,
      code: entry.mappedCode ?? entry.originalCode ?? '',
      originalText: entry.originalText,
      display: entry.mappedText ?? entry.originalText,
      source: entry.source,
      effectiveOn: entry.effectiveFrom ?? '',
      verification:
        entry.verification === 'VERIFIED' ? ('verified' as const) : ('unverified' as const),
      clinicalAuthor: entry.clinicalAuthor ?? '',
      enteredBy: entry.dataEntryActor,
    }));
}

/** Props for the routed chart Orders workspace. */
export interface OrdersWorkspacePanelProps {
  patientId: string;
  encounterId: string;
  allergies: readonly ChartEntryResponse[];
  catalog?: readonly CatalogItem[];
}

/** Orders workspace for the routed chart (XCH-01, WEB-09). */
export default function OrdersWorkspacePanel({
  patientId,
  encounterId,
  allergies,
  catalog = syntheticCatalog,
}: OrdersWorkspacePanelProps) {
  const organizationId = useActiveOrganization();
  const role = useRole();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [savedDraft, setSavedDraft] = useState<SavedOrderDraft>(() =>
    draftFor(patientId, encounterId, organizationId),
  );
  const [draftOrg, setDraftOrg] = useState(organizationId);
  if (draftOrg !== organizationId) {
    setDraftOrg(organizationId);
    setSavedDraft(draftFor(patientId, encounterId, organizationId));
  }
  const [deliveryMode, setDeliveryMode] =
    useState<SavedOrderDraft['content']['deliveryMode']>('both');
  const [sendResult, setSendResult] = useState<SendResult>({ state: 'idle' });
  const [localTracked, setLocalTracked] = useState<TrackedOrder[]>([]);
  const ordersResult = useApi(() => listOrders({}, organizationId), [organizationId]);
  const loadedTracked: TrackedOrder[] =
    ordersResult.status === 'ready'
      ? (ordersResult.data.items ?? [])
          .filter((order) => order.patientId === patientId)
          .map((order) => toTrackedOrder(order, organizationId))
      : [];
  const tracked = [...localTracked, ...loadedTracked];

  function handleSaveDraft(
    content: OrderDraftContent,
    expectedVersion: number,
  ): Promise<SavedOrderDraft> {
    const next: SavedOrderDraft = {
      organizationId,
      id: savedDraft.id,
      version: expectedVersion + 1,
      content,
    };
    setSavedDraft(next);
    setDeliveryMode(content.deliveryMode);
    setSendResult({ state: 'idle' });
    return Promise.resolve(next);
  }

  function handleConfirm(mode: typeof deliveryMode) {
    setDeliveryMode(mode);
    const names = savedDraft.content.items.map((item) => item.name).join(', ');
    setLocalTracked((current) => [
      {
        organizationId,
        id: `placed-${savedDraft.id}-${Date.now()}`,
        display: names !== '' ? names : savedDraft.id,
        status: 'placed',
        delivery:
          mode === 'print'
            ? null
            : {
                mode,
                deliveredAt: new Date().toISOString(),
                partnerReference: `PART-${savedDraft.version}`,
                timeZone: 'UTC',
              },
        result: null,
        cancelRequested: false,
      },
      ...current,
    ]);
    setSendResult({
      state: 'placed',
      timeline:
        mode === 'print'
          ? ['placed', 'printed']
          : mode === 'electronic'
            ? ['placed', 'transmitted', 'delivered']
            : ['placed', 'transmitted', 'delivered', 'printed'],
    });
  }

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <section
        aria-label={chartText(locale, 'orders')}
        style={{ display: 'grid', gap: tokens.spacing.md }}
      >
        {role === 'clinician' ? (
          <OrderEntryPanel
            organizationId={organizationId}
            patientLocalId={patientId}
            encounterLocalId={encounterId}
            facilityId={syntheticFacilityId}
            role={role}
            catalog={catalog}
            allergies={toAllergies(allergies, organizationId)}
            activeOrders={[]}
            savedDraft={savedDraft}
            onSaveDraft={handleSaveDraft}
            onReload={() => Promise.resolve(savedDraft)}
          />
        ) : null}
        {role === 'clinician' ? (
          <DeliveryChoice
            organizationId={organizationId}
            partnerName="Synthetic Lab Partner"
            mode={deliveryMode}
            result={sendResult}
            onConfirm={handleConfirm}
            onChangeMode={setDeliveryMode}
            onRetry={() => setSendResult({ state: 'idle' })}
            onReconcile={() => setSendResult({ state: 'idle' })}
            onOpenPrintPreview={() => undefined}
          />
        ) : null}
        <OrdersTab
          organizationId={organizationId}
          orders={tracked}
          role={role}
          onCancel={(order) => {
            setLocalTracked((current) =>
              current.map((item) =>
                item.id === order.id
                  ? { ...item, status: 'cancelled', cancelRequested: false }
                  : item,
              ),
            );
            return Promise.resolve();
          }}
          onAmend={() => Promise.resolve()}
          onOpenResult={(_result: OrderResultLink) => undefined}
        />
      </section>
    </div>
  );
}
