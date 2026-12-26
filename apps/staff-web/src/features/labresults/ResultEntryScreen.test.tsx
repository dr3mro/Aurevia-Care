import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { ResultReport } from './domain';
import { FlagBadge, ResultEntryScreen } from './ResultEntryScreen';

function renderWithLocale(ui: ReactNode, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

function makeReport(overrides: Partial<ResultReport> = {}): ResultReport {
  return {
    id: 'r-1',
    accession: 'ACC-1',
    status: 'preliminary',
    enteredBy: 'tech-1',
    verifier: null,
    specimenId: 's-1',
    patientId: 'p-1',
    version: 1,
    rows: [
      { id: 'CRP', testName: 'CRP', kind: 'qualified_numeric', presence: 'present', value: '5', qualifier: '<', unit: 'mg/L', textValue: null, codedValue: null, flag: 'none', referenceRange: '', previous: null, method: null, instrument: null },
      { id: 'K', testName: 'Potassium', kind: 'numeric', presence: 'present', value: '6.8', qualifier: null, unit: 'mmol/L', textValue: null, codedValue: null, flag: 'critical', referenceRange: '', previous: null, method: null, instrument: null },
    ],
    ...overrides,
  };
}

function renderScreen(overrides: Partial<Parameters<typeof ResultEntryScreen>[0]> = {}) {
  const props = {
    report: makeReport(),
    drafts: { CRP: '<5', K: '6.8' },
    verifier: 'tech-2',
    locale: 'en' as Locale,
    statusMessage: null,
    errorMessage: null,
    reason: '',
    onValueChange: vi.fn(),
    onSave: vi.fn(),
    onVerify: vi.fn(),
    onReasonChange: vi.fn(),
    onCorrect: vi.fn(),
    onEnterInError: vi.fn(),
    ...overrides,
  };
  renderWithLocale(<ResultEntryScreen {...props} />, props.locale);
  return props;
}

describe('ResultEntryScreen', () => {
  it('shows draft values including qualified value and units/flags', () => {
    renderScreen();
    expect(screen.getByDisplayValue('<5')).toBeTruthy();
    expect(screen.getByDisplayValue('6.8')).toBeTruthy();
    expect(screen.getAllByText('mg/L').length).toBeGreaterThan(0);
    const table = screen.getByRole('table');
    const critical = within(table).getByText('Critical').parentElement;
    expect(critical?.getAttribute('data-flag')).toBe('critical');
  });

  it('calls onValueChange when edited', () => {
    const onValueChange = vi.fn();
    renderScreen({ onValueChange });
    fireEvent.change(screen.getByLabelText('Result value for CRP'), { target: { value: '<3' } });
    expect(onValueChange).toHaveBeenCalledWith('CRP', '<3');
  });

  it('calls onSave', () => {
    const onSave = vi.fn();
    renderScreen({ onSave });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(onSave).toHaveBeenCalled();
  });

  it('blocks self verification when verifier is known', () => {
    renderScreen({ verifier: 'tech-1' });
    expect(screen.getByTestId('verify-blocked')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify and prepare release' }).disabled).toBe(true);
  });

  it('allows verify for different verifier and calls onVerify', () => {
    const onVerify = vi.fn();
    renderScreen({ verifier: 'tech-2', onVerify });
    expect(screen.queryByTestId('verify-blocked')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Verify and prepare release' }));
    expect(onVerify).toHaveBeenCalled();
  });

  it('allows verify when verifier is unknown (backend enforces)', () => {
    renderScreen({ verifier: '' });
    expect(screen.queryByTestId('verify-blocked')).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify and prepare release' }).disabled).toBe(false);
  });

  it('shows critical notification step when critical result present', () => {
    renderScreen();
    expect(screen.getByTestId('critical-notification-step')).toBeTruthy();
  });

  it('hides critical notification when no critical result', () => {
    const base = makeReport().rows[0];
    if (!base) {
      throw new Error('missing row');
    }
    const report = makeReport({ rows: [{ ...base, flag: 'none' }] });
    renderScreen({ report, drafts: { CRP: '<5' } });
    expect(screen.queryByTestId('critical-notification-step')).toBeNull();
  });

  it('shows status and error messages', () => {
    renderScreen({ statusMessage: 'Saved', errorMessage: 'Boom' });
    expect(screen.getByTestId('result-status').textContent).toContain('Saved');
    expect(screen.getByTestId('result-error').textContent).toContain('Boom');
  });

  it('correction panel requires reason and fires callbacks', () => {
    const onReasonChange = vi.fn();
    const onCorrect = vi.fn();
    const onEnterInError = vi.fn();
    renderScreen({ onReasonChange, onCorrect, onEnterInError, reason: '', report: makeReport({ status: 'final' }) });
    expect(screen.getByTestId('result-reason-required')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reason for correction (required)'), { target: { value: 'why' } });
    expect(onReasonChange).toHaveBeenCalledWith('why');
  });

  it('enables correction when reason provided and state allows', () => {
    const onCorrect = vi.fn();
    const onEnterInError = vi.fn();
    renderScreen({ onCorrect, onEnterInError, reason: 'fixed', report: makeReport({ status: 'corrected' }) });
    fireEvent.click(screen.getByRole('button', { name: 'Record correction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter in error' }));
    expect(onCorrect).toHaveBeenCalled();
    expect(onEnterInError).toHaveBeenCalled();
  });

  it('renders Arabic and keeps flag badge accessible', () => {
    renderWithLocale(<FlagBadge flag="normal" locale="ar" />, 'ar');
    expect(screen.getByText('طبيعي')).toBeTruthy();
    renderScreen({ locale: 'ar' });
    expect(screen.getByText('إدخال نتائج المختبر والتحقق منها')).toBeTruthy();
  });

  it('falls back to empty draft when a row has no draft', () => {
    renderScreen({ drafts: {} });
    expect(screen.getByLabelText<HTMLInputElement>('Result value for CRP').value).toBe('');
  });
});
