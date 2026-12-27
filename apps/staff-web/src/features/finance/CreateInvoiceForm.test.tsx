import { defined } from '../../components/invariant';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { CreateInvoiceForm } from './CreateInvoiceForm';
import type { CreateInvoiceBody } from './api';
import { financeText } from './messages';

function wrap(ui: ReactElement, locale: 'en' | 'ar' = 'en'): void {
  render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

const label = (key: Parameters<typeof financeText>[1]): string => financeText('en', key);

function fill(id: string, value: string): void {
  fireEvent.change(screen.getByLabelText(id), { target: { value } });
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('CreateInvoiceForm', () => {
  it('validates required fields and line rules before submit', () => {
    const onSubmit = vi.fn<(body: CreateInvoiceBody) => Promise<boolean>>();
    wrap(<CreateInvoiceForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('requiredPatientId'));

    fill(label('patient'), 'patient-001');
    fireEvent.change(screen.getByLabelText(label('currency')), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('requiredCurrency'));

    fill(label('currency'), 'NOPE');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('invalidCurrency'));

    fill(label('currency'), 'USD');
    fireEvent.click(screen.getByRole('button', { name: label('removeLine') }));
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('atLeastOneLine'));

    fireEvent.click(screen.getByRole('button', { name: label('addLine') }));
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('requiredDescription'));

    fill(label('lineDescription'), 'Consultation');
    fill(label('lineQuantity'), '0');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('invalidQuantity'));

    fill(label('lineQuantity'), '1');
    fill(label('lineUnitAmount'), '1.234');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('tooManyDecimals'));

    fill(label('lineUnitAmount'), 'bad');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('invalidAmount'));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects non-digit and non-safe-integer quantities', () => {
    const onSubmit = vi.fn<(body: CreateInvoiceBody) => Promise<boolean>>();
    wrap(<CreateInvoiceForm onSubmit={onSubmit} />);

    fill(label('patient'), 'patient-001');
    fill(label('lineDescription'), 'Consultation');
    fill(label('lineUnitAmount'), '1.00');

    fill(label('lineQuantity'), '1.5');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('invalidQuantity'));

    fill(label('lineQuantity'), '99999999999999999999');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    expect(screen.getByTestId('finance-create-error').textContent).toBe(label('invalidQuantity'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('removes one line while keeping the other line values', async () => {
    const onSubmit = vi.fn<(body: CreateInvoiceBody) => Promise<boolean>>();
    onSubmit.mockResolvedValue(true);
    wrap(<CreateInvoiceForm onSubmit={onSubmit} />);

    fill(label('patient'), 'patient-001');
    fill(label('lineDescription'), 'Keep me');
    fill(label('lineQuantity'), '1');
    fill(label('lineUnitAmount'), '1.00');
    fireEvent.click(screen.getByRole('button', { name: label('addLine') }));

    const descInputs = screen.getAllByLabelText(label('lineDescription'));
    const qtyInputs = screen.getAllByLabelText(label('lineQuantity'));
    const amtInputs = screen.getAllByLabelText(label('lineUnitAmount'));
    fireEvent.change(defined(descInputs[1], 'desc line 2'), { target: { value: 'Drop me' } });
    fireEvent.change(defined(qtyInputs[1], 'qty line 2'), { target: { value: '2' } });
    fireEvent.change(defined(amtInputs[1], 'amt line 2'), { target: { value: '2.00' } });

    const removeButtons = screen.getAllByRole('button', { name: label('removeLine') });
    fireEvent.click(defined(removeButtons[1], 'remove line 2'));

    expect(screen.queryByDisplayValue('Drop me')).toBeNull();
    expect(screen.getByDisplayValue('Keep me')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0].items).toEqual([
      { description: 'Keep me', quantity: 1, unitAmountMinor: 100 },
    ]);
  });

  it('submits integer minor units, resets on success, and keeps typed work on failure', async () => {
    const onSubmit = vi.fn<(body: CreateInvoiceBody) => Promise<boolean>>();
    onSubmit.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    wrap(<CreateInvoiceForm onSubmit={onSubmit} />);

    fill(label('patient'), ' patient-001 ');
    fill(label('currency'), 'USD');
    fill(label('serviceReference'), '  svc-1  ');
    fill(label('lineDescription'), 'Consultation');
    fill(label('lineQuantity'), '2');
    fill(label('lineUnitAmount'), '10.50');
    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      patientId: 'patient-001',
      currency: 'USD',
      serviceReference: 'svc-1',
      items: [{ description: 'Consultation', quantity: 2, unitAmountMinor: 1050 }],
    });
    // Failure keeps typed work.
    expect(screen.getByLabelText<HTMLInputElement>(label('patient')).value).toBe(' patient-001 ');

    fireEvent.click(screen.getByRole('button', { name: label('createDraft') }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    // Success resets.
    expect(screen.getByLabelText<HTMLInputElement>(label('patient')).value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>(label('currency')).value).toBe('USD');
    expect(screen.getByLabelText<HTMLInputElement>(label('serviceReference')).value).toBe('');
  });

  it('supports multiple lines and Arabic labels', async () => {
    const onSubmit = vi.fn<(body: CreateInvoiceBody) => Promise<boolean>>();
    onSubmit.mockResolvedValue(true);
    wrap(<CreateInvoiceForm onSubmit={onSubmit} />, 'ar');

    expect(screen.getByRole('form', { name: financeText('ar', 'createInvoiceForm') })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(financeText('ar', 'patient')), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByLabelText(financeText('ar', 'lineDescription')), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText(financeText('ar', 'lineQuantity')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(financeText('ar', 'lineUnitAmount')), { target: { value: '1.00' } });
    fireEvent.click(screen.getByRole('button', { name: financeText('ar', 'addLine') }));
    const descInputs = screen.getAllByLabelText(financeText('ar', 'lineDescription'));
    const qtyInputs = screen.getAllByLabelText(financeText('ar', 'lineQuantity'));
    const amtInputs = screen.getAllByLabelText(financeText('ar', 'lineUnitAmount'));
    fireEvent.change(defined(descInputs[1], 'desc line 2'), { target: { value: 'B' } });
    fireEvent.change(defined(qtyInputs[1], 'qty line 2'), { target: { value: '3' } });
    fireEvent.change(defined(amtInputs[1], 'amt line 2'), { target: { value: '2.00' } });

    fireEvent.click(screen.getByRole('button', { name: financeText('ar', 'createDraft') }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      patientId: 'p-1',
      currency: 'USD',
      serviceReference: null,
      items: [
        { description: 'A', quantity: 1, unitAmountMinor: 100 },
        { description: 'B', quantity: 3, unitAmountMinor: 200 },
      ],
    });
  });
});
