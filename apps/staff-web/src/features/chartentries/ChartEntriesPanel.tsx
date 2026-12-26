import { useState } from 'react';
import { Button } from '../../components/Button';
import { StateView } from '../../components/StateViews';
import { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { verifyChartEntry } from './api';
import type { ChartEntryRecord } from './api';
import { ChartEntryForm } from './ChartEntryForm';
import { chartEntryText } from './messages';

/** Props for the chart-entry overview panel (CLN-03, WEB-09). */
export interface ChartEntriesPanelProps {
  /** Patient the entries belong to. */
  patientId: string;
  /** Active organization scope. */
  organizationId: string;
  /** Clinical author name/subject, recorded separately from the data-entry actor. */
  clinicalAuthor: string;
  /**
   * Whether the current role may verify entries. Roles that may enter but not
   * verify see the recording form but no verify action (CLN-03).
   */
  canVerify: boolean;
  /** Entries already known to the page (optional). */
  initialEntries?: readonly ChartEntryRecord[];
}

/**
 * Overview-tab panel for recording and verifying chart entries.
 *
 * Exported for the chart Overview tab so the chart surface can mount it
 * without duplicating the entry/verify workflow (CLN-03).
 */
export function ChartEntriesPanel({
  patientId,
  organizationId,
  clinicalAuthor,
  canVerify,
  initialEntries = [],
}: ChartEntriesPanelProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [entries, setEntries] = useState<readonly ChartEntryRecord[]>(initialEntries);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<TransportError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function onRecorded(entry: ChartEntryRecord): void {
    setEntries((current) => [entry, ...current]);
    setNotice(chartEntryText(locale, 'recordedNotice'));
    setVerifyError(null);
  }

  async function onVerify(entry: ChartEntryRecord): Promise<void> {
    if (verifyingId !== null) {
      return;
    }
    setNotice(null);
    setVerifyError(null);
    setVerifyingId(entry.id);
    try {
      const verified = await verifyChartEntry(entry.id, entry.version, organizationId);
      setEntries((current) => current.map((item) => (item.id === verified.id ? verified : item)));
      setNotice(chartEntryText(locale, 'verifiedNotice'));
    } catch (caught) {
      setVerifyError(
        caught instanceof TransportError
          ? caught
          : new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }),
      );
    } finally {
      setVerifyingId(null);
    }
  }

  return (
    <section aria-label={chartEntryText(locale, 'entriesHeading')} style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <ChartEntryForm
        patientId={patientId}
        organizationId={organizationId}
        clinicalAuthor={clinicalAuthor}
        onRecorded={onRecorded}
      />

      <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h3 style={{ marginBlock: 0 }}>{chartEntryText(locale, 'entriesHeading')}</h3>
        {notice !== null ? <p role="status">{notice}</p> : null}
        {verifyError !== null ? <div>{StateView.forTransportError(verifyError)}</div> : null}
        {entries.length === 0 ? (
          <p>{chartEntryText(locale, 'noEntries')}</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: tokens.spacing.sm }}>
            {entries.map((entry) => {
              const isVerifying = verifyingId === entry.id;
              const showVerify = canVerify && entry.verification === 'UNVERIFIED';
              return (
                <li
                  key={entry.id}
                  data-entry-id={entry.id}
                  style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.sm, display: 'grid', gap: tokens.spacing.sm }}
                >
                  <p style={{ marginBlock: 0 }}>
                    <strong>{entry.originalText}</strong> ({entry.type})
                  </p>
                  <p style={{ marginBlock: 0 }}>
                    {chartEntryText(locale, 'verification')}: {chartEntryText(locale, entry.verification === 'VERIFIED' ? 'verificationVerified' : 'verificationUnverified')}
                  </p>
                  <p style={{ marginBlock: 0 }}>
                    {chartEntryText(locale, 'version')}: {entry.version}
                  </p>
                  <p style={{ marginBlock: 0 }}>
                    {chartEntryText(locale, 'clinicalAuthor')}: {entry.clinicalAuthor ?? '—'}
                  </p>
                  <p style={{ marginBlock: 0 }}>
                    {chartEntryText(locale, 'enteredBy')}: {entry.dataEntryActor}
                  </p>
                  {showVerify ? (
                    <Button
                      onClick={() => {
                        void onVerify(entry);
                      }}
                      disabled={isVerifying}
                    >
                      {isVerifying ? chartEntryText(locale, 'verifying') : chartEntryText(locale, 'verify')}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {!canVerify ? <p>{chartEntryText(locale, 'verifyForbidden')}</p> : null}
      </div>
    </section>
  );
}
