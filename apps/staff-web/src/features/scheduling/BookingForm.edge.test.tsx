import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { Locale } from '../../i18n/messages';
import { BookingForm } from './BookingForm';
import { alphaOrganizationId, syntheticAlphaAppointments } from './fixtures';
import { schedulingText } from './messages';

/** Renders the booking form with the theme and i18n providers required by the page. */
function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

describe('BookingForm edge cases', () => {
  it('submits very long Latin and Arabic mixed values in every field verbatim', () => {
    const onBook = vi.fn();
    const longFacility = 'MAIN-'.repeat(20) + 'مرفق-تجريبي-طويل';
    const longPatient = 'synthetic-patient-'.repeat(10) + 'مريض-٠٠١-تجريبي';
    const longVisit = 'follow-up-visit-'.repeat(10) + 'زيارة-متابعة-طويلة';
    const longResource = 'clinician-room-'.repeat(10) + 'غرفة-٧-طبيب';
    const longStartMixed = '2026-03-09T07:00:00Z-'.repeat(6) + 'موعد-طويل';

    wrap(
      <BookingForm
        appointments={syntheticAlphaAppointments}
        organizationId={alphaOrganizationId}
        onBook={onBook}
      />,
    );

    fireEvent.change(screen.getByLabelText(schedulingText('en', 'facilityCode')), {
      target: { value: longFacility },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'patientId')), {
      target: { value: longPatient },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'visitType')), {
      target: { value: longVisit },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'resource')), {
      target: { value: longResource },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'start')), {
      target: { value: longStartMixed },
    });

    // Long mixed-script values render in the controlled fields before submit.
    expect(screen.getByDisplayValue(longFacility)).toBeTruthy();
    expect(screen.getByDisplayValue(longPatient)).toBeTruthy();
    expect(screen.getByDisplayValue(longVisit)).toBeTruthy();
    expect(screen.getByDisplayValue(longResource)).toBeTruthy();
    expect(screen.getByDisplayValue(longStartMixed)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: schedulingText('en', 'book') }));

    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onBook).toHaveBeenCalledWith({
      organizationId: alphaOrganizationId,
      resourceId: longResource,
      scheduledAt: longStartMixed,
      facilityCode: longFacility,
      patientId: longPatient,
      visitType: longVisit,
    });
  });

  it('renders the booking form in RTL with Arabic labels in Arabic locale', () => {
    const onBook = vi.fn();
    wrap(
      <BookingForm appointments={[]} organizationId={alphaOrganizationId} onBook={onBook} />,
      'ar',
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByLabelText(schedulingText('ar', 'facilityCode'))).toBeTruthy();
    expect(screen.getByLabelText(schedulingText('ar', 'patientId'))).toBeTruthy();
    expect(screen.getByLabelText(schedulingText('ar', 'visitType'))).toBeTruthy();
    expect(screen.getByLabelText(schedulingText('ar', 'resource'))).toBeTruthy();
    expect(screen.getByLabelText(schedulingText('ar', 'start'))).toBeTruthy();
    expect(screen.getByRole('button', { name: schedulingText('ar', 'book') })).toBeTruthy();
    expect(screen.getByRole('form', { name: schedulingText('ar', 'bookingForm') })).toBeTruthy();
  });

  it('sends one booking request when submit is double-clicked', () => {
    const onBook = vi.fn();
    wrap(
      <BookingForm
        appointments={syntheticAlphaAppointments}
        organizationId={alphaOrganizationId}
        onBook={onBook}
      />,
    );

    fireEvent.change(screen.getByLabelText(schedulingText('en', 'facilityCode')), {
      target: { value: 'MAIN' },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'patientId')), {
      target: { value: 'synthetic-patient-001' },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'visitType')), {
      target: { value: 'follow-up' },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'resource')), {
      target: { value: 'room-9' },
    });
    fireEvent.change(screen.getByLabelText(schedulingText('en', 'start')), {
      target: { value: '2026-03-09T07:00:00Z' },
    });

    const submit = screen.getByRole('button', { name: schedulingText('en', 'book') });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(onBook).toHaveBeenCalledTimes(1);
  });
});
