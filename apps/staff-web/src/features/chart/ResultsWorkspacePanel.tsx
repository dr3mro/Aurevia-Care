import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useRole } from '../../app/useRole';
import { AddendumBanner } from '../radreferrer/AddendumBanner';
import { ImagingReportCard } from '../radreferrer/ImagingReportCard';
import { syntheticAddenda, syntheticSignedReport } from '../radreferrer/fixtures';
import type { AddendumAcknowledgment, SignedReport } from '../radreferrer/domain';
import { chartText } from './messages';

/** Props for the routed chart Results workspace. */
export interface ResultsWorkspacePanelProps {
  report?: SignedReport;
  addenda?: readonly AddendumAcknowledgment[];
}

/**
 * Results workspace for the routed chart (RAD-01, WEB-09). Mounts the imaging
 * report card and addendum banner. Acknowledgment is explicit and scoped to the
 * active tenant and order.
 */
export default function ResultsWorkspacePanel({
  report = syntheticSignedReport,
  addenda = syntheticAddenda,
}: ResultsWorkspacePanelProps) {
  const organizationId = useActiveOrganization();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const role = useRole();
  const [receipts, setReceipts] = useState<readonly AddendumAcknowledgment[]>(addenda);

  function handleAcknowledge(target: AddendumAcknowledgment): void {
    setReceipts((current) =>
      current.map((item) =>
        item.organizationId === target.organizationId &&
        item.orderId === target.orderId &&
        item.version === target.version
          ? {
              ...item,
              state: 'acknowledged',
              acknowledgedAt: new Date().toISOString(),
              acknowledgedBy: 'synthetic.referrer',
            }
          : item,
      ),
    );
  }

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <section
        aria-label={chartText(locale, 'results')}
        style={{ display: 'grid', gap: tokens.spacing.md }}
      >
        <h3>{chartText(locale, 'results')}</h3>
        {role === 'clinician' ? (
          <AddendumBanner
            addenda={receipts}
            organizationId={organizationId}
            orderId={report.orderId}
            locale={locale}
            onAcknowledge={handleAcknowledge}
          />
        ) : null}
        <ImagingReportCard report={{ ...report, organizationId }} locale={locale} />
      </section>
    </div>
  );
}
