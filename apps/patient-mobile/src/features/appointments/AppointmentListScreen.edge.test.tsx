/**
 * PAT-01, UX-01: edge-case evidence for the patient appointment list.
 *
 * These cases prove behavior the screen already has today: long and
 * mixed-script (Arabic/Latin) content renders without truncation, the Arabic
 * right-to-left layout mirrors the content frame, and 200% text scale keeps
 * content readable with 48pt touch targets. The screen is presentational (no
 * network, input, AppState or logging), so offline/error/background cases are
 * recorded as not applicable in the task notes rather than fabricated here.
 */
import { jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import type { AppointmentView } from './appointments';
import type { DeviceToken, GenericNotice } from './types';
import { AppointmentListScreen } from './AppointmentListScreen';
import type { AppointmentListScreenProps } from './AppointmentListScreen';

type WindowSize = { width: number; height: number; scale: number; fontScale: number };
type Insets = { top: number; right: number; bottom: number; left: number };

/** Larger of the 44 pt / 48 dp platform touch-target pair (token floor). */
const TOUCH_TARGET = 48;

let mockWindow: WindowSize = { width: 390, height: 844, scale: 3, fontScale: 1 };
let mockInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

const longLatin =
  'Follow-up with Dr. Alexandria Noor Karim-Suleiman for a comprehensive medication reconciliation and care-plan review discussion';
const longArabic = 'موعد متابعة طويل مع الدكتورة نور كريم لمراجعة الأدوية وخطة الرعاية والمتابعة الشاملة';
const mixedScriptVisit = 'Follow-up متابعة with Dr. Noor كريم at عيادة Harbor Family';

const longNotice: GenericNotice = {
  title: 'Appointment update تحديث الموعد',
  body: 'Open the app to view details. افتح التطبيق لعرض التفاصيل بأمان دون إفشاء معلومات طبية.',
};

const longAppointment: AppointmentView = {
  key: 'org-a\u0000apt-long',
  id: 'apt-long',
  version: 7,
  timeZone: 'Asia/Riyadh',
  localStart: '10:00',
  status: 'booked',
  confirmation: { kind: 'pending', confirmedAt: null },
  confirmedLocal: null,
  dateLabel: 'Thursday, November 26, 2026',
  timeLabel: '2:30 PM - 3:15 PM (extended consultation window)',
  visitLine: `${longLatin} / ${mixedScriptVisit}`,
  facilityLine: `${longArabic} — Harbor Family Clinic, Brooklyn North Community Health Center building B`,
};

const activeDevice: DeviceToken = {
  id: 'dev-1',
  patientId: 'patient-1',
  state: 'active',
  token: 'synthetic-token',
};

/** Render the screen with overridable props while keeping callbacks inert. */
async function renderScreen(
  overrides: Partial<AppointmentListScreenProps> = {},
): Promise<Awaited<ReturnType<typeof render>>> {
  return render(
    <AppointmentListScreen
      appointments={[longAppointment]}
      notice={longNotice}
      patientId="patient-1"
      devices={[activeDevice]}
      onConfirm={() => undefined}
      onOpenDetails={() => undefined}
      onRevokeDevice={() => undefined}
      {...overrides}
    />,
  );
}

/**
 * Asserts a text node does not opt out of font scaling or force truncation.
 * The screen must let system text scale reach 200% and keep content readable.
 */
function expectReadableText(
  view: Awaited<ReturnType<typeof render>>,
  testID: string,
): void {
  const node = view.getByTestId(testID);
  expect(node.props.numberOfLines).toBeUndefined();
  expect(node.props.adjustsFontSizeToFit).toBeUndefined();
  expect(node.props.maxFontSizeMultiplier).toBeUndefined();
  expect(node.props.allowFontScaling).not.toBe(false);
}

describe('AppointmentListScreen edge cases (PAT-01, UX-01)', () => {
  beforeEach(() => {
    mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
    mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    jest.spyOn(Dimensions, 'get').mockImplementation(() => mockWindow);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders very long and mixed-script Arabic/Latin content without truncation', async () => {
    const view = await renderScreen();

    // Long/mixed-script content is surfaced as-is (no truncation or rewrite).
    expect(view.getByTestId('generic-notice')).toHaveTextContent(/Appointment update تحديث الموعد/);
    expect(view.getByTestId('generic-notice')).toHaveTextContent(/Open the app to view details\. افتح التطبيق/);
    expect(view.getByTestId('time-apt-long')).toHaveTextContent(/Thursday, November 26, 2026/);
    expect(view.getByTestId('time-apt-long')).toHaveTextContent(/Asia\/Riyadh/);
    expect(view.getByLabelText('visit-apt-long')).toHaveTextContent(/Follow-up with Dr\. Alexandria Noor Karim-Suleiman/);
    expect(view.getByLabelText('visit-apt-long')).toHaveTextContent(/Follow-up متابعة with Dr\. Noor كريم/);
    expect(view.getByLabelText('facility-apt-long')).toHaveTextContent(/موعد متابعة طويل مع الدكتورة نور كريم/);
    expect(view.getByLabelText('facility-apt-long')).toHaveTextContent(/Harbor Family Clinic/);

    // Text nodes must not shrink or truncate to fit (200% text must remain readable).
    expectReadableText(view, 'generic-notice');
    expectReadableText(view, 'time-apt-long');
    expectReadableText(view, 'status-apt-long');
    expect(view.getByLabelText('visit-apt-long').props.numberOfLines).toBeUndefined();
    expect(view.getByLabelText('visit-apt-long').props.adjustsFontSizeToFit).toBeUndefined();
    expect(view.getByLabelText('facility-apt-long').props.numberOfLines).toBeUndefined();
    expect(view.getByLabelText('facility-apt-long').props.adjustsFontSizeToFit).toBeUndefined();
  });

  it('renders Arabic RTL layout with mirrored padding and Arabic labels at 200% scale', async () => {
    mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 2 };
    mockInsets = { top: 20, right: 24, bottom: 32, left: 16 };
    const view = await renderScreen({ locale: 'ar' });

    // RTL direction and Arabic copy are exposed by the real screen.
    expect(view.getByTestId('appointment-list').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: 'rtl' })]),
    );
    expect(view.getByTestId('appointment-list-title')).toHaveTextContent('المواعيد');
    expect(view.getByTestId('status-pill-apt-long')).toHaveTextContent(/يرجى التأكيد/);
    expect(view.getByLabelText('تأكيد الموعد')).toBeTruthy();
    expect(view.getByLabelText('عرض التفاصيل')).toBeTruthy();
    expect(view.getByLabelText('إلغاء الجهاز')).toBeTruthy();

    // Safe-area insets are physical edges: RTL swaps the logical inline pair so
    // paddingStart lands on the physical right (24) and paddingEnd on the left (16).
    expect(view.getByTestId('appointment-content').props.style).toEqual(
      expect.objectContaining({
        flexDirection: 'row',
        flexWrap: 'wrap',
        paddingStart: 24,
        paddingEnd: 16,
        paddingTop: 20,
        paddingBottom: 32,
      }),
    );
    expect(view.getByTestId('appointment-list-pane')).toBeTruthy();
    expect(view.getByTestId('appointment-detail-pane')).toBeTruthy();
  });

  it('keeps 200% text readable and touch targets at least 48pt', async () => {
    mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 2 };
    mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };

    const confirmed: AppointmentView = {
      ...longAppointment,
      id: 'apt-confirmed',
      key: 'org-a\u0000apt-confirmed',
      confirmation: { kind: 'confirmed', confirmedAt: '2026-11-26T12:00:00Z' },
      confirmedLocal: '12:00',
    };
    const view = await renderScreen({ appointments: [longAppointment, confirmed] });

    // No text node shrinks or truncates at 200% scale.
    expectReadableText(view, 'time-apt-long');
    expectReadableText(view, 'status-apt-long');
    expectReadableText(view, 'confirmed-apt-confirmed');
    expect(view.getByTestId('confirmed-apt-confirmed')).toHaveTextContent('Confirmed at 12:00');
    expect(view.getByLabelText('visit-apt-long').props.allowFontScaling).not.toBe(false);
    expect(view.getByLabelText('facility-apt-long').props.allowFontScaling).not.toBe(false);

    // Touch targets keep the 48pt floor at 200% text.
    expect(view.getByTestId('details-apt-long').props.style).toEqual(
      expect.objectContaining({ minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET }),
    );
    expect(view.getByTestId('revoke-dev-1').props.style).toEqual(
      expect.objectContaining({ minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET }),
    );
    expect(view.getByTestId('confirm-apt-long').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: TOUCH_TARGET })]),
    );
  });
});
