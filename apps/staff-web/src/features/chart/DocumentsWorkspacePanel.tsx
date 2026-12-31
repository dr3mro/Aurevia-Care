import { useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useRole } from '../../app/useRole';
import { DocumentList } from './DocumentList';
import { chartText } from './messages';
import type { DocumentAssociation } from './domain';
import { PrintChartButton } from '../print/chart/PrintChartButton';
import { PrintOrderButton } from '../print/orders/PrintOrderButton';
import { PrintPrescriptionButton } from '../print/prescription/PrintPrescriptionButton';
import type { PrintableOrder } from '../print/orders/PrintOrderButton';
import type { PrescriptionForPrint } from '../print/prescription/PrintPrescriptionButton';

/** Props for the routed chart Documents workspace. */
export interface DocumentsWorkspacePanelProps {
  documents: readonly DocumentAssociation[];
  onVoid: (id: string) => void;
  onRotate: (id: string) => void;
}

/** Minimal placed order so the print-orders button can render a sheet. */
const PRINTABLE_ORDER: PrintableOrder = {
  id: 'order-print-1',
  category: 'lab',
  status: 'placed',
  tests: [{ code: 'LAB-CBC', name: 'Complete blood count' }],
  clinicalQuestion: 'Fatigue workup',
  priority: 'routine',
  preparationInstructions: 'Fasting not required.',
  whereToGo: 'Main lab window',
};

/** Minimal signed prescription so the prescription print button can render. */
const PRINTABLE_PRESCRIPTION: PrescriptionForPrint = {
  id: 'rx-print-1',
  version: 1,
  state: 'submitted',
  attested: true,
  printChannel: 'PRINTABLE_LOCAL',
  handoutVersion: null,
};

/**
 * Documents and printing workspace for the routed chart (CLN-07, WEB-09).
 * Mounts the document list and the chart/order/prescription print buttons.
 */
export default function DocumentsWorkspacePanel({
  documents,
  onVoid,
  onRotate,
}: DocumentsWorkspacePanelProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const role = useRole();
  const [lastPrint, setLastPrint] = useState('');

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <DocumentList documents={documents} locale={locale} onVoid={onVoid} onRotate={onRotate} />
      {role === 'clinician' ? (
        <section
          aria-label={chartText(locale, 'actions')}
          style={{ display: 'grid', gap: tokens.spacing.md }}
        >
          <h3>{chartText(locale, 'actions')}</h3>
          <PrintChartButton
            locale={locale}
            target={{
              kind: 'chart',
              patientName: { latinName: 'Layla Haddad' },
              counts: {
                problems: 0,
                allergies: 0,
                medications: 0,
                vitals: 0,
                notes: 0,
                results: 0,
              },
              notes: [],
              results: [],
              visits: [{ id: 'visit-1', label: '2026-03-09' }],
            }}
            onPrint={() => setLastPrint('chart')}
          />
          <PrintOrderButton orders={[PRINTABLE_ORDER]} onPrint={() => setLastPrint('order')} />
          <PrintPrescriptionButton
            prescription={PRINTABLE_PRESCRIPTION}
            handoutUrl="/api/v1/print/prescription/rx-print-1"
            onRecord={() => setLastPrint('prescription')}
          />
          {lastPrint !== '' ? <p data-testid="last-print">{lastPrint}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
