/**
 * Presentational sections for the clinic visit worklist screen.
 *
 * Each section renders tokenized spacing, explicit validation alerts, valid
 * ARIA table semantics, BiDi isolation, and role-aligned controls while
 * keeping workflow state and network I/O in `ClinicVisitPage.tsx`.
 */
import type { SyntheticEvent } from 'react';
import type { ApiResult } from '../../api/useApi';
import { Button } from '../../components/Button';
import { MixedScriptText } from '../../components/MixedScriptText';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import type { StateViewActions } from '../../components/StateViews';
import { useTheme } from '../../theme/ThemeProvider';
import { IDENTIFIER_CATEGORIES, canHandoff, worklistRowLabel } from './domain';
import type { IdentifierCategory, WorklistItem } from './domain';
import type { ClinicVisitMessageKey } from './messages';

/** Translator function passed to each section component. */
export type ClinicVisitTranslator = (key: ClinicVisitMessageKey) => string;

/** Form state for identity verification. */
export interface VerifyFormState {
  /** Appointment identifier to verify. */
  appointmentId: string;
  /** Selected identifier categories for `two_identifiers`. */
  identifiers: readonly IdentifierCategory[];
  /** Selected verification method. */
  method: 'two_identifiers' | 'documented_alternate';
  /** Site-approved alternate workflow code. */
  alternateCode: string;
  /** Reason justifying the documented alternate. */
  alternateReason: string;
}

/** Form state for walk-in intake. */
export interface IntakeFormState {
  /** Walk-in patient identifier. */
  patientId: string;
  /** Walk-in intake reason. */
  reason: string;
}

/** Form state for worklist assignment and handoff. */
export interface StaffFormState {
  /** Subject identifier to assign. */
  assigneeSubject: string;
  /** Subject identifier to hand off to. */
  handoffTo: string;
  /** Reason recorded for the handoff. */
  handoffReason: string;
}

/** Form state for vitals capture. */
export interface VitalFormState {
  /** Measurement label (e.g. `pulse`). */
  kind: string;
  /** Measurement value text. */
  value: string;
  /** Measurement unit. */
  unit: string;
  /** Measurement timestamp text. */
  measuredAt: string;
}

/** Form state for appointment actions (no-show/reschedule). */
export interface ActionFormState {
  /** Reason for no-show or optional availability override for reschedule. */
  reason: string;
  /** Target timestamp for reschedule. */
  rescheduleTime: string;
}

const FOCUSABLE_TAB_INDEX = 0;

const IDENTIFIER_LABEL_KEYS: Record<IdentifierCategory, ClinicVisitMessageKey> = {
  MRN: 'identifierMrn',
  GOV_ID: 'identifierGovId',
  PATIENT_ACCOUNT: 'identifierPatientAccount',
  DOB: 'identifierDob',
  VISIT_DATE: 'identifierVisitDate',
};

/** Props for {@link Field}. */
export interface FieldProps {
  /** Visible label text bound to the input. */
  label: string;
  /** Controlled input value. */
  value: string;
  /** Form control name attribute. */
  name: string;
  /** Change handler receiving the updated string value. */
  onChange: (value: string) => void;
  /** Disables the input when true. */
  disabled?: boolean;
  /** Optional input placeholder text. */
  placeholder?: string;
}

/** Labeled single-line text input using theme spacing tokens. */
export function Field({ label, value, name, onChange, disabled, placeholder }: FieldProps) {
  const { tokens } = useTheme();
  return (
    <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <span>{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        name={name}
        disabled={disabled}
        placeholder={placeholder}
      />
    </label>
  );
}

/** Props for {@link WorklistSection}. */
export interface WorklistSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Active BCP 47 language tag for mixed-script values. */
  lang: string;
  /** Result from the facility worklist query. */
  worklist: ApiResult<WorklistItem[]>;
  /** Loaded facility code, or empty before first load. */
  loadedFacility: string;
  /** Worklist rows to render. */
  items: WorklistItem[];
  /** Currently selected worklist item identifier. */
  selectedId: string | null;
  /** Currently selected worklist row. */
  selected: WorklistItem | null;
  /** Recovery callbacks for error/session-expired states. */
  errorActions: StateViewActions;
  /** Callback invoked when a row is selected. */
  onSelect: (item: WorklistItem) => void;
}

/** Facility worklist table section with loading, empty, error, a11y, and BiDi support. */
export function WorklistSection({
  t,
  lang,
  worklist,
  loadedFacility,
  items,
  selectedId,
  selected,
  errorActions,
  onSelect,
}: WorklistSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-worklist-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-worklist-heading" style={{ margin: 0 }}>{t('worklist')}</h2>
      {worklist.status === 'loading' && loadedFacility.length > 0 ? <LoadingState /> : null}
      {worklist.status === 'error' ? (
        <div data-testid="clinic-worklist-error">
          {StateView.forTransportError(worklist.error, errorActions)}
        </div>
      ) : null}
      {worklist.status === 'ready' && loadedFacility.length > 0 && items.length === 0 ? <EmptyState /> : null}
      {items.length > 0 ? (
        <div className="table-region" role="region" aria-label={t('worklist')} tabIndex={FOCUSABLE_TAB_INDEX}>
          <table>
            <thead>
              <tr>
                <th>{t('patient')}</th>
                <th>{t('appointment')}</th>
                <th>{t('startsAt')}</th>
                <th>{t('assignee')}</th>
                <th>{t('assignedAt')}</th>
                <th>{t('priority')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <tr key={item.id} data-selected={isSelected ? 'true' : 'false'}>
                    <td>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelect(item)}
                        aria-label={`${t('patient')} ${worklistRowLabel(item)}`}
                      >
                        <bdi dir="ltr">{item.patientId}</bdi>
                      </button>
                    </td>
                    <td>
                      {item.appointmentId !== null ? (
                        <bdi dir="ltr">{item.appointmentId}</bdi>
                      ) : item.intakeReason !== null ? (
                        <MixedScriptText text={item.intakeReason} lang={lang} />
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>{item.startsAt !== null ? <bdi dir="ltr">{item.startsAt}</bdi> : '-'}</td>
                    <td>
                      {item.assigneeSubject !== null ? <bdi dir="ltr">{item.assigneeSubject}</bdi> : '-'}
                    </td>
                    <td>{item.assignedAt !== null ? <bdi dir="ltr">{item.assignedAt}</bdi> : '-'}</td>
                    <td>{item.priority}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p data-testid="clinic-selection">
        {selected !== null ? (
          <>
            {t('appointment')}: <bdi dir="ltr">{worklistRowLabel(selected)}</bdi>
          </>
        ) : (
          t('selectRow')
        )}
      </p>
    </section>
  );
}

/** Props for {@link VerifySection}. */
export interface VerifySectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Controlled verification form values. */
  form: VerifyFormState;
  /** Updates verification form state. */
  onChange: (next: VerifyFormState) => void;
  /** Submit handler. */
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>;
  /** Inline validation message, or empty string. */
  error: string;
  /** Whether the current role may verify identity. */
  allowed: boolean;
  /** Disables submit while a command is already in flight. */
  submitting: boolean;
}

/** Identity verification form using bounded identifier categories (no PII free text). */
export function VerifySection({
  t,
  form,
  onChange,
  onSubmit,
  error,
  allowed,
  submitting,
}: VerifySectionProps) {
  const { tokens } = useTheme();
  const toggleCategory = (category: IdentifierCategory, checked: boolean): void => {
    const next = checked
      ? [...form.identifiers, category]
      : form.identifiers.filter((entry) => entry !== category);
    onChange({ ...form, identifiers: next });
  };
  return (
    <section aria-labelledby="clinic-verify-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-verify-heading" style={{ margin: 0 }}>{t('verifyIdentity')}</h2>
      <form
        onSubmit={(event) => { void onSubmit(event); }}
        style={{ display: 'grid', gap: tokens.spacing.sm, maxInlineSize: '32rem' }}
      >
        <Field
          label={t('appointmentId')}
          value={form.appointmentId}
          name="appointmentId"
          disabled={!allowed}
          onChange={(appointmentId) => onChange({ ...form, appointmentId })}
        />
        <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
          <span>{t('method')}</span>
          <select
            value={form.method}
            name="method"
            disabled={!allowed}
            onChange={(event) =>
              onChange({
                ...form,
                method: event.target.value as 'two_identifiers' | 'documented_alternate',
              })
            }
          >
            <option value="two_identifiers">{t('twoIdentifiers')}</option>
            <option value="documented_alternate">{t('documentedAlternate')}</option>
          </select>
        </label>
        {form.method === 'two_identifiers' ? (
          <fieldset disabled={!allowed} style={{ display: 'grid', gap: tokens.spacing.sm, margin: 0 }}>
            <legend>{t('identifierCategories')}</legend>
            {IDENTIFIER_CATEGORIES.map((category) => (
              <label key={category} style={{ display: 'flex', gap: tokens.spacing.sm, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  name={`identifier-${category}`}
                  checked={form.identifiers.includes(category)}
                  onChange={(event) => toggleCategory(category, event.target.checked)}
                />
                <span>{t(IDENTIFIER_LABEL_KEYS[category])}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <>
            <Field
              label={t('alternateCode')}
              value={form.alternateCode}
              name="alternateCode"
              disabled={!allowed}
              onChange={(alternateCode) => onChange({ ...form, alternateCode })}
            />
            <Field
              label={t('alternateReason')}
              value={form.alternateReason}
              name="alternateReason"
              disabled={!allowed}
              onChange={(alternateReason) => onChange({ ...form, alternateReason })}
            />
          </>
        )}
        {error.length > 0 ? <p role="alert">{error}</p> : null}
        <Button type="submit" disabled={!allowed || submitting}>{t('verify')}</Button>
      </form>
    </section>
  );
}

/** Props for {@link CheckInSection}. */
export interface CheckInSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Target appointment id for check-in (selected row or verified input). */
  checkInAppointmentId: string | null;
  /** Selected worklist appointment id for encounter open and start. */
  selectedAppointmentId: string | null;
  /** Whether the role may check in appointments. */
  canCheckIn: boolean;
  /** Whether the role may open an encounter. */
  canOpen: boolean;
  /** Whether the role may start an appointment. */
  canStart: boolean;
  /** Disables command buttons while another mutation is in flight. */
  submitting: boolean;
  /** Check-in click handler. */
  onCheckIn: (id: string) => void;
  /** Open-encounter click handler. */
  onOpenEncounter: (id: string) => void;
  /** Start-appointment click handler. */
  onStart: (id: string) => void;
}

/** Check-in, encounter-open, and start-appointment command controls. */
export function CheckInSection({
  t,
  checkInAppointmentId,
  selectedAppointmentId,
  canCheckIn,
  canOpen,
  canStart,
  submitting,
  onCheckIn,
  onOpenEncounter,
  onStart,
}: CheckInSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-checkin-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-checkin-heading" style={{ margin: 0 }}>{t('checkIn')}</h2>
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        {checkInAppointmentId !== null && canCheckIn ? (
          <Button type="button" disabled={submitting} onClick={() => onCheckIn(checkInAppointmentId)}>
            {t('checkIn')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('checkIn')}</Button>
        )}
        {selectedAppointmentId !== null && canOpen ? (
          <Button type="button" disabled={submitting} onClick={() => onOpenEncounter(selectedAppointmentId)}>
            {t('openEncounter')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('openEncounter')}</Button>
        )}
        {selectedAppointmentId !== null && canStart ? (
          <Button type="button" disabled={submitting} onClick={() => onStart(selectedAppointmentId)}>
            {t('start')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('start')}</Button>
        )}
      </div>
    </section>
  );
}

/** Props for {@link IntakeSection}. */
export interface IntakeSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Controlled intake form values. */
  form: IntakeFormState;
  /** Updates intake form state. */
  onChange: (next: IntakeFormState) => void;
  /** Submit handler. */
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>;
  /** Inline validation message, or empty string. */
  error: string;
  /** Whether the role may record walk-in intake. */
  allowed: boolean;
  /** Disables submit while a command is already in flight. */
  submitting: boolean;
}

/** Walk-in intake form section. */
export function IntakeSection({
  t,
  form,
  onChange,
  onSubmit,
  error,
  allowed,
  submitting,
}: IntakeSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-intake-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-intake-heading" style={{ margin: 0 }}>{t('intake')}</h2>
      <form
        onSubmit={(event) => { void onSubmit(event); }}
        style={{ display: 'grid', gap: tokens.spacing.sm, maxInlineSize: '32rem' }}
      >
        <Field
          label={t('intakePatientId')}
          value={form.patientId}
          name="intakePatientId"
          disabled={!allowed}
          onChange={(patientId) => onChange({ ...form, patientId })}
        />
        <Field
          label={t('intakeReason')}
          value={form.reason}
          name="intakeReason"
          disabled={!allowed}
          onChange={(reason) => onChange({ ...form, reason })}
        />
        {error.length > 0 ? <p role="alert">{error}</p> : null}
        <Button type="submit" disabled={!allowed || submitting}>{t('intakeSubmit')}</Button>
      </form>
    </section>
  );
}

/** Props for {@link AssignSection}. */
export interface AssignSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Selected worklist row, if any. */
  selected: WorklistItem | null;
  /** Assignee subject input value. */
  assigneeSubject: string;
  /** Updates assignee subject. */
  onChange: (value: string) => void;
  /** Dedicated inline error message for assignment. */
  error: string;
  /** Whether the role may assign worklist rows. */
  allowed: boolean;
  /** Disables submit while a command is already in flight. */
  submitting: boolean;
  /** Assign click handler. */
  onAssign: (item: WorklistItem) => Promise<void>;
}

/** Worklist assignment section with its own alert area. */
export function AssignSection({
  t,
  selected,
  assigneeSubject,
  onChange,
  error,
  allowed,
  submitting,
  onAssign,
}: AssignSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-assign-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-assign-heading" style={{ margin: 0 }}>{t('assign')}</h2>
      <Field
        label={t('assignTo')}
        value={assigneeSubject}
        name="assigneeSubject"
        disabled={!allowed}
        onChange={onChange}
      />
      {error.length > 0 ? <p role="alert">{error}</p> : null}
      <div>
        {selected !== null && allowed ? (
          <Button type="button" disabled={submitting} onClick={() => { void onAssign(selected); }}>
            {t('assign')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('assign')}</Button>
        )}
      </div>
    </section>
  );
}

/** Props for {@link HandoffSection}. */
export interface HandoffSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Selected worklist row, if any. */
  selected: WorklistItem | null;
  /** Target receiving subject. */
  handoffTo: string;
  /** Handoff reason text. */
  handoffReason: string;
  /** Updates handoff target. */
  onChangeTo: (value: string) => void;
  /** Updates handoff reason. */
  onChangeReason: (value: string) => void;
  /** Inline validation message, or empty string. */
  error: string;
  /** Whether the role may hand off worklist rows. */
  allowed: boolean;
  /** Disables submit while a command is already in flight. */
  submitting: boolean;
  /** Handoff click handler. */
  onHandoff: (item: WorklistItem) => Promise<void>;
}

/** Worklist handoff section requiring both an active assignee and an authorized role. */
export function HandoffSection({
  t,
  selected,
  handoffTo,
  handoffReason,
  onChangeTo,
  onChangeReason,
  error,
  allowed,
  submitting,
  onHandoff,
}: HandoffSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-handoff-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-handoff-heading" style={{ margin: 0 }}>{t('handoff')}</h2>
      {selected === null || canHandoff(selected) ? null : <p role="status">{t('handoffNeedsAssignee')}</p>}
      <Field label={t('handoffTo')} value={handoffTo} name="handoffTo" disabled={!allowed} onChange={onChangeTo} />
      <Field
        label={t('handoffReason')}
        value={handoffReason}
        name="handoffReason"
        disabled={!allowed}
        onChange={onChangeReason}
      />
      {error.length > 0 ? <p role="alert">{error}</p> : null}
      <div>
        {selected !== null && canHandoff(selected) && allowed ? (
          <Button type="button" disabled={submitting} onClick={() => { void onHandoff(selected); }}>
            {t('handoffSubmit')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('handoffSubmit')}</Button>
        )}
      </div>
    </section>
  );
}

/** Props for {@link VitalsSection}. */
export interface VitalsSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** True when the current role cannot record vitals. */
  vitalsBlocked: boolean;
  /** Controlled vitals form values. */
  form: VitalFormState;
  /** Updates vitals form state. */
  onChange: (next: VitalFormState) => void;
  /** Submit handler. */
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>;
  /** Inline validation message, or empty string. */
  error: string;
  /** Disables submit while a command is already in flight. */
  submitting: boolean;
}

/** Vitals capture section posting clinician-observed entries to the chart API. */
export function VitalsSection({
  t,
  vitalsBlocked,
  form,
  onChange,
  onSubmit,
  error,
  submitting,
}: VitalsSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-vitals-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-vitals-heading" style={{ margin: 0 }}>{t('vitals')}</h2>
      {vitalsBlocked ? <p role="status">{t('vitalsForbidden')}</p> : null}
      <form
        onSubmit={(event) => { void onSubmit(event); }}
        style={{ display: 'grid', gap: tokens.spacing.sm, maxInlineSize: '32rem' }}
      >
        <Field label={t('vitalsKind')} value={form.kind} name="vitalKind" disabled={vitalsBlocked} onChange={(kind) => onChange({ ...form, kind })} />
        <Field label={t('vitalsValue')} value={form.value} name="vitalValue" disabled={vitalsBlocked} onChange={(value) => onChange({ ...form, value })} />
        <Field label={t('vitalsUnit')} value={form.unit} name="vitalUnit" disabled={vitalsBlocked} onChange={(unit) => onChange({ ...form, unit })} />
        <Field
          label={t('vitalsTime')}
          value={form.measuredAt}
          name="vitalTime"
          disabled={vitalsBlocked}
          placeholder="2026-01-02T09:00:00Z"
          onChange={(measuredAt) => onChange({ ...form, measuredAt })}
        />
        {error.length > 0 ? <p role="alert">{error}</p> : null}
        <Button type="submit" disabled={vitalsBlocked || submitting}>{t('vitalsSubmit')}</Button>
      </form>
    </section>
  );
}

/** Props for {@link ActionsSection}. */
export interface ActionsSectionProps {
  /** Translator function. */
  t: ClinicVisitTranslator;
  /** Selected appointment identifier, if any. */
  selectedAppointmentId: string | null;
  /** Controlled action form values. */
  form: ActionFormState;
  /** Updates action form state. */
  onChange: (next: ActionFormState) => void;
  /** Inline validation message, or empty string. */
  error: string;
  /** Whether the role may complete an appointment. */
  canComplete: boolean;
  /** Whether the role may record no-show or reschedule. */
  canRescheduleOrNoShow: boolean;
  /** Disables command buttons while another mutation is in flight. */
  submitting: boolean;
  /** Complete click handler. */
  onComplete: (id: string) => void;
  /** No-show click handler. */
  onNoShow: (id: string) => void;
  /** Reschedule click handler. */
  onReschedule: (id: string) => void;
}

/** Appointment disposition and reschedule action section. */
export function ActionsSection({
  t,
  selectedAppointmentId,
  form,
  onChange,
  error,
  canComplete,
  canRescheduleOrNoShow,
  submitting,
  onComplete,
  onNoShow,
  onReschedule,
}: ActionsSectionProps) {
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="clinic-actions-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="clinic-actions-heading" style={{ margin: 0 }}>{t('appointmentActions')}</h2>
      <Field
        label={t('actionReason')}
        value={form.reason}
        name="actionReason"
        disabled={!canRescheduleOrNoShow}
        onChange={(reason) => onChange({ ...form, reason })}
      />
      <Field
        label={t('rescheduleTime')}
        value={form.rescheduleTime}
        name="rescheduleTime"
        disabled={!canRescheduleOrNoShow}
        placeholder="2026-01-02T10:00:00Z"
        onChange={(rescheduleTime) => onChange({ ...form, rescheduleTime })}
      />
      {error.length > 0 ? <p role="alert">{error}</p> : null}
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        {selectedAppointmentId !== null && canComplete ? (
          <Button type="button" disabled={submitting} onClick={() => onComplete(selectedAppointmentId)}>
            {t('complete')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('complete')}</Button>
        )}
        {selectedAppointmentId !== null && canRescheduleOrNoShow ? (
          <Button type="button" disabled={submitting} onClick={() => onNoShow(selectedAppointmentId)}>
            {t('noShow')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('noShow')}</Button>
        )}
        {selectedAppointmentId !== null && canRescheduleOrNoShow ? (
          <Button type="button" disabled={submitting} onClick={() => onReschedule(selectedAppointmentId)}>
            {t('reschedule')}
          </Button>
        ) : (
          <Button type="button" disabled>{t('reschedule')}</Button>
        )}
      </div>
    </section>
  );
}
