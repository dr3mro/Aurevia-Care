/**
 * Edge-case rendering tests for ReleasedReportsScreen (PAT-01, UX-01, PAT-02).
 *
 * These cases cover long/Arabic content, RTL layout, large system text,
 * and human-readable error states the presentational screen can display today.
 * The screen does not fetch, map HTTP codes, hold text input, or use AppState;
 * those requested cases are recorded as N/A in the task notes, not fabricated.
 * All data is synthetic.
 */
import { jest } from '@jest/globals';
import type { ReactElement } from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { render } from '@testing-library/react-native';

import { ReleasedReportsScreen } from './ReleasedReportsScreen';
import type { ReleasedReport } from './types';

const insets: EdgeInsets = { top: 24, right: 32, bottom: 40, left: 48 };

type WindowSize = { width: number; height: number; scale: number; fontScale: number };

let mockWindow: WindowSize = { width: 390, height: 844, scale: 2, fontScale: 1 };
let mockInsets: EdgeInsets = insets;

jest.mock('react-native-safe-area-context', () => {
  const react = jest.requireActual('react') as typeof import('react');
  return { SafeAreaInsetsContext: react.createContext<EdgeInsets | null>(null) };
});

/** Rendered view returned by the module's async testing-library render. */
type RenderedView = Awaited<ReturnType<typeof render>>;

/** Renders with a synthetic safe-area context so inset mirroring is observable. */
async function renderScreen(screen: ReactElement, withInsets = true): Promise<RenderedView> {
  return await render(
    withInsets ? (
      <SafeAreaInsetsContext.Provider value={mockInsets}>{screen}</SafeAreaInsetsContext.Provider>
    ) : (
      screen
    ),
  );
}

/** A rendered node in the React test tree. */
interface RenderedNode {
  readonly props?: Readonly<Record<string, unknown>>;
  readonly children?: readonly (RenderedNode | string | null)[] | null;
}

/** Collects every rendered node in DOM order for layout assertions. */
function renderedNodes(view: RenderedView): RenderedNode[] {
  const nodes: RenderedNode[] = [];
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const current = node as RenderedNode;
    nodes.push(current);
    for (const child of current.children ?? []) {
      walk(child);
    }
  };
  walk(view.toJSON());
  return nodes;
}

/** Asserts 200% text scale does not truncate or cap text below the system scale. */
function expectReflowAtTwoHundredPercent(view: RenderedView): void {
  for (const node of renderedNodes(view)) {
    expect(node.props?.numberOfLines).toBeUndefined();
    expect(node.props?.adjustsFontSizeToFit).not.toBe(true);
    if (node.props?.maxFontSizeMultiplier !== undefined) {
      expect(node.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(2);
    }
  }
}

describe('ReleasedReportsScreen edge cases (PAT-01, UX-01)', () => {
  beforeEach(() => {
    mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
    mockInsets = insets;
    jest.spyOn(Dimensions, 'get').mockImplementation(() => mockWindow);
    jest.spyOn(Dimensions, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders very long Arabic and English report text without losing content', async () => {
    const longEnglish = 'Synthetic long clinical report title '.repeat(8).trim();
    const longOrganization = 'Synthetic community hospital organization '.repeat(4).trim();
    const longReason = 'corrected synthetic value with detailed explanation '.repeat(4).trim();
    const longReference = '4.0 to 5.6 mmol/L repeated reference '.repeat(3).trim();
    const arabicReport: ReleasedReport = {
      reportId: 'report-long-ar',
      revision: 12,
      issuingOrganization: `${longOrganization} مستشفى المجتمع الاصطناعي`,
      effectiveDate: '2026-06-10',
      language: 'ar',
      correctionReason: `${longReason} سبب التصحيح المطول`,
      supersedesRevision: 11,
      title: `${longEnglish} تقرير نتائج المختبر المطول`,
      result: {
        label: 'مؤشر اصطناعي طويل جدا لنتيجة الفحص',
        value: '6.9 % قيمة مختبرية طويلة',
        referenceRange: `${longReference} المدى المرجعي`,
      },
    };

    const view = await renderScreen(
      <ReleasedReportsScreen reports={[arabicReport]} error={null} onDownload={() => undefined} locale="ar" />,
    );

    expect(view.getByLabelText('report-title')).toHaveTextContent(/Synthetic long clinical report title/);
    expect(view.getByLabelText('report-title')).toHaveTextContent(/تقرير نتائج المختبر المطول/);
    expect(view.getByLabelText('issuer')).toHaveTextContent(/Synthetic community hospital organization/);
    expect(view.getByLabelText('issuer')).toHaveTextContent(/مستشفى المجتمع الاصطناعي/);
    expect(view.getByLabelText('effective-date')).toHaveTextContent('2026-06-10');
    expect(view.getByLabelText('revision')).toHaveTextContent(/12/);
    expect(view.getByLabelText('correction')).toHaveTextContent(/corrected synthetic value with detailed explanation/);
    expect(view.getByLabelText('correction')).toHaveTextContent(/سبب التصحيح المطول/);
    expect(view.getByLabelText('result-label')).toHaveTextContent(/مؤشر اصطناعي طويل جدا لنتيجة الفحص/);
    expect(view.getByLabelText('result-value')).toHaveTextContent(/6\.9 % قيمة مختبرية طويلة/);
    expect(view.getByLabelText('result-value')).toHaveTextContent(/4\.0 to 5\.6 mmol\/L repeated reference/);
    expect(view.getByLabelText('result-value')).toHaveTextContent(/المدى المرجعي/);
    expect(view.getByLabelText('language')).toHaveTextContent('RTL');
    expect(view.getByLabelText('report-report-long-ar').props.style.direction).toBe('rtl');
  });

  it('renders Arabic RTL layout with mirrored safe-area insets', async () => {
    mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 1 };
    const arabicReport: ReleasedReport = {
      reportId: 'report-rtl',
      revision: 2,
      issuingOrganization: 'عيادة اصطناعية',
      effectiveDate: '2026-06-10',
      language: 'ar',
      correctionReason: null,
      supersedesRevision: null,
      title: 'تقرير مختبر',
      result: { label: 'الهيموغلوبين', value: '13.2 g/dL', referenceRange: '12.0 to 15.5' },
    };

    const view = await renderScreen(
      <ReleasedReportsScreen
        reports={[arabicReport]}
        error={null}
        onDownload={() => undefined}
        locale="ar"
        showTabBar
        activeTab="reports"
      />,
    );

    const content = view.getByTestId('reports-content');
    expect(content.props.style.paddingStart).toBe(insets.right);
    expect(content.props.style.paddingEnd).toBe(insets.left);
    expect(content.props.style.paddingTop).toBe(insets.top);
    expect(content.props.style.paddingBottom).toBe(insets.bottom);
    expect(view.getByLabelText('report-report-rtl').props.style.direction).toBe('rtl');
    expect(view.getByTestId('report-panes-report-rtl').props.style.flexDirection).toBe('row');
    expect(view.getByTestId('released-reports-title')).toHaveTextContent('التقارير');
    expect(view.getByLabelText('download-check')).toBeTruthy();
    expect(view.getByTestId('download-report-rtl').props.accessibilityLabel).toBe('تنزيل PDF');
  });

  it('reflows at 200% system text size without truncation or capped font scaling', async () => {
    mockWindow = { width: 390, height: 844, scale: 2, fontScale: 2 };
    const report: ReleasedReport = {
      reportId: 'report-large-text',
      revision: 3,
      issuingOrganization: 'Synthetic Clinic With A Long Name For Large Text',
      effectiveDate: '2026-06-10',
      language: 'en',
      correctionReason: 'corrected synthetic value',
      supersedesRevision: 2,
      title: 'Synthetic panel with a long title for large text',
      result: { label: 'Synthetic marker', value: '6.9 %', referenceRange: '4.0 to 5.6' },
    };

    const view = await renderScreen(
      <ReleasedReportsScreen reports={[report]} error={null} onDownload={() => undefined} locale="en" />,
    );

    expect(view.getByLabelText('report-title')).toHaveTextContent(/Synthetic panel with a long title for large text/);
    expect(view.getByLabelText('correction')).toHaveTextContent(/Corrected revision 2/);
    expectReflowAtTwoHundredPercent(view);
    expect(view.getByTestId('pills-report-large-text').props.style).toEqual(
      expect.objectContaining({ flexWrap: 'wrap' }),
    );
    expect(view.getByTestId('report-panes-report-large-text').props.style.columnGap).toBe(
      Math.round(16 * mockWindow.fontScale),
    );
  });

  it('shows a human-readable offline error message', async () => {
    const view = await renderScreen(
      <ReleasedReportsScreen
        reports={[]}
        error="You are offline. Check your connection and try again."
        onDownload={() => undefined}
        locale="en"
      />,
    );

    expect(view.getByLabelText('report-error')).toHaveTextContent(
      'You are offline. Check your connection and try again.',
    );
    expect(view.queryByLabelText('no-reports')).toBeNull();
  });

  it.each([
    'You need to sign in again to view your reports.',
    'You do not have access to these reports.',
    'This report changed. Please refresh and try again.',
    'Something went wrong. Please try again later.',
  ])('shows a human-readable error message: %s', async (message) => {
    const view = await renderScreen(
      <ReleasedReportsScreen reports={[]} error={message} onDownload={() => undefined} locale="en" />,
    );

    expect(view.getByLabelText('report-error')).toHaveTextContent(message);
    expect(view.queryByLabelText('no-reports')).toBeNull();
  });
});
