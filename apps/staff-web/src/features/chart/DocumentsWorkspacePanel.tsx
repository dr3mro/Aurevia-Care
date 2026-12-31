import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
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

/** Synthetic documents shown in the routed chart documents workspace. */
function initialDocuments(organizationId: string): readonly DocumentAssociation[] {
  return [
    {
      organizationId,
      id: 'doc-1',
      chartLocalId: 'chart-1',
      kind: 'pdf',
      title: 'Synthetic intake summary',
      version: 1,
      language: 'en',
      checksum: 'sha256-synthetic',
      linkedTo: 'chart-1',
      rotationDegrees: 0,
    },
    {
      organizationId,
      id: 'doc-2',
      chartLocalId: 'chart-1',
      kind: 'pdf',
      title: 'Synthetic lab result',
      version: 1,
      language: 'en',
      checksum: 'sha256-synthetic-2',
      linkedTo: 'chart-1',
      rotationDegrees: 0,
    },
  ];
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
export default function DocumentsWorkspacePanel() {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const role = useRole();
  const [lastPrint, setLastPrint] = useState('');
  const [documents, setDocuments] = useState<readonly DocumentAssociation[]>(() =>
    initialDocuments(organizationId),
  );
  const [docsOrg, setDocsOrg] = useState(organizationId);
  if (docsOrg !== organizationId) {
    setDocsOrg(organizationId);
    setDocuments(initialDocuments(organizationId));
  }

  function onVoid(id: string): void {
    setDocuments((current) =>
      current.map((doc) =>
        doc.organizationId === organizationId && doc.id === id
          ? { ...doc, void: { actor: 'synthetic.user', reason: 'synthetic', voidedAt: '2026-03-09T00:00:00Z' } }
          : doc,
      ),
    );
  }

  function onRotate(id: string): void {
    setDocuments((current) =>
      current.map((doc) =>
        doc.organizationId === organizationId && doc.id === id
          ? { ...doc, rotationDegrees: (doc.rotationDegrees + 90) % 360 }
          : doc,
      ),
    );
  }

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <DocumentList
        documents={documents}
        locale={locale}
        onVoid={onVoid}
        onRotate={onRotate}
        canManage={role === 'clinician'}
      />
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
              counts: { problems: 0, allergies: 0, medications: 0, vitals: 0, notes: 0, results: 0 },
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
