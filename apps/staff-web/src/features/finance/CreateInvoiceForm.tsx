import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import type { CreateInvoiceBody } from './api';
import { financeText } from './messages';
import { parseMoney } from './money';

/** One editable invoice line before it is converted to integer minor units. */
interface DraftLine {
  id: number;
  description: string;
  quantity: string;
  unitAmount: string;
}

/** Props for the create-invoice form. */
export interface CreateInvoiceFormProps {
  /**
   * Submit the draft to the caller. Return `true` only when the server stored
   * the invoice so a failed attempt keeps the typed work mounted.
   */
  onSubmit: (body: CreateInvoiceBody) => Promise<boolean>;
}

/** Create a fresh editable line with no money value yet. */
function emptyLine(id: number): DraftLine {
  return { id, description: '', quantity: '1', unitAmount: '' };
}

/**
 * Create a draft self-pay invoice (FIN-01). Money is parsed to integer minor
 * units per line; no floating point amount is stored or sent. Validation keeps
 * the typed work mounted so a stale/conflict or transport failure never loses it.
 */
export function CreateInvoiceForm({ onSubmit }: CreateInvoiceFormProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [patientId, setPatientId] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [serviceReference, setServiceReference] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine(0)]);
  const [nextLineId, setNextLineId] = useState(1);
  const [error, setError] = useState<string | undefined>(undefined);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error !== undefined) {
      errorRef.current?.focus();
    }
  }, [error]);

  function updateLine(id: number, patch: Partial<Omit<DraftLine, 'id'>>): void {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function addLine(): void {
    setLines((current) => [...current, emptyLine(nextLineId)]);
    setNextLineId((value) => value + 1);
  }

  function removeLine(id: number): void {
    setLines((current) => current.filter((line) => line.id !== id));
  }

  function validateLine(line: DraftLine, cleanCurrency: string): { item: CreateInvoiceBody['items'][number] } | { error: string } {
    const description = line.description.trim();
    if (description === '') {
      return { error: financeText(locale, 'requiredDescription') };
    }
    const quantityText = line.quantity.trim();
    const quantity = Number(quantityText);
    if (!/^[0-9]+$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity <= 0) {
      return { error: financeText(locale, 'invalidQuantity') };
    }
    const parsed = parseMoney(line.unitAmount, cleanCurrency);
    if (!parsed.ok) {
      return { error: financeText(locale, parsed.error === 'too-many-decimals' ? 'tooManyDecimals' : 'invalidAmount') };
    }
    return { item: { description, quantity, unitAmountMinor: parsed.minor } };
  }

  function validate(): { body: CreateInvoiceBody } | { error: string } {
    const cleanPatientId = patientId.trim();
    if (cleanPatientId === '') {
      return { error: financeText(locale, 'requiredPatientId') };
    }
    const cleanCurrency = currency.trim();
    if (cleanCurrency === '') {
      return { error: financeText(locale, 'requiredCurrency') };
    }
    // Validate currency before parsing amounts so an invalid code surfaces as a
    // user error instead of an Intl RangeError (defensive, no PHI).
    try {
      new Intl.NumberFormat('en', { style: 'currency', currency: cleanCurrency }).resolvedOptions();
    } catch {
      return { error: financeText(locale, 'invalidCurrency') };
    }
    if (lines.length === 0) {
      return { error: financeText(locale, 'atLeastOneLine') };
    }
    const items: CreateInvoiceBody['items'] = [];
    for (const line of lines) {
      const result = validateLine(line, cleanCurrency);
      if ('error' in result) {
        return result;
      }
      items.push(result.item);
    }
    const cleanServiceReference = serviceReference.trim();
    return { body: { patientId: cleanPatientId, currency: cleanCurrency, serviceReference: cleanServiceReference === '' ? null : cleanServiceReference, items } };
  }

  async function submit(): Promise<void> {
    const result = validate();
    if ('error' in result) {
      setError(result.error);
      return;
    }
    const stored = await onSubmit(result.body);
    if (stored) {
      setPatientId('');
      setCurrency('USD');
      setServiceReference('');
      setLines([emptyLine(nextLineId)]);
      setNextLineId((value) => value + 1);
      setError(undefined);
    }
  }

  return (
    <Form
      label={financeText(locale, 'createInvoiceForm')}
      submitLabel={financeText(locale, 'createDraft')}
      onSubmit={() => void submit()}
    >
      {error !== undefined ? (
        <p ref={errorRef} tabIndex={-1} role="alert" data-testid="finance-create-error">
          {error}
        </p>
      ) : null}
      <FormField id="finance-create-patient" label={financeText(locale, 'patient')} value={patientId} onChange={setPatientId} />
      <FormField id="finance-create-currency" label={financeText(locale, 'currency')} value={currency} onChange={setCurrency} />
      <FormField
        id="finance-create-service-reference"
        label={financeText(locale, 'serviceReference')}
        value={serviceReference}
        onChange={setServiceReference}
      />
      <div style={{ display: 'grid', gap: tokens.spacing.md }}>
        {lines.map((line, index) => (
          <fieldset key={line.id} style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md }}>
            <legend>
              {financeText(locale, 'lineNo')} {index + 1}
            </legend>
            <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
              <FormField
                id={`finance-create-line-${line.id}-description`}
                label={financeText(locale, 'lineDescription')}
                value={line.description}
                onChange={(value) => updateLine(line.id, { description: value })}
              />
              <FormField
                id={`finance-create-line-${line.id}-quantity`}
                label={financeText(locale, 'lineQuantity')}
                value={line.quantity}
                onChange={(value) => updateLine(line.id, { quantity: value })}
              />
              <FormField
                id={`finance-create-line-${line.id}-unit-amount`}
                label={financeText(locale, 'lineUnitAmount')}
                value={line.unitAmount}
                onChange={(value) => updateLine(line.id, { unitAmount: value })}
              />
              <Button type="button" onClick={() => removeLine(line.id)}>
                {financeText(locale, 'removeLine')}
              </Button>
            </div>
          </fieldset>
        ))}
      </div>
      <Button type="button" onClick={addLine}>
        {financeText(locale, 'addLine')}
      </Button>
    </Form>
  );
}
