/**
 * Clinic visit worklist screen (CLN-02, CLN-03, WEB-09).
 *
 * Orchestrates facility worklist loading, identity verification using bounded
 * categories, check-in, walk-in intake, assignment, handoff, persisted vitals
 * capture, encounter opening, and appointment lifecycle commands.
 */
import { useCallback, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import type { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRole } from '../../app/useRole';
import { Button } from '../../components/Button';
import { StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useBreakpoint } from '../../theme/useBreakpoint';
import {
  ActionsSection, AssignSection, CheckInSection, Field, HandoffSection,
  IntakeSection, VerifySection, VitalsSection, WorklistSection,
} from './ClinicVisitSections';
import type {
  ActionFormState, IntakeFormState, StaffFormState, VerifyFormState, VitalFormState,
} from './ClinicVisitSections';
import {
  assignWorklistItem, createIntake, handoffWorklistItem,
  listWorklist, recordVitals, verifyIdentity,
} from './api';
import type { VerificationValidationError, WorklistItem } from './domain';
import {
  canHandoffRole, canManageReception, canOpenEncounter, canRecordVitals,
  canStartOrComplete, validateIntake, validateVerification, validateVitals,
} from './domain';
import { clinicVisitText } from './messages';
import type { ClinicVisitMessageKey } from './messages';
import { toClinicTransportError, useClinicVisitAppointment } from './useClinicVisitAppointment';

interface FieldErrors {
  verify: string; intake: string; assign: string; handoff: string; vitals: string; action: string;
}
const EMPTY_ERRORS: FieldErrors = { verify: '', intake: '', assign: '', handoff: '', vitals: '', action: '' };
const INITIAL_VERIFY: VerifyFormState = {
  appointmentId: '', identifiers: [], method: 'two_identifiers', alternateCode: '', alternateReason: '',
};
const INITIAL_INTAKE: IntakeFormState = { patientId: '', reason: '' };
const INITIAL_STAFF: StaffFormState = { assigneeSubject: '', handoffTo: '', handoffReason: '' };
const INITIAL_VITAL: VitalFormState = { kind: 'pulse', value: '', unit: '/min', measuredAt: '' };
const INITIAL_ACTION: ActionFormState = { reason: '', rescheduleTime: '' };
const VERIFY_ERROR_KEYS: Record<VerificationValidationError, ClinicVisitMessageKey> = {
  'appointment-required': 'fieldRequired',
  'alternate-required': 'alternateRequired',
  'two-identifiers-required': 'twoIdentifiersRequired',
  'invalid-identifiers': 'invalidIdentifiers',
  'strong-identifier-required': 'strongIdentifierRequired',
};
const VITAL_ERROR_KEYS = {
  missing: 'fieldRequired', 'invalid-number': 'invalidNumber', 'invalid-time': 'invalidTime',
} as const;

function commandErrorNotice(error: TransportError | undefined, onReload: () => void): ReactNode {
  if (error === undefined) { return null; }
  return (
    <div data-testid="clinic-command-error">
      {StateView.forTransportError(error, { onRetry: onReload, onReload })}
    </div>
  );
}

/**
 * Clinic visit worklist screen (CLN-02, CLN-03, WEB-09).
 *
 * Supports facility worklist loading, bounded identifier-category verification,
 * check-in (even before the booked appointment is on the worklist), walk-in
 * intake, assignment, handoff, persisted vitals capture, encounter opening,
 * and appointment lifecycle actions.
 */
export function ClinicVisitPage() {
  const organizationId = useActiveOrganization();
  const role = useRole();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const breakpoint = useBreakpoint();
  const t = useCallback((key: ClinicVisitMessageKey) => clinicVisitText(locale, key), [locale]);
  const [facilityCode, setFacilityCode] = useState('');
  const [loadedFacility, setLoadedFacility] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [status, setStatus] = useState('');
  const [verifyForm, setVerifyForm] = useState<VerifyFormState>(INITIAL_VERIFY);
  const [intakeForm, setIntakeForm] = useState<IntakeFormState>(INITIAL_INTAKE);
  const [staffForm, setStaffForm] = useState<StaffFormState>(INITIAL_STAFF);
  const [vitalForm, setVitalForm] = useState<VitalFormState>(INITIAL_VITAL);
  const [actionForm, setActionForm] = useState<ActionFormState>(INITIAL_ACTION);
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const setError = useCallback((field: keyof FieldErrors, message: string) => {
    setErrors((prev) => ({ ...prev, [field]: message }));
  }, []);

  const worklist = useApi<WorklistItem[]>(
    (signal) =>
      loadedFacility.trim().length === 0
        ? Promise.resolve([])
        : listWorklist(loadedFacility.trim(), organizationId, undefined, signal),
    [loadedFacility, organizationId],
  );
  const items = worklist.status === 'ready' ? worklist.data : [];
  const selected = items.find((item) => item.id === selectedId) ?? null;

  const runCommand = useCallback(async (fn: () => Promise<void>) => {
    setCommandError(undefined);
    setStatus('');
    try { await fn(); } catch (failure) {
      const err = toClinicTransportError(failure);
      setCommandError(err);
      if (err.code === 'OUTSIDE_AVAILABILITY') { setError('action', t('outsideAvailabilityReason')); }
    }
  }, [setError, t]);

  const appt = useClinicVisitAppointment({
    organizationId, t, runCommand, reloadWorklist: worklist.reload,
    actionForm, setActionForm, setActionError: (msg) => setError('action', msg), setStatus,
  });

  const reloadAll = useCallback(() => {
    setCommandError(undefined);
    worklist.reload();
    const id = selected?.appointmentId;
    if (id !== undefined && id !== null) { void appt.loadAppointment(id).catch(() => undefined); }
  }, [worklist, selected, appt]);

  const onLoadWorklist = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault(); setSelectedId(null); appt.clearAppointment(); setLoadedFacility(facilityCode.trim());
  };
  const onVerify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = { ...verifyForm, appointmentId: verifyForm.appointmentId.trim() };
    const validation = validateVerification(input);
    if (validation !== null) { setError('verify', t(VERIFY_ERROR_KEYS[validation])); return; }
    setError('verify', '');
    await runCommand(async () => { await verifyIdentity(input, organizationId); setStatus(t('verified')); worklist.reload(); });
  };
  const onIntake = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = { facilityCode: (loadedFacility.length > 0 ? loadedFacility : facilityCode).trim(), patientId: intakeForm.patientId.trim(), reason: intakeForm.reason.trim() };
    if (validateIntake(input) !== null) { setError('intake', t('fieldRequired')); return; }
    setError('intake', '');
    await runCommand(async () => { await createIntake(input, organizationId); setIntakeForm(INITIAL_INTAKE); setStatus(t('intakeCreated')); worklist.reload(); });
  };
  const onAssign = async (item: WorklistItem) => {
    if (staffForm.assigneeSubject.trim().length === 0) { setError('assign', t('fieldRequired')); return; }
    setError('assign', '');
    await runCommand(async () => { await assignWorklistItem(item.id, item.version, staffForm.assigneeSubject.trim(), organizationId); setStatus(t('assigned')); setStaffForm((prev) => ({ ...prev, assigneeSubject: '' })); worklist.reload(); });
  };
  const onHandoff = async (item: WorklistItem) => {
    if (staffForm.handoffTo.trim().length === 0 || staffForm.handoffReason.trim().length === 0) { setError('handoff', t('fieldRequired')); return; }
    setError('handoff', '');
    await runCommand(async () => { await handoffWorklistItem({ itemId: item.id, version: item.version, toSubject: staffForm.handoffTo.trim(), reason: staffForm.handoffReason.trim(), organizationId }); setStatus(t('handedOff')); setStaffForm((prev) => ({ ...prev, handoffTo: '', handoffReason: '' })); worklist.reload(); });
  };
  const onRecordVitals = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRecordVitals(role)) { setError('vitals', t('vitalsForbidden')); return; }
    const result = validateVitals({ patientId: selected?.patientId ?? '', ...vitalForm });
    if (!result.ok) { setError('vitals', t(VITAL_ERROR_KEYS[result.error])); return; }
    setError('vitals', '');
    await runCommand(async () => {
      await recordVitals({ patientId: result.value.patientId, encounterId: selected?.appointmentId ?? null, originalText: result.value.kind, value: String(result.value.value), unit: result.value.unit, measuredAt: result.value.measuredAt }, organizationId);
      setStatus(`${t('vitalsRecorded')} ${result.value.kind} ${result.value.value} ${result.value.unit} ${result.value.measuredAt}`);
      setVitalForm((prev) => ({ ...prev, value: '' }));
    });
  };
  const onSelectRow = (item: WorklistItem) => {
    setSelectedId(item.id); appt.clearAppointment();
    if (item.appointmentId !== null) {
      const nextId = item.appointmentId;
      setVerifyForm((prev) => ({ ...prev, appointmentId: nextId }));
      void appt.loadAppointment(nextId).catch(() => undefined);
    }
  };

  const receptionAllowed = canManageReception(role);
  const selectedAppointmentId = selected?.appointmentId ?? null;
  const checkInAppointmentId = selectedAppointmentId ?? (verifyForm.appointmentId.trim().length > 0 ? verifyForm.appointmentId.trim() : null);
  return (
    <div className="page" data-breakpoint={breakpoint} style={{ display: 'grid', gap: tokens.spacing.lg, minInlineSize: 0 }}>
      <h1 style={{ margin: 0, fontSize: 'var(--sc-type-heading-size)', lineHeight: 'var(--sc-type-heading-line-height)' }}>{t('title')}</h1>
      {commandErrorNotice(commandError, reloadAll)}
      {appt.appointmentError !== undefined ? <div data-testid="clinic-appointment-error">{StateView.forTransportError(appt.appointmentError, { onRetry: reloadAll, onReload: reloadAll })}</div> : null}
      <form aria-label={t('loadWorklist')} onSubmit={onLoadWorklist} style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label={t('facilityCode')} value={facilityCode} name="facilityCode" onChange={setFacilityCode} />
        <Button type="submit">{t('loadWorklist')}</Button>
      </form>
      <WorklistSection t={t} worklist={worklist} loadedFacility={loadedFacility} items={items} selectedId={selectedId} selected={selected} onSelect={onSelectRow} />
      <VerifySection t={t} form={verifyForm} onChange={setVerifyForm} onSubmit={onVerify} error={errors.verify} allowed={receptionAllowed} />
      <CheckInSection t={t} checkInAppointmentId={checkInAppointmentId} selectedAppointmentId={selectedAppointmentId} canCheckIn={receptionAllowed} canOpen={canOpenEncounter(role)} canStart={canStartOrComplete(role)} onCheckIn={appt.onCheckIn} onOpenEncounter={appt.onOpenEncounter} onStart={appt.onStart} />
      <IntakeSection t={t} form={intakeForm} onChange={setIntakeForm} onSubmit={onIntake} error={errors.intake} allowed={canHandoffRole(role)} />
      <AssignSection t={t} selected={selected} assigneeSubject={staffForm.assigneeSubject} onChange={(assigneeSubject) => setStaffForm((prev) => ({ ...prev, assigneeSubject }))} error={errors.assign} allowed={receptionAllowed} onAssign={onAssign} />
      <HandoffSection t={t} selected={selected} handoffTo={staffForm.handoffTo} handoffReason={staffForm.handoffReason} onChangeTo={(handoffTo) => setStaffForm((prev) => ({ ...prev, handoffTo }))} onChangeReason={(handoffReason) => setStaffForm((prev) => ({ ...prev, handoffReason }))} error={errors.handoff} allowed={canHandoffRole(role)} onHandoff={onHandoff} />
      <VitalsSection t={t} vitalsBlocked={!canRecordVitals(role)} form={vitalForm} onChange={setVitalForm} onSubmit={onRecordVitals} error={errors.vitals} />
      <ActionsSection t={t} selectedAppointmentId={selectedAppointmentId} form={actionForm} onChange={setActionForm} error={errors.action} canComplete={canStartOrComplete(role)} canRescheduleOrNoShow={receptionAllowed} onComplete={appt.onComplete} onNoShow={appt.onNoShow} onReschedule={appt.onReschedule} />
      <p aria-live="polite" data-testid="clinic-status">{status}</p>
    </div>
  );
}
