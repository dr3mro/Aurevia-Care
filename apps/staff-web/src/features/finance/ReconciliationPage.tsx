import { useActiveOrganization } from '../../api/activeOrganization';
import { useApi } from '../../api/useApi';
import { Link } from '../../app/router';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { formatInstant } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { getReconciliation } from './api';
import type { Reconciliation } from './domain';
import { financeText } from './messages';
import { formatMoney } from './money';

/**
 * Finance-only daily reconciliation report (FIN-01). It shows totals by day and
 * currency without any clinical narrative. Tenant context comes from the active
 * organization; useApi clears stale data on organization switch.
 */
export function ReconciliationPage() {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const result = useApi<Reconciliation>(() => getReconciliation(organizationId), [organizationId]);

  return (
    <section aria-label={financeText(locale, 'finance')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <h2>{financeText(locale, 'dailyReconciliation')}</h2>
      <p>
        <Link to="/finance">{financeText(locale, 'invoices')}</Link>
      </p>

      {result.status === 'loading' ? (
        <LoadingState />
      ) : result.status === 'error' ? (
        StateView.forTransportError(result.error)
      ) : result.data.days.length === 0 ? (
        <EmptyState />
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <caption style={{ textAlign: 'start' }}>{financeText(locale, 'dailyReconciliation')}</caption>
          <thead>
            <tr>
              <th scope="col">{financeText(locale, 'day')}</th>
              <th scope="col">{financeText(locale, 'currency')}</th>
              <th scope="col">{financeText(locale, 'issuedAmount')}</th>
              <th scope="col">{financeText(locale, 'paid')}</th>
              <th scope="col">{financeText(locale, 'refunded')}</th>
              <th scope="col">{financeText(locale, 'credited')}</th>
              <th scope="col">{financeText(locale, 'net')}</th>
              <th scope="col">{financeText(locale, 'entryCount')}</th>
            </tr>
          </thead>
          <tbody>
            {result.data.days.map((row) => (
              <tr key={`${row.day}-${row.currency}`}>
                <th scope="row">{formatInstant(`${row.day}T00:00:00Z`, 'UTC', locale)}</th>
                <td>{row.currency}</td>
                <td>{formatMoney(row.issuedMinor, row.currency, locale)}</td>
                <td>{formatMoney(row.paymentMinor, row.currency, locale)}</td>
                <td>{formatMoney(row.refundMinor, row.currency, locale)}</td>
                <td>{formatMoney(row.creditMinor, row.currency, locale)}</td>
                <td>{formatMoney(row.netMinor, row.currency, locale)}</td>
                <td>{row.entryCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
