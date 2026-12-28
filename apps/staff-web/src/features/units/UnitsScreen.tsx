import type { ReactNode } from 'react';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { StateView } from '../../components/StateViews';
import type { StateViewActions } from '../../components/StateViews';
import type { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import type { PublishProfileDraft, UnitAdminData } from './domain';
import { unitsText } from './messages';
import type { UnitsMessageKey } from './messages';

/** Props for the care-unit administration screen. */
export interface UnitsScreenProps {
  unitId: string;
  data: UnitAdminData;
  draft: PublishProfileDraft;
  publishError: string | undefined;
  approvalNotes: Record<string, string>;
  approvalError: string | undefined;
  statusMessage: string;
  commandError: TransportError | undefined;
  commandActions: StateViewActions;
  copiedNotice: string;
  onDraftChange: (draft: PublishProfileDraft) => void;
  onApprovalNoteChange: (profileId: string, value: string) => void;
  onPublish: () => void;
  onApprove: (profileId: string, version: number) => void;
  onCopyDraft: () => void;
  onResetDraft: () => void;
}

/**
 * Presentational care-unit administration screen (MSG-06, WEB-09).
 * Shows availability, supervisor counters, version history, publish draft form
 * and approval actions. Typed draft state is owned by the parent so command
 * conflicts never discard work.
 */
export function UnitsScreen({
  unitId,
  data,
  draft,
  publishError,
  approvalNotes,
  approvalError,
  statusMessage,
  commandError,
  commandActions,
  copiedNotice,
  onDraftChange,
  onApprovalNoteChange,
  onPublish,
  onApprove,
  onCopyDraft,
  onResetDraft,
}: UnitsScreenProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const t = (key: UnitsMessageKey): string => unitsText(locale, key);

  type StringDraftKey = Exclude<keyof PublishProfileDraft, 'expectedVersion'>;

  function update(field: StringDraftKey, value: string) {
    onDraftChange({ ...draft, [field]: value });
  }

  function field(id: string, key: UnitsMessageKey, fieldName: StringDraftKey): ReactNode {
    return (
      <FormField
        id={id}
        label={t(key)}
        value={draft[fieldName]}
        onChange={(value) => { update(fieldName, value); }}
      />
    );
  }

  const latest = data.history.versions[data.history.versions.length - 1];

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <h2>{t('serviceProfile')}</h2>
      <p>{t('syntheticNotice')}</p>
      <p><strong>{t('unitId')}:</strong> <code dir="ltr">{unitId}</code></p>
      {commandError !== undefined ? (
        <div data-testid="units-command-error">{StateView.forTransportError(commandError, commandActions)}</div>
      ) : null}
      {copiedNotice !== '' ? <p role="status" data-testid="units-copy-notice">{copiedNotice}</p> : null}
      <p role="status" data-testid="units-status" aria-live="polite">{statusMessage}</p>

      <section aria-label={t('availability')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h3>{t('availability')}</h3>
        {data.availability === null ? (
          <p data-testid="units-no-availability">{t('noAvailability')}</p>
        ) : (
          <dl style={{ display: 'grid', gap: tokens.spacing.sm, margin: 0 }}>
            <div><dt>{t('status')}</dt><dd data-testid="units-open-state">{data.availability.open ? t('openNow') : t('closedNow')}</dd></div>
            <div><dt>{t('nextHandlingAt')}</dt><dd data-testid="units-next-handling">{data.availability.nextHandlingAt ?? t('notRecorded')}</dd></div>
            <div><dt>{t('timeZone')}</dt><dd>{data.availability.timeZone}</dd></div>
          </dl>
        )}
      </section>

      <section aria-label={t('supervisorSnapshot')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h3>{t('supervisorSnapshot')}</h3>
        <dl style={{ display: 'grid', gap: tokens.spacing.sm, margin: 0 }}>
          <div><dt>{t('backlog')}</dt><dd data-testid="units-backlog">{data.supervisor.backlog}</dd></div>
          <div><dt>{t('unassigned')}</dt><dd data-testid="units-unassigned">{data.supervisor.unassigned}</dd></div>
          <div><dt>{t('failedNotifications')}</dt><dd data-testid="units-failed-notifications">{data.supervisor.failedNotifications}</dd></div>
          <div><dt>{t('overdueResponses')}</dt><dd data-testid="units-overdue-responses">{data.supervisor.overdueResponses}</dd></div>
          <div><dt>{t('generatedAt')}</dt><dd>{data.supervisor.generatedAt}</dd></div>
        </dl>
      </section>

      <section aria-label={t('versionHistory')} style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h3>{t('versionHistory')}</h3>
        {data.history.versions.length === 0 ? (
          <p data-testid="units-no-versions">{t('noVersions')}</p>
        ) : (
          <ul data-testid="units-version-list" style={{ display: 'grid', gap: tokens.spacing.sm, paddingInlineStart: '1.25rem' }}>
            {data.history.versions.map((profile) => {
              const noteValue = approvalNotes[profile.id] ?? '';
              return (
                <li key={profile.id} data-testid={`units-version-${profile.id}`}>
                  <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
                    <p><strong>{t('version')}:</strong> {profile.version} — <strong>{t('status')}:</strong> {profile.status === 'draft' ? t('statusDraft') : t('statusApproved')}</p>
                    <p><strong>{t('effectiveFrom')}:</strong> {profile.effectiveFrom}</p>
                    <p><strong>{t('approvedBy')}:</strong> {profile.approvedBy ?? t('notRecorded')}</p>
                    <p><strong>{t('approvedAt')}:</strong> {profile.approvedAt ?? t('notRecorded')}</p>
                    <p><strong>{t('approvalNoteLabel')}:</strong> {profile.approvalNote ?? t('notRecorded')}</p>
                    {profile.status === 'draft' ? (
                      <div style={{ display: 'grid', gap: tokens.spacing.sm, maxInlineSize: '32rem' }}>
                        <FormField
                          id={`approve-note-${profile.id}`}
                          label={t('approveNote')}
                          value={noteValue}
                          onChange={(value) => { onApprovalNoteChange(profile.id, value); }}
                          {...(approvalError !== undefined && approvalError !== '' ? { error: approvalError } : {})}
                        />
                        <div><Button onClick={() => { onApprove(profile.id, profile.version); }}>{t('approve')}</Button></div>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Form label={t('draftForm')} submitLabel={t('publishDraft')} onSubmit={onPublish}>
        <p>{t('draftForm')}</p>
        {publishError !== undefined ? <p role="alert" data-testid="units-publish-error">{publishError}</p> : null}
        {field('units-time-zone', 'timeZone', 'timeZone')}
        <p>{t('windowsHint')}</p>
        {field('units-windows', 'windows', 'windowsText')}
        {field('units-response-target', 'responseTargetMinutes', 'responseTargetMinutes')}
        {field('units-queue-owner', 'queueOwner', 'queueOwner')}
        <p>{t('backupCoverageHint')}</p>
        {field('units-backup', 'backupCoverage', 'backupCoverageText')}
        {field('units-escalation', 'escalationChannel', 'escalationChannel')}
        {field('units-urgent-channel', 'urgentChannel', 'urgentChannel')}
        {field('units-downtime-channel', 'downtimeChannel', 'downtimeChannel')}
        <p>{t('topicsHint')}</p>
        {field('units-topics', 'topics', 'topicsText')}
        <p>{t('urgentInstructionsHint')}</p>
        {field('units-instructions', 'urgentInstructions', 'urgentInstructionsText')}
        {field('units-effective-from', 'effectiveFrom', 'effectiveFrom')}
        <FormField
          id="units-expected-version"
          label={t('expectedVersion')}
          value={draft.expectedVersion === null ? '' : String(draft.expectedVersion)}
          onChange={(value) => {
            const trimmed = value.trim();
            if (trimmed === '') {
              onDraftChange({ ...draft, expectedVersion: null });
              return;
            }
            const parsed = Number(trimmed);
            onDraftChange({ ...draft, expectedVersion: Number.isFinite(parsed) ? parsed : draft.expectedVersion });
          }}
        />
        <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
          <Button type="button" onClick={onResetDraft}>{t('refresh')}</Button>
          <Button type="button" onClick={onCopyDraft}>{t('copyDraft')}</Button>
        </div>
      </Form>
      {latest !== undefined ? <p data-testid="units-latest-version">{t('version')}: {latest.version}</p> : null}
    </div>
  );
}
