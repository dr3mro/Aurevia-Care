import { formatInstant } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import type { InvoiceView } from './domain';
import { entryTypeMessageKey, financeText } from './messages';
import { formatMoney } from './money';

/** Props for the read-only invoice tables. */
export interface InvoiceTablesProps {
  /** Invoice with its lines and ledger trail. */
  view: InvoiceView;
}

/** Show the itemized lines and the append-only ledger of one invoice (FIN-01). */
export function InvoiceTables({ view }: InvoiceTablesProps) {
  const { locale } = useI18n();
  const { invoice, items, entries } = view;
  return (
    <>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <caption style={{ textAlign: 'start' }}>{financeText(locale, 'lines')}</caption>
        <thead>
          <tr>
            <th scope="col">{financeText(locale, 'lineNo')}</th>
            <th scope="col">{financeText(locale, 'description')}</th>
            <th scope="col">{financeText(locale, 'quantity')}</th>
            <th scope="col">{financeText(locale, 'unitAmount')}</th>
            <th scope="col">{financeText(locale, 'amount')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <th scope="row">{item.lineNo}</th>
              <td>{item.description}</td>
              <td>{item.quantity}</td>
              <td>{formatMoney(item.unitAmountMinor, invoice.currency, locale)}</td>
              <td>{formatMoney(item.amountMinor, invoice.currency, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <caption style={{ textAlign: 'start' }}>{financeText(locale, 'ledger')}</caption>
        <thead>
          <tr>
            <th scope="col">{financeText(locale, 'type')}</th>
            <th scope="col">{financeText(locale, 'amount')}</th>
            <th scope="col">{financeText(locale, 'reference')}</th>
            <th scope="col">{financeText(locale, 'reason')}</th>
            <th scope="col">{financeText(locale, 'approver')}</th>
            <th scope="col">{financeText(locale, 'receipt')}</th>
            <th scope="col">{financeText(locale, 'occurred')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <th scope="row">{financeText(locale, entryTypeMessageKey[entry.type])}</th>
              <td>{formatMoney(entry.amountMinor, entry.currency, locale)}</td>
              <td>{entry.reference}</td>
              <td>{entry.reason ?? ''}</td>
              <td>{entry.approverSubject ?? ''}</td>
              <td>{entry.receiptNo}</td>
              {/* Finance responses carry no facility zone; label the UTC instant explicitly. */}
              <td>{formatInstant(entry.occurredAt, 'UTC', locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
