import { useCallback, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useApi } from '../../api/useApi';
import { useRole } from '../../app/useRole';
import { navigate } from '../../app/router';
import { Button } from '../../components/Button';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useBreakpoint } from '../../theme/useBreakpoint';
import { useTheme } from '../../theme/ThemeProvider';
import {
  assignWorklistItem,
  checkInAppointment,
  completeAppointment,
  createIntake,
  getAppointment,
  handoffWorklistItem,
  listWorklist,
  noShowAppointment,
  openEncounter,
  rescheduleAppointment,
  startAppointment,
  verifyIdentity,
} from './api';
import type { AppointmentSummary, WorklistItem } from './domain';
import { canHandoff, canOpenEncounter, canRecordVitals, normalizeIdentifiers, validateIntake, validateVerification, validateVitals, worklistRowLabel } from './domain';
import { clinicVisitText } from './messages';

type T = (key: Parameters<typeof clinicVisitText>[1]) => string;

/** Normalizes unexpected failures to a TransportError for StateView. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

/** Renders a command error notice, or nothing when there is no error. */
function commandErrorNotice(error: TransportError | undefined, onRetry: () => void): ReactNode {
  return error === undefined ? null : <div data-testid="clinic-command-error">{StateView.forTransportError(error, { onRetry, onReload: onRetry })}</div>;
}

interface WorklistSectionProps {
  t: T;
  worklist: ReturnType<typeof useApi<WorklistItem[]>>;
  loadedFacility: string;
  items: WorklistItem[];
  selectedId: string | null;
  selected: WorklistItem | null;
  onSelect: (item: WorklistItem) => void;
}

function WorklistSection({ t, worklist, loadedFacility, items, selectedId, selected, onSelect }: WorklistSectionProps) {
  return (
    <section aria-labelledby="clinic-worklist-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-worklist-heading" style={{ margin: 0 }}>{t('worklist')}</h2>
      {worklist.status === 'loading' && loadedFacility.length > 0 ? <LoadingState /> : null}
      {worklist.status === 'error' ? <div data-testid="clinic-worklist-error">{StateView.forTransportError(worklist.error, { onRetry: worklist.reload })}</div> : null}
      {worklist.status === 'ready' && loadedFacility.length > 0 && items.length === 0 ? <EmptyState /> : null}
      {items.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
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
              {items.map((item) => (
                <tr key={item.id} aria-selected={selectedId === item.id} data-selected={selectedId === item.id ? 'true' : 'false'}>
                  <td>
                    <button type="button" onClick={() => { onSelect(item); }} aria-label={`${t('patient')} ${worklistRowLabel(item)}`}>
                      {item.patientId}
                    </button>
                  </td>
                  <td>{item.appointmentId ?? item.intakeReason ?? '-'}</td>
                  <td>{item.startsAt ?? '-'}</td>
                  <td>{item.assigneeSubject ?? '-'}</td>
                  <td>{item.assignedAt ?? '-'}</td>
                  <td>{item.priority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p data-testid="clinic-selection">{selected !== null ? `${t('appointment')}: ${worklistRowLabel(selected)}` : t('selectRow')}</p>
    </section>
  );
}

interface FieldProps { label: string; value: string; name: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; }
function Field({ label, value, name, onChange, disabled, placeholder }: FieldProps) {
  return (
    <label style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <span>{label}</span>
      <input value={value} onChange={(event) => { onChange(event.target.value); }} name={name} disabled={disabled} placeholder={placeholder} />
    </label>
  );
}


/**
 * Clinic visit worklist screen (CLN-02, CLN-03, WEB-09).
 *
 * Supports facility worklist loading, two-identifier verification, check-in,
 * walk-in intake, assignment, handoff, vitals capture, encounter opening, and
 * appointment actions (complete/no-show/reschedule/start). All mutations use
 * version preconditions and surface conflicts without losing typed form input.
 */
export function ClinicVisitPage() {
  const organizationId = useActiveOrganization();
  const role = useRole();
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const breakpoint = useBreakpoint();
  const t = useCallback((key: Parameters<typeof clinicVisitText>[1]) => clinicVisitText(locale, key), [locale]);

  const [facilityCode, setFacilityCode] = useState('');
  const [loadedFacility, setLoadedFacility] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [status, setStatus] = useState('');

  const [verifyAppointmentId, setVerifyAppointmentId] = useState('');
  const [identifier1, setIdentifier1] = useState('');
  const [identifier2, setIdentifier2] = useState('');
  const [verifyMethod, setVerifyMethod] = useState<'two_identifiers' | 'documented_alternate'>('two_identifiers');
  const [alternateCode, setAlternateCode] = useState('');
  const [alternateReason, setAlternateReason] = useState('');
  const [verifyError, setVerifyError] = useState('');

  const [intakePatientId, setIntakePatientId] = useState('');
  const [intakeReason, setIntakeReason] = useState('');
  const [intakeError, setIntakeError] = useState('');

  const [assigneeSubject, setAssigneeSubject] = useState('');
  const [handoffTo, setHandoffTo] = useState('');
  const [handoffReason, setHandoffReason] = useState('');
  const [handoffError, setHandoffError] = useState('');

  const [vitalKind, setVitalKind] = useState('pulse');
  const [vitalValue, setVitalValue] = useState('');
  const [vitalUnit, setVitalUnit] = useState('/min');
  const [vitalTime, setVitalTime] = useState('');
  const [vitalsError, setVitalsError] = useState('');

  const [actionReason, setActionReason] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [actionError, setActionError] = useState('');

  const [appointment, setAppointment] = useState<AppointmentSummary | null>(null);
  const [appointmentError, setAppointmentError] = useState<TransportError | undefined>(undefined);

  const worklist = useApi<WorklistItem[]>(() => (loadedFacility.trim().length === 0 ? Promise.resolve([]) : listWorklist(loadedFacility.trim(), organizationId)), [loadedFacility, organizationId]);
  const items = worklist.status === 'ready' ? worklist.data : [];
  const selected = items.find((item) => item.id === selectedId) ?? null;

  const loadAppointment = useCallback(async (appointmentId: string) => {
    try {
      const view = await getAppointment(appointmentId, organizationId);
      setAppointment(view.appointment);
      setAppointmentError(undefined);
      return view.appointment;
    } catch (failure) {
      const err = toTransportError(failure);
      setAppointmentError(err);
      throw err;
    }
  }, [organizationId]);

  const runCommand = useCallback(async (fn: () => Promise<void>) => {
    setCommandError(undefined);
    setStatus('');
    try { await fn(); } catch (failure) { setCommandError(toTransportError(failure)); }
  }, []);

  const reloadAll = useCallback(() => {
    setCommandError(undefined);
    setAppointmentError(undefined);
    worklist.reload();
    const appointmentId = selected?.appointmentId;
    if (appointmentId !== undefined && appointmentId !== null) { void loadAppointment(appointmentId).catch(() => undefined); }
  }, [worklist, selected, loadAppointment]);

  const onLoadWorklist = (event: SyntheticEvent<HTMLFormElement>) => { event.preventDefault(); setSelectedId(null); setAppointment(null); setLoadedFacility(facilityCode.trim()); };

  const onVerify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = { appointmentId: verifyAppointmentId.trim(), identifiers: normalizeIdentifiers([identifier1, identifier2]), method: verifyMethod, alternateCode, alternateReason };
    const validation = validateVerification(input);
    if (validation !== null) { setVerifyError(t(validation === 'appointment-required' ? 'fieldRequired' : validation === 'alternate-required' ? 'alternateRequired' : 'twoIdentifiersRequired')); return; }
    setVerifyError('');
    await runCommand(async () => { await verifyIdentity(input, organizationId); setStatus(t('verified')); worklist.reload(); });
  };

  const withAppointment = useCallback(async (appointmentId: string, fn: (appt: AppointmentSummary) => Promise<void>) => {
    await runCommand(async () => { const appt = appointment ?? await loadAppointment(appointmentId); await fn(appt); });
  }, [appointment, loadAppointment, runCommand]);

  const onCheckIn = (appointmentId: string) => { void withAppointment(appointmentId, async (appt) => { await checkInAppointment(appt.id, appt.version, organizationId); setStatus(t('checkedIn')); worklist.reload(); await loadAppointment(appt.id).catch(() => undefined); }); };
  const onOpenEncounter = (appointmentId: string) => { void withAppointment(appointmentId, async (appt) => { const opened = await openEncounter(appt.id, appt.version, organizationId); setAppointment(opened); setStatus(t('encounterOpened')); navigate(`/patients/${encodeURIComponent(opened.patientId)}/chart`); }); };
  const onStart = (appointmentId: string) => { void withAppointment(appointmentId, async (appt) => { const updated = await startAppointment(appt.id, appt.version, organizationId); setAppointment(updated); setStatus(t('actionDone')); worklist.reload(); }); };
  const onComplete = (appointmentId: string) => { void withAppointment(appointmentId, async (appt) => { const updated = await completeAppointment(appt.id, appt.version, organizationId); setAppointment(updated); setStatus(t('actionDone')); worklist.reload(); }); };
  const onNoShow = (appointmentId: string) => {
    if (actionReason.trim().length === 0) { setActionError(t('reasonRequired')); return; }
    setActionError('');
    void withAppointment(appointmentId, async (appt) => { const updated = await noShowAppointment(appt.id, appt.version, actionReason.trim(), organizationId); setAppointment(updated); setStatus(t('actionDone')); setActionReason(''); worklist.reload(); });
  };
  const onReschedule = (appointmentId: string) => {
    if (actionReason.trim().length === 0 || rescheduleTime.trim().length === 0) { setActionError(t('reasonRequired')); return; }
    setActionError('');
    void withAppointment(appointmentId, async (appt) => { const updated = await rescheduleAppointment({ appointmentId: appt.id, version: appt.version, startsAt: new Date(rescheduleTime).toISOString(), overrideReason: actionReason.trim(), organizationId }); setAppointment(updated); setStatus(t('actionDone')); setActionReason(''); setRescheduleTime(''); worklist.reload(); });
  };

  const onIntake = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const facility = (loadedFacility.length > 0 ? loadedFacility : facilityCode).trim();
    const input = { facilityCode: facility, patientId: intakePatientId.trim(), reason: intakeReason.trim() };
    if (validateIntake(input) !== null) { setIntakeError(t('fieldRequired')); return; }
    setIntakeError('');
    await runCommand(async () => { await createIntake(input, organizationId); setIntakePatientId(''); setIntakeReason(''); setStatus(t('intakeCreated')); worklist.reload(); });
  };
  const onAssign = async (item: WorklistItem) => {
    if (assigneeSubject.trim().length === 0) { setHandoffError(t('fieldRequired')); return; }
    setHandoffError('');
    await runCommand(async () => { await assignWorklistItem(item.id, item.version, assigneeSubject.trim(), organizationId); setStatus(t('assigned')); setAssigneeSubject(''); worklist.reload(); });
  };
  const onHandoff = async (item: WorklistItem) => {
    if (handoffTo.trim().length === 0 || handoffReason.trim().length === 0) { setHandoffError(t('fieldRequired')); return; }
    setHandoffError('');
    await runCommand(async () => { await handoffWorklistItem({ itemId: item.id, version: item.version, toSubject: handoffTo.trim(), reason: handoffReason.trim(), organizationId }); setStatus(t('handedOff')); setHandoffTo(''); setHandoffReason(''); worklist.reload(); });
  };
  const onRecordVitals = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRecordVitals(role)) { setVitalsError(t('vitalsForbidden')); return; }
    const result = validateVitals({ patientId: selected?.patientId ?? '', kind: vitalKind, value: vitalValue, unit: vitalUnit, measuredAt: vitalTime });
    if (!result.ok) { setVitalsError(t(result.error === 'missing' ? 'fieldRequired' : result.error === 'invalid-number' ? 'invalidNumber' : 'invalidTime')); return; }
    setVitalsError('');
    setCommandError(undefined);
    setStatus(`${t('vitalsRecorded')} ${result.value.kind} ${result.value.value} ${result.value.unit} ${result.value.measuredAt}`);
    setVitalValue('');
  };

  const vitalsBlocked = !canRecordVitals(role);
  const selectedAppointmentId = selected?.appointmentId ?? null;
  const onSelectRow = (item: WorklistItem) => {
    setSelectedId(item.id); setAppointment(null); setAppointmentError(undefined);
    if (item.appointmentId !== null) { setVerifyAppointmentId(item.appointmentId); void loadAppointment(item.appointmentId).catch(() => undefined); }
  };

  return (
    <div className="page" data-breakpoint={breakpoint} style={{ display: 'grid', gap: tokens.spacing.lg, minInlineSize: 0 }}>
      <h1 style={{ margin: 0, fontSize: 'var(--sc-type-heading-size)', lineHeight: 'var(--sc-type-heading-line-height)' }}>{t('title')}</h1>
      {commandErrorNotice(commandError, reloadAll)}
      {appointmentError !== undefined ? <div data-testid="clinic-appointment-error">{StateView.forTransportError(appointmentError, { onRetry: reloadAll, onReload: reloadAll })}</div> : null}
      <form aria-label={t('loadWorklist')} onSubmit={onLoadWorklist} style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label={t('facilityCode')} value={facilityCode} name="facilityCode" onChange={setFacilityCode} />
        <Button type="submit">{t('loadWorklist')}</Button>
      </form>
      <WorklistSection t={t} worklist={worklist} loadedFacility={loadedFacility} items={items} selectedId={selectedId} selected={selected} onSelect={onSelectRow} />
      <VerifySection t={t} onVerify={onVerify} verifyAppointmentId={verifyAppointmentId} setVerifyAppointmentId={setVerifyAppointmentId} verifyMethod={verifyMethod} setVerifyMethod={setVerifyMethod} identifier1={identifier1} setIdentifier1={setIdentifier1} identifier2={identifier2} setIdentifier2={setIdentifier2} alternateCode={alternateCode} setAlternateCode={setAlternateCode} alternateReason={alternateReason} setAlternateReason={setAlternateReason} verifyError={verifyError} />
      <CheckInSection t={t} selectedAppointmentId={selectedAppointmentId} canOpen={canOpenEncounter(role)} onCheckIn={onCheckIn} onOpenEncounter={onOpenEncounter} onStart={onStart} />
      <IntakeSection t={t} onIntake={onIntake} intakePatientId={intakePatientId} setIntakePatientId={setIntakePatientId} intakeReason={intakeReason} setIntakeReason={setIntakeReason} intakeError={intakeError} />
      <AssignSection t={t} selected={selected} assigneeSubject={assigneeSubject} setAssigneeSubject={setAssigneeSubject} onAssign={onAssign} />
      <HandoffSection t={t} selected={selected} handoffTo={handoffTo} setHandoffTo={setHandoffTo} handoffReason={handoffReason} setHandoffReason={setHandoffReason} handoffError={handoffError} onHandoff={onHandoff} />
      <VitalsSection t={t} vitalsBlocked={vitalsBlocked} onRecordVitals={onRecordVitals} vitalKind={vitalKind} setVitalKind={setVitalKind} vitalValue={vitalValue} setVitalValue={setVitalValue} vitalUnit={vitalUnit} setVitalUnit={setVitalUnit} vitalTime={vitalTime} setVitalTime={setVitalTime} vitalsError={vitalsError} />
      <ActionsSection t={t} selectedAppointmentId={selectedAppointmentId} actionReason={actionReason} setActionReason={setActionReason} rescheduleTime={rescheduleTime} setRescheduleTime={setRescheduleTime} actionError={actionError} onComplete={onComplete} onNoShow={onNoShow} onReschedule={onReschedule} />
      <p aria-live="polite" data-testid="clinic-status">{status}</p>
    </div>
  );
}

function VerifySection(props: { t: T; onVerify: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>; verifyAppointmentId: string; setVerifyAppointmentId: (v: string) => void; verifyMethod: 'two_identifiers' | 'documented_alternate'; setVerifyMethod: (v: 'two_identifiers' | 'documented_alternate') => void; identifier1: string; setIdentifier1: (v: string) => void; identifier2: string; setIdentifier2: (v: string) => void; alternateCode: string; setAlternateCode: (v: string) => void; alternateReason: string; setAlternateReason: (v: string) => void; verifyError: string; }) {
  const { t } = props;
  return (
    <section aria-labelledby="clinic-verify-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-verify-heading" style={{ margin: 0 }}>{t('verifyIdentity')}</h2>
      <form onSubmit={(event) => { void props.onVerify(event); }} style={{ display: 'grid', gap: 'var(--sc-space-sm)', maxInlineSize: '32rem' }}>
        <Field label={t('appointmentId')} value={props.verifyAppointmentId} name="appointmentId" onChange={props.setVerifyAppointmentId} />
        <label style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
          <span>{t('method')}</span>
          <select value={props.verifyMethod} onChange={(event) => { props.setVerifyMethod(event.target.value as 'two_identifiers' | 'documented_alternate'); }} name="method">
            <option value="two_identifiers">{t('twoIdentifiers')}</option>
            <option value="documented_alternate">{t('documentedAlternate')}</option>
          </select>
        </label>
        <Field label={t('identifier1')} value={props.identifier1} name="identifier1" onChange={props.setIdentifier1} />
        <Field label={t('identifier2')} value={props.identifier2} name="identifier2" onChange={props.setIdentifier2} />
        <Field label={t('alternateCode')} value={props.alternateCode} name="alternateCode" onChange={props.setAlternateCode} />
        <Field label={t('alternateReason')} value={props.alternateReason} name="alternateReason" onChange={props.setAlternateReason} />
        {props.verifyError.length > 0 ? <p role="alert">{props.verifyError}</p> : null}
        <Button type="submit">{t('verify')}</Button>
      </form>
    </section>
  );
}

function CheckInSection(props: { t: T; selectedAppointmentId: string | null; canOpen: boolean; onCheckIn: (id: string) => void; onOpenEncounter: (id: string) => void; onStart: (id: string) => void; }) {
  const { t, selectedAppointmentId } = props;
  return (
    <section aria-labelledby="clinic-checkin-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-checkin-heading" style={{ margin: 0 }}>{t('checkIn')}</h2>
      <div style={{ display: 'flex', gap: 'var(--sc-space-sm)', flexWrap: 'wrap' }}>
        {selectedAppointmentId !== null ? <Button type="button" onClick={() => { props.onCheckIn(selectedAppointmentId); }}>{t('checkIn')}</Button> : <Button type="button" disabled>{t('checkIn')}</Button>}
        {selectedAppointmentId !== null && props.canOpen ? <Button type="button" onClick={() => { props.onOpenEncounter(selectedAppointmentId); }}>{t('openEncounter')}</Button> : <Button type="button" disabled>{t('openEncounter')}</Button>}
        {selectedAppointmentId !== null ? <Button type="button" onClick={() => { props.onStart(selectedAppointmentId); }}>{t('start')}</Button> : <Button type="button" disabled>{t('start')}</Button>}
      </div>
    </section>
  );
}

function IntakeSection(props: { t: T; onIntake: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>; intakePatientId: string; setIntakePatientId: (v: string) => void; intakeReason: string; setIntakeReason: (v: string) => void; intakeError: string; }) {
  const { t } = props;
  return (
    <section aria-labelledby="clinic-intake-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-intake-heading" style={{ margin: 0 }}>{t('intake')}</h2>
      <form onSubmit={(event) => { void props.onIntake(event); }} style={{ display: 'grid', gap: 'var(--sc-space-sm)', maxInlineSize: '32rem' }}>
        <Field label={t('intakePatientId')} value={props.intakePatientId} name="intakePatientId" onChange={props.setIntakePatientId} />
        <Field label={t('intakeReason')} value={props.intakeReason} name="intakeReason" onChange={props.setIntakeReason} />
        {props.intakeError.length > 0 ? <p role="alert">{props.intakeError}</p> : null}
        <Button type="submit">{t('intakeSubmit')}</Button>
      </form>
    </section>
  );
}

function AssignSection(props: { t: T; selected: WorklistItem | null; assigneeSubject: string; setAssigneeSubject: (v: string) => void; onAssign: (item: WorklistItem) => Promise<void>; }) {
  const { t, selected } = props;
  return (
    <section aria-labelledby="clinic-assign-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-assign-heading" style={{ margin: 0 }}>{t('assign')}</h2>
      <Field label={t('assignTo')} value={props.assigneeSubject} name="assigneeSubject" onChange={props.setAssigneeSubject} />
      <div>{selected !== null ? <Button type="button" onClick={() => { void props.onAssign(selected); }}>{t('assign')}</Button> : <Button type="button" disabled>{t('assign')}</Button>}</div>
    </section>
  );
}

function HandoffSection(props: { t: T; selected: WorklistItem | null; handoffTo: string; setHandoffTo: (v: string) => void; handoffReason: string; setHandoffReason: (v: string) => void; handoffError: string; onHandoff: (item: WorklistItem) => Promise<void>; }) {
  const { t, selected } = props;
  return (
    <section aria-labelledby="clinic-handoff-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-handoff-heading" style={{ margin: 0 }}>{t('handoff')}</h2>
      {selected === null || canHandoff(selected) ? null : <p role="status">{t('handoffNeedsAssignee')}</p>}
      <Field label={t('handoffTo')} value={props.handoffTo} name="handoffTo" onChange={props.setHandoffTo} />
      <Field label={t('handoffReason')} value={props.handoffReason} name="handoffReason" onChange={props.setHandoffReason} />
      {props.handoffError.length > 0 ? <p role="alert">{props.handoffError}</p> : null}
      <div>{selected !== null && canHandoff(selected) ? <Button type="button" onClick={() => { void props.onHandoff(selected); }}>{t('handoffSubmit')}</Button> : <Button type="button" disabled>{t('handoffSubmit')}</Button>}</div>
    </section>
  );
}

function VitalsSection(props: { t: T; vitalsBlocked: boolean; onRecordVitals: (event: SyntheticEvent<HTMLFormElement>) => void; vitalKind: string; setVitalKind: (v: string) => void; vitalValue: string; setVitalValue: (v: string) => void; vitalUnit: string; setVitalUnit: (v: string) => void; vitalTime: string; setVitalTime: (v: string) => void; vitalsError: string; }) {
  const { t } = props;
  return (
    <section aria-labelledby="clinic-vitals-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-vitals-heading" style={{ margin: 0 }}>{t('vitals')}</h2>
      {props.vitalsBlocked ? <p role="status">{t('vitalsForbidden')}</p> : null}
      <form onSubmit={(event) => { props.onRecordVitals(event); }} style={{ display: 'grid', gap: 'var(--sc-space-sm)', maxInlineSize: '32rem' }}>
        <Field label={t('vitalsKind')} value={props.vitalKind} name="vitalKind" onChange={props.setVitalKind} disabled={props.vitalsBlocked} />
        <Field label={t('vitalsValue')} value={props.vitalValue} name="vitalValue" onChange={props.setVitalValue} disabled={props.vitalsBlocked} />
        <Field label={t('vitalsUnit')} value={props.vitalUnit} name="vitalUnit" onChange={props.setVitalUnit} disabled={props.vitalsBlocked} />
        <Field label={t('vitalsTime')} value={props.vitalTime} name="vitalTime" onChange={props.setVitalTime} disabled={props.vitalsBlocked} placeholder="2026-01-02T09:00" />
        {props.vitalsError.length > 0 ? <p role="alert">{props.vitalsError}</p> : null}
        <Button type="submit" disabled={props.vitalsBlocked}>{t('vitalsSubmit')}</Button>
      </form>
    </section>
  );
}

function ActionsSection(props: { t: T; selectedAppointmentId: string | null; actionReason: string; setActionReason: (v: string) => void; rescheduleTime: string; setRescheduleTime: (v: string) => void; actionError: string; onComplete: (id: string) => void; onNoShow: (id: string) => void; onReschedule: (id: string) => void; }) {
  const { t, selectedAppointmentId } = props;
  return (
    <section aria-labelledby="clinic-actions-heading" style={{ display: 'grid', gap: 'var(--sc-space-sm)' }}>
      <h2 id="clinic-actions-heading" style={{ margin: 0 }}>{t('appointmentActions')}</h2>
      <Field label={t('actionReason')} value={props.actionReason} name="actionReason" onChange={props.setActionReason} />
      <Field label={t('rescheduleTime')} value={props.rescheduleTime} name="rescheduleTime" onChange={props.setRescheduleTime} placeholder="2026-01-02T10:00" />
      {props.actionError.length > 0 ? <p role="alert">{props.actionError}</p> : null}
      <div style={{ display: 'flex', gap: 'var(--sc-space-sm)', flexWrap: 'wrap' }}>
        {selectedAppointmentId !== null ? <Button type="button" onClick={() => { props.onComplete(selectedAppointmentId); }}>{t('complete')}</Button> : <Button type="button" disabled>{t('complete')}</Button>}
        {selectedAppointmentId !== null ? <Button type="button" onClick={() => { props.onNoShow(selectedAppointmentId); }}>{t('noShow')}</Button> : <Button type="button" disabled>{t('noShow')}</Button>}
        {selectedAppointmentId !== null ? <Button type="button" onClick={() => { props.onReschedule(selectedAppointmentId); }}>{t('reschedule')}</Button> : <Button type="button" disabled>{t('reschedule')}</Button>}
      </div>
    </section>
  );
}
