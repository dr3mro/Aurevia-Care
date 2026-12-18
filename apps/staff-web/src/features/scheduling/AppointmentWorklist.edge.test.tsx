import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { Locale } from '../../i18n/messages';
import { AppointmentWorklist } from './AppointmentWorklist';
import type { Appointment } from './domain';
import { schedulingText } from './messages';

/** Renders scheduling UI with the theme and i18n providers required by the worklist. */
function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

/** Fails fast when a fixture lookup misses, keeping assertions on defined values. */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Expected value to be present');
  }
  return value;
}

/** Builds a synthetic appointment with caller overrides for edge-case rendering. */
function makeAppointment(overrides: Partial<Appointment>): Appointment {
  return {
    id: 'edge-apt-1',
    organizationId: 'org-edge',
    patientName: { latinName: 'Synthetic Edge', localName: 'حافة تجريبية' },
    scheduledAt: '2026-03-09T10:30:00Z',
    timeZone: 'America/New_York',
    facilityCode: 'MAIN',
    resourceId: 'room-1',
    visitType: 'Synthetic follow-up',
    state: 'booked',
    version: 1,
    ...overrides,
  };
}

describe('AppointmentWorklist edge cases', () => {
  it('renders very long and Arabic mixed text in worklist fields without dropping content', () => {
    // Unknown id forces receptionIdentityFor fallback, so clinician/room reflect
    // resourceId/facilityCode and prove long/fallback identity text renders.
    const longLatin = 'Synthetic Very Long Patient Name '.repeat(8).trim();
    const longArabic = 'اسم مريض عربي طويل جداً '.repeat(6).trim();
    const longVisitType = 'زيارة متابعة طويلة Mixed عربي/Latin '.repeat(4).trim();
    const longAssignee = 'synthetic.reception.long.name.with.arabic.مشرف';
    const longResource = 'clinic-room-long-resource-'.repeat(4) + 'غرفة-١';
    const longFacility = 'facility-long-code-'.repeat(3) + 'مرفق';
    const appointment = makeAppointment({
      patientName: { latinName: longLatin, localName: longArabic },
      visitType: longVisitType,
      assignee: longAssignee,
      resourceId: longResource,
      facilityCode: longFacility,
      state: 'checked-in',
    });

    wrap(
      <AppointmentWorklist
        appointments={[appointment]}
        range="day"
        onRangeChange={vi.fn()}
        filter="all"
        onFilterChange={vi.fn()}
        onCheckIn={vi.fn()}
        onAssign={vi.fn()}
        onHandoff={vi.fn()}
        onOpenChart={vi.fn()}
        onRebook={vi.fn()}
      />,
    );

    // Patient mixed-script name renders (MixedScriptText shows the localized display name).
    const rowHeader = screen.getByRole('rowheader');
    expect(rowHeader.textContent).toContain(longLatin);
    // Visit type, assignee, and fallback clinician/room (resource/facility) render verbatim.
    expect(screen.getByText(longVisitType)).toBeTruthy();
    expect(screen.getAllByText(longAssignee).length).toBeGreaterThan(0);
    const row = required(rowHeader.closest('tr'));
    expect(row.textContent).toContain(longResource);
    expect(row.textContent).toContain(longFacility);
    // Unknown local row uses the synthetic fallback identity (MRN) for this tenant/id.
    expect(row.textContent).toContain('synthetic-edge-apt-1');

    // Worklist cells (including the rowheader th) use wrapping styles so long mixed-script values stay readable.
    const cells = Array.from(row.querySelectorAll<HTMLElement>('td, th'));
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(cell.style.whiteSpace).toBe('normal');
      expect(cell.style.overflowWrap).toBe('anywhere');
    }
  });

  it('renders the worklist in RTL with Arabic labels for Arabic locale', () => {
    const appointment = makeAppointment({ state: 'booked' });
    wrap(
      <AppointmentWorklist
        appointments={[appointment]}
        range="day"
        onRangeChange={vi.fn()}
        filter="all"
        onFilterChange={vi.fn()}
        onCheckIn={vi.fn()}
        onAssign={vi.fn()}
        onHandoff={vi.fn()}
        onOpenChart={vi.fn()}
        onRebook={vi.fn()}
      />,
      'ar',
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('table', { name: schedulingText('ar', 'appointments') })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: schedulingText('ar', 'colPatient') })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: schedulingText('ar', 'colVisit') })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: schedulingText('ar', 'colState') })).toBeTruthy();
    expect(screen.getByRole('button', { name: schedulingText('ar', 'checkIn') })).toBeTruthy();
    // Arabic locale surfaces the local-script patient name.
    expect(screen.getByRole('rowheader').textContent).toContain('حافة تجريبية');
  });

  it('invokes the action callback on each click with no dedupe (two clicks => two calls)', () => {
    const onCheckIn = vi.fn();
    const appointment = makeAppointment({ state: 'booked' });
    wrap(
      <AppointmentWorklist
        appointments={[appointment]}
        range="day"
        onRangeChange={vi.fn()}
        filter="all"
        onFilterChange={vi.fn()}
        onCheckIn={onCheckIn}
        onAssign={vi.fn()}
        onHandoff={vi.fn()}
        onOpenChart={vi.fn()}
        onRebook={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', { name: schedulingText('en', 'checkIn') });
    fireEvent.click(button);
    fireEvent.click(button);

    // Actual component behavior: no built-in request dedupe/debounce, so each
    // click dispatches. (The story text mentions "one request" but this component
    // issues no request; mismatch recorded in notes.)
    expect(onCheckIn).toHaveBeenCalledTimes(2);
    expect(onCheckIn).toHaveBeenNthCalledWith(1, 'edge-apt-1');
    expect(onCheckIn).toHaveBeenNthCalledWith(2, 'edge-apt-1');
  });
});
