/**
 * Edge-case acceptance for the data-backed patient tabs (PAT-01, UX-01).
 *
 * Proves the installed pages keep existing behavior for long/Arabic content,
 * right-to-left large-window layout, large text, slow/offline transport, and
 * 401/403/409/500 failures shown in words. Synthetic data only; no logs.
 */
import { jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { TransportError } from '../api/transport';
import type { Transport } from '../api/transport';

import type { Locale } from './messages';
import {
  AppointmentListPage,
  ConversationInboxPage,
  ReleasedReportsPage,
} from './patientPages';
import type { PatientPageProps } from './patientPages';

/** Safe-area insets used by the headless safe-area mock for layout assertions. */
const mockInsets = { top: 12, right: 24, bottom: 36, left: 48 };

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

/** Long Arabic text to prove long/RTL content renders without truncation logic changes. */
const longArabic = 'موعد متابعة طويل جدًا مع ملاحظات عربية مطولة للتأكد من عرض النص الكامل دون فقدان';
/** Long Latin text mixed in to prove long content renders. */
const longLatin = 'Synthetic long facility name for layout resilience and readable wrapping 1234567890';

/** Synthetic appointment payload carrying long Arabic/Latin values in rendered fields. */
const appointmentPayload = [{
  id: 'apt-edge-1',
  version: 1,
  patientId: 'synthetic-patient',
  facilityCode: longLatin,
  facilityTimeZone: 'Asia/Riyadh',
  startsAt: '2026-11-21T10:00:00Z',
  status: 'booked',
  confirmationEnabled: true,
  confirmedAt: null,
}];

/** Synthetic released-report payload. */
const reportPayload = [{
  reportId: 'report-edge-1',
  revision: 1,
  issuingOrganization: 'عيادة اصطناعية للتقارير الطويلة',
  effectiveDate: '2026-11-20',
  language: 'ar',
  correctionReason: null,
  supersedesRevision: null,
}];

/** Synthetic inbox payload carrying a long Arabic topic rendered by the row. */
const longArabicUnit = 'وحدة المتابعة الاصطناعية طويلة جدا للاختبار مع نص عربي ممتد';
const inboxPayload = {
  entries: [{
    conversation: {
      id: 'conv-edge-1',
      version: 1,
      patientId: 'synthetic-patient',
      patientSubject: 'synthetic-subject',
      unitKey: longArabicUnit,
      connectionId: 'conn-edge-1',
      topic: longArabic,
      state: 'awaiting_staff',
      assigneeSubject: null,
      patientReadSequence: 0,
      staffReadSequence: 1,
      createdAt: '2026-11-21T10:00:00Z',
    },
    unreadCount: 1,
  }],
};

/** Build an inert transport whose GET is controlled by the test. */
function fakeTransport(get: () => Promise<unknown>): Transport {
  return {
    get: jest.fn(get) as Transport['get'],
    post: jest.fn(async () => undefined) as Transport['post'],
    put: jest.fn(async () => undefined) as Transport['put'],
  };
}

interface PageCase {
  readonly name: string;
  readonly page: (props: PatientPageProps) => ReactElement;
  readonly pageId: string;
  readonly payload: unknown;
  readonly emptyPayload: unknown;
  readonly readyMarker: string;
}

const pageCases: readonly PageCase[] = [
  {
    name: 'appointments',
    page: AppointmentListPage,
    pageId: 'appointments',
    payload: appointmentPayload,
    emptyPayload: [],
    readyMarker: 'appointment-list',
  },
  {
    name: 'reports',
    page: ReleasedReportsPage,
    pageId: 'reports',
    payload: reportPayload,
    emptyPayload: [],
    readyMarker: 'released-reports',
  },
  {
    name: 'conversations',
    page: ConversationInboxPage,
    pageId: 'conversations',
    payload: inboxPayload,
    emptyPayload: { entries: [] },
    readyMarker: 'conversation-inbox',
  },
];

/** Flatten a style prop for structural assertions. */
function flattenedStyle(node: { props: { style?: StyleProp<ViewStyle> } }): ViewStyle {
  return StyleSheet.flatten(node.props.style) ?? {};
}

/** Render one page with synthetic props. */
async function renderPage(
  pageCase: PageCase,
  transport: Transport,
  locale: Locale,
  onSessionExpired: () => void = () => undefined,
) {
  const props: PatientPageProps = {
    transport,
    locale,
    organizationId: 'synthetic-organization',
    patientId: 'synthetic-patient',
    onSessionExpired,
  };
  return render(createElement(pageCase.page, props));
}

/** Read the screen's ready marker by test id or accessibility label. */
function readyMarker(view: { getByTestId: (id: string) => unknown; getByLabelText: (label: string) => unknown }, marker: string): unknown {
  return marker === 'released-reports'
    ? view.getByLabelText(marker)
    : view.getByTestId(marker);
}

describe('patient pages edge cases (PAT-01, UX-01)', () => {
  beforeEach(() => {
    jest.spyOn(Dimensions, 'get').mockImplementation(() => ({
      width: 390, height: 800, scale: 2, fontScale: 1,
    }));
    jest.spyOn(Dimensions, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(pageCases)('$name keeps the loading state visible while the request is slow/pending', async (pageCase) => {
    const view = await renderPage(pageCase, fakeTransport(() => new Promise<unknown>(() => undefined)), 'en');
    expect(view.getByTestId('screen-loading')).toBeTruthy();
    expect(view.getByText('Loading…')).toBeTruthy();
  });

  it.each(pageCases)('$name shows offline words when the request times out', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('timeout', {}); }),
      'en',
    );
    await waitFor(() => expect(view.getByTestId('screen-offline')).toBeTruthy());
    expect(view.getByText('You appear to be offline. Please try again.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows offline words when the network is unavailable', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('network', {}); }),
      'en',
    );
    await waitFor(() => expect(view.getByTestId('screen-offline')).toBeTruthy());
    expect(view.getByText('You appear to be offline. Please try again.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows session-expired words and calls onSessionExpired on 401', async (pageCase) => {
    const onSessionExpired = jest.fn();
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('unauthenticated', {}); }),
      'en',
      onSessionExpired,
    );
    await waitFor(() => expect(view.getByTestId('screen-session-expired')).toBeTruthy());
    expect(view.getByText('Your session has expired. Please sign in again.')).toBeTruthy();
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  });

  it.each(pageCases)('$name shows generic error words on 403 forbidden', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('forbidden', {}); }),
      'en',
    );
    await waitFor(() => expect(view.getByTestId('screen-error')).toBeTruthy());
    expect(view.getByText('We could not load this information. Please try again.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows generic error words on 409 conflict', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('conflict', {}); }),
      'en',
    );
    await waitFor(() => expect(view.getByTestId('screen-error')).toBeTruthy());
    expect(view.getByText('We could not load this information. Please try again.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows generic error words on 500 server error', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('server', {}); }),
      'en',
    );
    await waitFor(() => expect(view.getByTestId('screen-error')).toBeTruthy());
    expect(view.getByText('We could not load this information. Please try again.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows Arabic loading words while pending', async (pageCase) => {
    const view = await renderPage(pageCase, fakeTransport(() => new Promise<unknown>(() => undefined)), 'ar');
    expect(view.getByTestId('screen-loading')).toBeTruthy();
    expect(view.getByText('جارٍ التحميل…')).toBeTruthy();
  });

  it.each(pageCases)('$name shows Arabic error words on server failure', async (pageCase) => {
    const view = await renderPage(
      pageCase,
      fakeTransport(async () => { throw new TransportError('server', {}); }),
      'ar',
    );
    await waitFor(() => expect(view.getByTestId('screen-error')).toBeTruthy());
    expect(view.getByText('تعذّر تحميل هذه المعلومات. يُرجى المحاولة مرة أخرى.')).toBeTruthy();
  });

  it.each(pageCases)('$name shows Arabic empty words for an empty projection', async (pageCase) => {
    const view = await renderPage(pageCase, fakeTransport(async () => pageCase.emptyPayload), 'ar');
    await waitFor(() => expect(view.getByTestId('screen-empty')).toBeTruthy());
    const expectedEmpty: Record<string, string> = {
      appointments: 'لا توجد مواعيد',
      reports: 'لا توجد تقارير مُصدرّة',
      conversations: 'لا توجد محادثات',
    };
    expect(view.getByText(expectedEmpty[pageCase.name] ?? '')).toBeTruthy();
  });

  it('renders an appointment row with long content without breaking the screen', async () => {
    const view = await renderPage(pageCases[0]!, fakeTransport(async () => appointmentPayload), 'en');
    await waitFor(() => expect(view.getByTestId('appointment-list')).toBeTruthy());
    // Status is rendered; the long facilityCode payload is accepted and the row stays visible.
    expect(view.getByTestId('status-apt-edge-1')).toBeTruthy();
    expect(view.getByText('booked')).toBeTruthy();
  });

  it('renders long Arabic conversation unit content', async () => {
    const view = await renderPage(pageCases[2]!, fakeTransport(async () => inboxPayload), 'ar');
    await waitFor(() => expect(readyMarker(view, 'conversation-inbox')).toBeTruthy());
    expect(view.getByText(longArabicUnit)).toBeTruthy();
  });

  it.each(pageCases)('$name mirrors frame direction and safe-area padding on a large Arabic RTL window at 200% text', async (pageCase) => {
    jest.spyOn(Dimensions, 'get').mockImplementation(() => ({
      width: 1024, height: 900, scale: 2, fontScale: 2,
    }));
    const view = await renderPage(pageCase, fakeTransport(async () => pageCase.payload), 'ar');
    await waitFor(() => expect(readyMarker(view, pageCase.readyMarker)).toBeTruthy());

    const frame = flattenedStyle(view.getByTestId(`${pageCase.pageId}-frame`));
    expect(frame.paddingStart).toBe(mockInsets.right);
    expect(frame.paddingEnd).toBe(mockInsets.left);
    expect(frame.paddingTop).toBe(mockInsets.top);
    expect(frame.paddingBottom).toBe(mockInsets.bottom);
    expect(frame.height).toBeUndefined();
    expect(frame.maxHeight).toBeUndefined();

    const panes = flattenedStyle(view.getByTestId(`${pageCase.pageId}-panes`));
    expect(panes.flexDirection).toBe('row');
    expect(panes.direction).toBe('rtl');

    const column = flattenedStyle(view.getByTestId(`${pageCase.pageId}-column`));
    expect(column.maxWidth).toBe(1120);
    expect(column.alignSelf).toBe('center');
  });

  it.each(pageCases)('$name keeps frame layout without clipping on a compact large-text window', async (pageCase) => {
    jest.spyOn(Dimensions, 'get').mockImplementation(() => ({
      width: 390, height: 800, scale: 2, fontScale: 2,
    }));
    const view = await renderPage(pageCase, fakeTransport(async () => pageCase.payload), 'en');
    await waitFor(() => expect(readyMarker(view, pageCase.readyMarker)).toBeTruthy());

    const frame = flattenedStyle(view.getByTestId(`${pageCase.pageId}-frame`));
    expect(frame.height).toBeUndefined();
    expect(frame.maxHeight).toBeUndefined();
    const column = flattenedStyle(view.getByTestId(`${pageCase.pageId}-column`));
    expect(column.height).toBeUndefined();
    expect(column.maxHeight).toBeUndefined();
  });
});
