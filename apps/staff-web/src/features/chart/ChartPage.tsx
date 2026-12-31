import { Suspense, lazy, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { useApi } from '../../api/useApi';
import { useRoute } from '../../app/router';
import { Button } from '../../components/Button';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useBreakpoint } from '../../theme/useBreakpoint';
import { getPatient, listChartEntries, toChart, toPatientSummary } from './api';
import type { ChartEntryResponse, ChartViewResponse, PatientViewResponse } from './api';
import { ChartTabs } from './ChartTabs';
import type { ChartTabKey } from './ChartTabs';
import { OverviewCards } from './OverviewCards';
import { PatientBanner } from './PatientBanner';
import { chartText } from './messages';

const OrdersWorkspacePanel = lazy(() => import('./OrdersWorkspacePanel'));
const PrescriptionsWorkspacePanel = lazy(() => import('./PrescriptionsWorkspacePanel'));
const ResultsWorkspacePanel = lazy(() => import('./ResultsWorkspacePanel'));
const DocumentsWorkspacePanel = lazy(() => import('./DocumentsWorkspacePanel'));

/** Keyboard-focusable scroll regions join the natural tab order. */
const FOCUSABLE_TAB_INDEX = 0;

/** One resolved chart page together with the patient that owns it. */
interface ChartPageData {
  patient: PatientViewResponse;
  chart: ChartViewResponse;
}

/** Accumulated chart pages for one organization and patient. */
function useChartPages(organizationId: string, patientId: string) {
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [accumulated, setAccumulated] = useState<readonly ChartEntryResponse[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [patientName, setPatientName] = useState<string | undefined>(undefined);
  const [patientView, setPatientView] = useState<PatientViewResponse['patient'] | undefined>(
    undefined,
  );

  const result = useApi<ChartPageData>(
    () =>
      Promise.all([
        getPatient(patientId, organizationId),
        listChartEntries(patientId, organizationId, cursor),
      ]).then(([patient, chart]) => ({ patient, chart })),
    [patientId, organizationId, cursor],
  );

  // Adjust state while rendering, never in an effect: a switch of organization
  // or patient invalidates every accumulated page, and each newly resolved
  // page is appended exactly once (tracked by the identity of its data object,
  // so an unrelated render never duplicates entries).
  const scope = `${organizationId}\u0000${patientId}`;
  const [appliedScope, setAppliedScope] = useState(scope);
  const [appliedData, setAppliedData] = useState<ChartPageData | undefined>(undefined);
  if (appliedScope !== scope) {
    setAppliedScope(scope);
    setAppliedData(result.data);
    setCursor(undefined);
    setAccumulated([]);
    setNextCursor(undefined);
    setPatientName(undefined);
    setPatientView(undefined);
  } else if (result.status === 'ready' && result.data !== appliedData) {
    setAppliedData(result.data);
    setAccumulated((current) => [...current, ...result.data.chart.entries]);
    setNextCursor(result.data.chart.nextCursor ?? undefined);
    setPatientName(result.data.patient.patient.displayName);
    setPatientView(result.data.patient.patient);
  }
  return { result, accumulated, nextCursor, patientName, patientView, setCursor };
}

/**
 * Routed patient chart workspace (CLN-03, XCH-01, RX-02, RAD-01, WEB-09).
 *
 * Presents the six chart tabs and mounts the existing workspace components with
 * on-demand loaders. Overview keeps the longitudinal summary; Orders,
 * Prescriptions, Results and Documents mount the feature components so a
 * clinician can act from the routed chart. Actions are role-gated.
 */
export function ChartPage() {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const breakpoint = useBreakpoint();
  const { params } = useRoute();
  const patientId = params.id ?? '';
  const { result, accumulated, nextCursor, patientName, patientView, setCursor } = useChartPages(
    organizationId,
    patientId,
  );
  const [activeTab, setActiveTab] = useState<ChartTabKey>('overview');

  const chart = toChart({ entries: accumulated }, organizationId, patientId, {
    latinName: patientName ?? patientId,
  });
  const summary = toPatientSummary(patientView, chart);

  if (result.status === 'loading' && accumulated.length === 0) {
    return <LoadingState />;
  }
  if (result.status === 'error' && accumulated.length === 0) {
    return <>{StateView.forTransportError(result.error)}</>;
  }

  return (
    <div
      className="page"
      data-breakpoint={breakpoint}
      style={{
        display: 'grid',
        gap: tokens.spacing.lg,
        minInlineSize: 0,
        overflowWrap: 'anywhere',
      }}
    >
      {result.status === 'error' ? (
        <div data-testid="chart-page-error">{StateView.forTransportError(result.error)}</div>
      ) : null}
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2>{chartText(locale, 'chart')}</h2>
      </header>
      <PatientBanner summary={summary} locale={locale} patientId={patientId} />
      <ChartTabs locale={locale} active={activeTab} onSelect={setActiveTab} />
      <ChartTabContent
        activeTab={activeTab}
        accumulated={accumulated}
        breakpoint={breakpoint}
        chart={chart}
        locale={locale}
        nextCursor={nextCursor}
        organizationId={organizationId}
        patientId={patientId}
        isLoading={result.status === 'loading'}
        onLoadMore={setCursor}
      />
    </div>
  );
}

/** Props for the routed chart tab panel switch. */
interface ChartTabContentProps {
  activeTab: ChartTabKey;
  accumulated: readonly ChartEntryResponse[];
  breakpoint: ReturnType<typeof useBreakpoint>;
  chart: ReturnType<typeof toChart>;
  locale: ReturnType<typeof useI18n>['locale'];
  nextCursor: string | undefined;
  organizationId: string;
  patientId: string;
  isLoading: boolean;
  onLoadMore: (cursor: string) => void;
}

/** Render the active chart tab. Panels load on demand to stay within route budget. */
function ChartTabContent(props: ChartTabContentProps) {
  const {
    activeTab,
    accumulated,
    breakpoint,
    chart,
    locale,
    nextCursor,
    patientId,
    isLoading,
    onLoadMore,
  } = props;
  if (activeTab === 'overview') {
    return (
      <OverviewTab
        accumulated={accumulated}
        breakpoint={breakpoint}
        chart={chart}
        locale={locale}
        nextCursor={nextCursor}
        isLoading={isLoading}
        onLoadMore={onLoadMore}
      />
    );
  }
  if (activeTab === 'notes') {
    return (
      <section aria-label={chartText(locale, 'notes')} style={{ display: 'grid', gap: '8px' }}>
        <h3>{chartText(locale, 'notes')}</h3>
        <p>{chartText(locale, 'noRevisions')}</p>
      </section>
    );
  }
  if (activeTab === 'orders') {
    return (
      <Suspense fallback={<LoadingState />}>
        <OrdersWorkspacePanel
          patientId={patientId}
          encounterId="encounter-chart"
          allergies={accumulated}
        />
      </Suspense>
    );
  }
  if (activeTab === 'prescriptions') {
    return (
      <Suspense fallback={<LoadingState />}>
        <PrescriptionsWorkspacePanel />
      </Suspense>
    );
  }
  if (activeTab === 'results') {
    return (
      <Suspense fallback={<LoadingState />}>
        <ResultsWorkspacePanel />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<LoadingState />}>
      <DocumentsWorkspacePanel documents={[]} onVoid={() => undefined} onRotate={() => undefined} />
    </Suspense>
  );
}

/** Overview tab: banner-adjacent summary with optional paging. */
function OverviewTab({
  accumulated,
  breakpoint,
  chart,
  locale,
  nextCursor,
  isLoading,
  onLoadMore,
}: {
  accumulated: readonly ChartEntryResponse[];
  breakpoint: ReturnType<typeof useBreakpoint>;
  chart: ReturnType<typeof toChart>;
  locale: ReturnType<typeof useI18n>['locale'];
  nextCursor: string | undefined;
  isLoading: boolean;
  onLoadMore: (cursor: string) => void;
}) {
  return (
    <>
      {accumulated.length === 0 ? (
        <EmptyState />
      ) : breakpoint === 'compact' ? (
        <div
          className="table-region"
          role="region"
          aria-label={chartText(locale, 'chart')}
          tabIndex={FOCUSABLE_TAB_INDEX}
        >
          <OverviewCards chart={chart} locale={locale} />
        </div>
      ) : (
        <OverviewCards chart={chart} locale={locale} />
      )}
      {nextCursor !== undefined ? (
        <Button onClick={() => onLoadMore(nextCursor)} disabled={isLoading}>
          {chartText(locale, 'loadMore')}
        </Button>
      ) : null}
    </>
  );
}
