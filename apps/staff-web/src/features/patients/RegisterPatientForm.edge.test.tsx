import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { EMPTY_REGISTRATION } from './domain';
import type { RegistrationDraft, RegistrationFieldErrors } from './domain';
import { patientsText } from './messages';
import { RegisterPatientForm } from './RegisterPatientForm';

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

const longDraft: RegistrationDraft = {
  displayName: 'ليلى حداد-مريضة-' + 'A'.repeat(80) + '-س',
  mrn: 'ملف-١٢٣٤٥-' + 'MRN-'.repeat(20) + 'نهاية',
  issuer: 'جهة-سجل-' + 'ISSUER-'.repeat(15) + 'ع',
  dob: 'تاريخ-٢٠٠١-٠١-٠١-' + '1990-05-12-'.repeat(10),
  dobUnknownReason: 'سبب-غير-معروف-' + 'reason_'.repeat(20) + 'ذ',
  language: 'عربي-ar-' + 'lang-'.repeat(20) + 'ن',
};

const arabicDraft: RegistrationDraft = {
  displayName: 'ليلى حداد-' + 'LONG-'.repeat(10) + 'שם',
  mrn: 'ملف-١٠٠١-' + 'MRN-'.repeat(10),
  issuer: 'جهة-' + 'ISS-'.repeat(10) + 'س',
  dob: '٢٠٠٠-٠١-٠١-' + '1990-'.repeat(10),
  dobUnknownReason: 'سبب-' + 'reason_'.repeat(10),
  language: 'عربي-' + 'ar-'.repeat(10),
};

describe('RegisterPatientForm edge cases', () => {
  it('renders very long mixed-script and Arabic values in every field and propagates changes', () => {
    const onFieldChange = vi.fn();
    wrap(
      <RegisterPatientForm
        locale="en"
        draft={longDraft}
        errors={{}}
        onFieldChange={onFieldChange}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Register patient' })).toBeTruthy();
    const displayName = screen.getByLabelText<HTMLInputElement>('Display name');
    expect(displayName.value).toBe(longDraft.displayName);
    expect(screen.getByLabelText<HTMLInputElement>('MRN').value).toBe(longDraft.mrn);
    expect(screen.getByLabelText<HTMLInputElement>('MRN issuer').value).toBe(longDraft.issuer);
    expect(screen.getByLabelText<HTMLInputElement>('Date of birth (YYYY-MM-DD)').value).toBe(longDraft.dob);
    expect(screen.getByLabelText<HTMLInputElement>('Unknown-date reason (code)').value).toBe(longDraft.dobUnknownReason);
    expect(screen.getByLabelText<HTMLInputElement>('Language code').value).toBe(longDraft.language);

    fireEvent.change(displayName, { target: { value: longDraft.displayName + '-edited' } });
    expect(onFieldChange).toHaveBeenCalledWith('displayName', longDraft.displayName + '-edited');
  });

  it('renders Arabic labels and long mixed-script values under RTL without forcing subtree direction', () => {
    wrap(
      <RegisterPatientForm
        locale="ar"
        draft={arabicDraft}
        errors={{}}
        onFieldChange={vi.fn()}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
      'ar',
    );

    expect(document.documentElement.dir).toBe('rtl');
    const dialog = screen.getByRole('dialog', { name: patientsText('ar', 'registerTitle') });
    expect(dialog.getAttribute('dir')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldDisplayName')).value).toBe(arabicDraft.displayName);
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldMrn')).value).toBe(arabicDraft.mrn);
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldIssuer')).value).toBe(arabicDraft.issuer);
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldDob')).value).toBe(arabicDraft.dob);
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldDobReason')).value).toBe(arabicDraft.dobUnknownReason);
    expect(screen.getByLabelText<HTMLInputElement>(patientsText('ar', 'fieldLanguage')).value).toBe(arabicDraft.language);
    expect(screen.getByRole('button', { name: patientsText('ar', 'registerSubmit') })).toBeTruthy();
    expect(screen.getByRole('button', { name: patientsText('ar', 'cancel') })).toBeTruthy();
  });

  it('delegates submit and cancel clicks to handlers', () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    wrap(<RegisterPatientForm locale="en" draft={EMPTY_REGISTRATION} errors={{}} onFieldChange={vi.fn()} onSubmit={onSubmit} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save registration' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows worded validation errors for every field when errors are provided', () => {
    const errors: RegistrationFieldErrors = {
      displayName: 'errorDisplayName',
      mrn: 'errorMrn',
      issuer: 'errorIssuer',
      dob: 'errorDob',
      dobUnknownReason: 'errorDobReason',
      language: 'errorLanguage',
    };
    wrap(<RegisterPatientForm locale="en" draft={EMPTY_REGISTRATION} errors={errors} onFieldChange={vi.fn()} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const summary = screen.getByRole('alert', { name: 'Fix the following fields' });
    for (const key of ['errorDisplayName', 'errorMrn', 'errorIssuer', 'errorDob', 'errorDobReason', 'errorLanguage'] as const) {
      expect(summary.textContent).toContain(patientsText('en', key));
    }
    for (const id of ['patient-displayName', 'patient-mrn', 'patient-issuer', 'patient-dob', 'patient-dobUnknownReason', 'patient-language']) {
      expect(summary.querySelector(`a[href="#${id}"]`)).toBeTruthy();
    }
    expect(screen.getByLabelText('Display name').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('MRN').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('MRN issuer').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Date of birth (YYYY-MM-DD)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Unknown-date reason (code)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Language code').getAttribute('aria-invalid')).toBe('true');
  });
});
