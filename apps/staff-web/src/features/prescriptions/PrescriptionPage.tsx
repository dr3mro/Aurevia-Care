/**
 * One-prescription route (RX-02, WEB-09).
 * Loads a prescription by id and offers attest/transmit/verify-partner-status/retry/print.
 * Ambiguous transmissions require verify-partner-status; retry is enabled only when
 * the partner status was verified absent. No blind resend.
 */
import { useEffect, useRef, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { useRoute } from '../../app/router';
import { ApiPage } from '../../components/ApiPage';
import { Button } from '../../components/Button';
import { ConflictState } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { attestPrescription, getPrintablePrescription, getPrescription, retryPrescription, transmitPrescription, verifyPartnerStatus } from './api';
import type { Prescription, PrescriptionView, PrintablePrescription } from './api';
import { prescriptionText } from './messages';

function toTransportError(failure: unknown): TransportError { return failure instanceof TransportError ? failure : new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }); }
function isConflict(error: TransportError): boolean { return error.kind === 'conflict' || error.kind === 'precondition-required'; }
function canRetryPrescription(prescription: Prescription | undefined, partnerStatus: string, verifiedAbsentSubmissionId: string, submissionId: string): boolean {
  return submissionId !== '' && prescription?.state === 'ambiguous' && prescription.retryAllowed === true && partnerStatus === 'absent' && verifiedAbsentSubmissionId === submissionId;
}

export function PrescriptionPage() {
  const { params } = useRoute();
  const id = params.id ?? '';
  const organizationId = useActiveOrganization();
  return <PrescriptionContent key={`${organizationId}:${id}`} id={id} organizationId={organizationId} />;
}

function PrescriptionContent({ id, organizationId }: { id: string; organizationId: string }) {
  const { locale } = useI18n();
  return (
    <ApiPage<PrescriptionView> resource={{ label: prescriptionText(locale, 'prescriptions'), load: async () => getPrescription(id, organizationId), deps: [id, organizationId] }} isEmpty={(view) => !view.prescription}>
      {(view) => <PrescriptionDetail key={`${id}:${view.prescription?.version ?? 0}`} id={id} organizationId={organizationId} initialView={view} />}
    </ApiPage>
  );
}

interface DetailProps { id: string; organizationId: string; initialView: PrescriptionView; }
interface S { prescription: Prescription | undefined; version: number; events: NonNullable<PrescriptionView['events']>; attestNote: string; channel: string; partnerStatus: 'present' | 'absent' | 'unknown'; verifiedAbsentSubmissionId: string; printable: PrintablePrescription | undefined; commandError: TransportError | undefined; announcement: string; compareOpen: boolean; copied: boolean; busy: boolean; }

function usePrescriptionDetail({ id, organizationId, initialView }: DetailProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [s, setS] = useState<S>({ prescription: initialView.prescription, version: initialView.prescription?.version ?? 1, events: initialView.events ?? [], attestNote: '', channel: 'e-prescribing', partnerStatus: 'unknown', verifiedAbsentSubmissionId: '', printable: undefined, commandError: undefined, announcement: '', compareOpen: false, copied: false, busy: false });
  const ref = useRef(s);
  useEffect(() => { ref.current = s; }, [s]);
  const patch = (p: Partial<S>) => setS((prev) => ({ ...prev, ...p }));
  const run = async (action: () => Promise<void>): Promise<void> => { patch({ busy: true, commandError: undefined }); try { await action(); } catch (failure: unknown) { patch({ commandError: toTransportError(failure) }); } finally { setS((prev) => ({ ...prev, busy: false })); } };
  const reload = async (): Promise<void> => { const view = await getPrescription(id, organizationId); setS((prev) => ({ ...prev, events: view.events ?? [], prescription: view.prescription ?? prev.prescription, version: view.prescription?.version ?? prev.version })); };
  const retrySubmissionId = s.prescription?.submissionId ?? '';
  const onReload = () => { void run(async () => { await reload(); patch({ compareOpen: false, copied: false, announcement: prescriptionText(locale, 'reloadNotice') }); }); };
  const onCopy = () => { void navigator.clipboard.writeText(JSON.stringify({ id, attestNote: ref.current.attestNote, channel: ref.current.channel, partnerStatus: ref.current.partnerStatus })); patch({ copied: true, announcement: prescriptionText(locale, 'copied') }); };
  const onAttest = () => { void run(async () => { const updated = await attestPrescription({ id, request: { note: ref.current.attestNote === '' ? null : ref.current.attestNote }, version: ref.current.version, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, version: updated.version ?? ref.current.version }); await reload(); }); };
  const onTransmit = () => { void run(async () => { const updated = await transmitPrescription({ id, request: { channel: ref.current.channel }, version: ref.current.version, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, version: updated.version ?? ref.current.version }); await reload(); }); };
  const onVerify = () => { const submissionId = ref.current.prescription?.submissionId ?? ''; if (submissionId === '') { return; } void run(async () => { const updated = await verifyPartnerStatus({ id, request: { submissionId, status: ref.current.partnerStatus }, version: ref.current.version, organizationId, idempotencyKey: crypto.randomUUID() }); const verifiedAbsentSubmissionId = ref.current.partnerStatus === 'absent' ? submissionId : ''; ref.current = { ...ref.current, verifiedAbsentSubmissionId }; patch({ prescription: updated, version: updated.version ?? ref.current.version, verifiedAbsentSubmissionId }); await reload(); }); };
  const onRetry = () => { void run(async () => { const updated = await retryPrescription({ id, request: { submissionId: retrySubmissionId, outcome: 'submitted' }, version: ref.current.version, organizationId, idempotencyKey: crypto.randomUUID() }); ref.current = { ...ref.current, verifiedAbsentSubmissionId: '' }; patch({ prescription: updated, version: updated.version ?? ref.current.version, verifiedAbsentSubmissionId: '' }); await reload(); }); };
  const onPrint = () => { void run(async () => { patch({ printable: await getPrintablePrescription(id, organizationId) }); }); };
  const conflict = s.commandError !== undefined && isConflict(s.commandError);
  const showAmbiguous = s.prescription?.state === 'ambiguous';
  const retryEnabled = canRetryPrescription(s.prescription, s.partnerStatus, s.verifiedAbsentSubmissionId, retrySubmissionId);
  return { locale, tokens, s, patch, conflict, showAmbiguous, retryEnabled, onReload, onCopy, onAttest, onTransmit, onVerify, onRetry, onPrint };
}

function CommandError({ error }: { error: TransportError }) {
  return <p role="alert" data-testid="command-error">{error.kind}: {error.correlationId ?? error.kind}</p>;
}

function PrescriptionDetail(props: DetailProps) {
  const d = usePrescriptionDetail(props);
  const { locale, tokens, s, patch } = d;
  const commandError = d.conflict ? undefined : s.commandError;
  return (
    <div style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h2>{prescriptionText(locale, 'prescriptions')}</h2>
      <p role="status" aria-live="polite">{s.announcement}</p>
      {d.conflict ? <ConflictBlock version={s.version} attestNote={s.attestNote} compareOpen={s.compareOpen} copied={s.copied} onCompare={() => patch({ compareOpen: true })} onReload={d.onReload} onCopy={d.onCopy} onClose={() => patch({ compareOpen: false })} /> : null}
      {commandError ? <CommandError error={commandError} /> : null}
      <p>{prescriptionText(locale, 'status')}: {s.prescription?.state ?? ''}</p>
      <p>{prescriptionText(locale, 'submissionId')}: {s.prescription?.submissionId ?? ''}</p>
      <MainActions attestNote={s.attestNote} channel={s.channel} busy={s.busy} showAmbiguous={d.showAmbiguous} printable={s.printable} onAttestNote={(v) => patch({ attestNote: v })} onChannel={(v) => patch({ channel: v })} onAttest={d.onAttest} onTransmit={d.onTransmit} onPrint={d.onPrint} />
      {d.showAmbiguous ? <AmbiguousBlock partnerStatus={s.partnerStatus} retryEnabled={d.retryEnabled} busy={s.busy} onPartnerStatus={(v) => patch({ partnerStatus: v })} onVerify={d.onVerify} onRetry={d.onRetry} /> : null}
      <EventsList events={s.events} />
    </div>
  );
}

function MainActions(props: { attestNote: string; channel: string; busy: boolean; showAmbiguous: boolean; printable: PrintablePrescription | undefined; onAttestNote: (v: string) => void; onChannel: (v: string) => void; onAttest: () => void; onTransmit: () => void; onPrint: () => void }) {
  const { locale } = useI18n();
  return (<>
    <label>{prescriptionText(locale, 'attestNote')}<input aria-label={prescriptionText(locale, 'attestNote')} value={props.attestNote} onChange={(e) => props.onAttestNote(e.target.value)} /></label>
    <Button onClick={props.onAttest} disabled={props.busy}>{prescriptionText(locale, 'attestAction')}</Button>
    <label>{prescriptionText(locale, 'transmitChannel')}<select aria-label={prescriptionText(locale, 'transmitChannel')} value={props.channel} onChange={(e) => props.onChannel(e.target.value)}><option value="e-prescribing">{prescriptionText(locale, 'channelEPrescribing')}</option><option value="printable">{prescriptionText(locale, 'channelPrintable')}</option></select></label>
    <Button onClick={props.onTransmit} disabled={props.busy || props.showAmbiguous}>{prescriptionText(locale, 'transmitAction')}</Button>
    <Button onClick={props.onPrint} disabled={props.busy}>{prescriptionText(locale, 'printAction')}</Button>
    {props.printable ? <p data-testid="printable-ready">{props.printable.channel ?? 'printable'}</p> : null}
  </>);
}
function EventsList({ events }: { events: NonNullable<PrescriptionView['events']> }) { const { locale } = useI18n(); if (events.length === 0) { return <p>{prescriptionText(locale, 'noEvents')}</p>; } return <ul aria-label={prescriptionText(locale, 'events')}>{events.map((event) => <li key={event.id ?? `${event.eventType ?? 'event'}-${event.occurredAt ?? ''}`}>{event.eventType ?? ''}</li>)}</ul>; }
function ConflictBlock(props: { version: number; attestNote: string; compareOpen: boolean; copied: boolean; onCompare: () => void; onReload: () => void; onCopy: () => void; onClose: () => void }) { const { locale } = useI18n(); return (<div><p role="alert">{prescriptionText(locale, 'staleNotice')}</p><ConflictState onCompare={props.onCompare} onReload={props.onReload} onCopy={props.onCopy} />{props.compareOpen ? <div data-testid="compare-panel"><h3>{prescriptionText(locale, 'compareTitle')}</h3><p>{prescriptionText(locale, 'openedVersion')}: {props.version}</p><p>{prescriptionText(locale, 'attestNote')}: {props.attestNote}</p><Button variant="secondary" onClick={props.onClose}>{prescriptionText(locale, 'close')}</Button></div> : null}{props.copied ? <p data-testid="copied-draft">{prescriptionText(locale, 'copied')}</p> : null}</div>); }
function AmbiguousBlock(props: { partnerStatus: 'present' | 'absent' | 'unknown'; retryEnabled: boolean; busy: boolean; onPartnerStatus: (v: 'present' | 'absent' | 'unknown') => void; onVerify: () => void; onRetry: () => void }) { const { locale } = useI18n(); const { tokens } = useTheme(); return (<div data-testid="ambiguous-block" style={{ display: 'grid', gap: tokens.spacing.sm }}><p role="alert">{prescriptionText(locale, 'ambiguousNotice')}</p><p>{prescriptionText(locale, 'noBlindResend')}</p><label>{prescriptionText(locale, 'partnerStatus')}<select aria-label={prescriptionText(locale, 'partnerStatus')} value={props.partnerStatus} onChange={(e) => props.onPartnerStatus(e.target.value as 'present' | 'absent' | 'unknown')}><option value="present">{prescriptionText(locale, 'partnerPresent')}</option><option value="absent">{prescriptionText(locale, 'partnerAbsent')}</option><option value="unknown">{prescriptionText(locale, 'partnerUnknown')}</option></select></label><Button onClick={props.onVerify} disabled={props.busy}>{prescriptionText(locale, 'verifyAction')}</Button><Button onClick={props.onRetry} disabled={props.busy || !props.retryEnabled}>{prescriptionText(locale, 'retryAction')}</Button></div>); }
