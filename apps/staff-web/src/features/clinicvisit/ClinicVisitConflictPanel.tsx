/**
 * Conflict comparison and copy-fallback UI for the clinic visit worklist screen.
 *
 * Keeps typed draft data visible alongside the latest server record so staff
 * can resolve stale-version conflicts without losing entered work (WEB-09).
 */
import { Button } from '../../components/Button';
import { useTheme } from '../../theme/ThemeProvider';
import type {
  ActionFormState,
  ClinicVisitTranslator,
  IntakeFormState,
  StaffFormState,
  VerifyFormState,
  VitalFormState,
} from './ClinicVisitSections';
import type { AppointmentSummary, WorklistItem } from './domain';

/** Snapshot of all editable draft forms on the clinic visit screen. */
export interface ClinicVisitDrafts {
  /** Verification draft state. */
  verify: VerifyFormState;
  /** Walk-in intake draft state. */
  intake: IntakeFormState;
  /** Assignment and handoff draft state. */
  staff: StaffFormState;
  /** Vitals capture draft state. */
  vital: VitalFormState;
  /** Appointment action draft state. */
  action: ActionFormState;
}

/** Returns true when any user-editable clinic visit field contains unsaved input. */
export function hasUnsavedClinicDrafts(drafts: ClinicVisitDrafts): boolean {
  const { verify, intake, staff, vital, action } = drafts;
  const textFields = [
    verify.alternateCode,
    verify.alternateReason,
    intake.patientId,
    intake.reason,
    staff.assigneeSubject,
    staff.handoffTo,
    staff.handoffReason,
    vital.value,
    vital.measuredAt,
    action.reason,
    action.rescheduleTime,
  ];
  return verify.identifiers.length > 0 || textFields.some((value) => value.trim().length > 0);
}

/** Formats local draft state as deterministic JSON text for clipboard/fallback copy. */
export function formatClinicDraftSnapshot(drafts: ClinicVisitDrafts): string {
  return JSON.stringify(drafts, null, 2);
}

/** Props for {@link ClinicVisitConflictPanel}. */
export interface ClinicVisitConflictPanelProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Current typed local drafts. */
  drafts: ClinicVisitDrafts;
  /** Latest loaded worklist row, if selected. */
  selected: WorklistItem | null;
  /** Latest loaded appointment summary, if available. */
  appointment: AppointmentSummary | null;
  /** Whether the inline comparison panel is open. */
  compareOpen: boolean;
  /** Fallback text displayed when clipboard copy is requested. */
  copyText: string | null;
  /** Status announcement describing copy result. */
  copyNotice: string;
  /** Closes the comparison panel. */
  onCloseCompare: () => void;
}

/** Inline comparison and selectable draft copy panel used on 409/412 conflicts. */
export function ClinicVisitConflictPanel({
  t,
  drafts,
  selected,
  appointment,
  compareOpen,
  copyText,
  copyNotice,
  onCloseCompare,
}: ClinicVisitConflictPanelProps) {
  const { tokens } = useTheme();
  if (!compareOpen && copyText === null && copyNotice.length === 0) {
    return null;
  }
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
      {compareOpen ? (
        <section
          aria-labelledby="clinic-compare-heading"
          data-testid="clinic-compare-panel"
          style={{
            display: 'grid',
            gap: tokens.spacing.sm,
            padding: tokens.spacing.md,
            border: `1px solid ${tokens.border}`,
          }}
        >
          <h2 id="clinic-compare-heading" style={{ margin: 0 }}>{t('compareTitle')}</h2>
          <div style={{ display: 'grid', gap: tokens.spacing.md }}>
            <div>
              <strong>{t('localDraft')}</strong>
              <pre dir="ltr" style={{ margin: 0, overflowX: 'auto' }}>
                {formatClinicDraftSnapshot(drafts)}
              </pre>
            </div>
            <div>
              <strong>{t('serverRecord')}</strong>
              <pre dir="ltr" style={{ margin: 0, overflowX: 'auto' }}>
                {JSON.stringify({ worklistItem: selected, appointment }, null, 2)}
              </pre>
            </div>
          </div>
          <div>
            <Button type="button" onClick={onCloseCompare}>{t('closeCompare')}</Button>
          </div>
        </section>
      ) : null}
      {copyNotice.length > 0 ? <p role="status">{copyNotice}</p> : null}
      {copyText !== null ? (
        <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
          <span>{t('copyFallback')}</span>
          <textarea readOnly dir="ltr" value={copyText} rows={4} />
        </label>
      ) : null}
    </div>
  );
}
