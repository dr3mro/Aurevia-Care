/** Review field meanings by version and define a governed new field (CLN-04). */

import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import type { PolicyChangeDraft, PolicyVersion } from './domain';
import { policyText } from './messages';
import { ApprovalActions, VersionHistory } from './VersionHistory';
import { PolicyEditor } from './PolicyEditor';

/** Props for the field dictionary / diagnosis catalog review screen. */
export interface FieldDictionaryScreenProps {
  versions: readonly PolicyVersion[];
  effectiveVersionNumber: number | undefined;
  onDefine: (draft: PolicyChangeDraft) => Promise<boolean>;
  /** When provided, pending versions can be approved (versioned clinical catalogs). */
  onApprove?: (version: number) => void;
}

/**
 * Show version history beside a code-and-meaning definition form. Versioned
 * clinical catalogs (dictionaries and diagnosis) also expose approval actions
 * for pending versions; callers omit onApprove when approval is not applicable.
 */
export function FieldDictionaryScreen({
  versions,
  effectiveVersionNumber,
  onDefine,
  onApprove,
}: FieldDictionaryScreenProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <VersionHistory
        title={policyText(locale, 'history')}
        emptyMessage={policyText(locale, 'noVersions')}
        versions={versions}
        effectiveVersionNumber={effectiveVersionNumber}
      />
      {onApprove === undefined ? null : <ApprovalActions versions={versions} onApprove={onApprove} />}
      <PolicyEditor
        title={policyText(locale, 'defineField')}
        submitLabel={policyText(locale, 'defineField')}
        requiresApprover
        requiresCode
        showReleaseModes={false}
        onSubmit={onDefine}
      />
    </div>
  );
}
