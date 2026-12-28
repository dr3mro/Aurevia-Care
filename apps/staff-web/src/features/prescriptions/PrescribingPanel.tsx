/**
 * Prescribing panel for chart mounting and standalone use (RX-01, RX-02, WEB-09).
 * Handles draft creation, drug search, allergy check, medication selection,
 * attestation, transmission, printing and ambiguous-transmission reconciliation.
 */
import { useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { MixedScriptText } from '../../components/MixedScriptText';
import { ConflictState } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { attestPrescription, checkAllergies, createDraft, createPrescription, getDraft, getPrintablePrescription, getPrescription, retryPrescription, searchDrugCatalog, selectMedication, transmitPrescription, verifyPartnerStatus } from './api';
import type { AllergyCheck, Draft, DrugCatalogHits, Prescription, PrescriptionView, PrintablePrescription } from './api';
import { prescriptionText } from './messages';

export interface PrescribingPanelProps { patientId: string; encounterReference?: string | undefined; destination?: string | undefined; }

function toTransportError(failure: unknown): TransportError { return failure instanceof TransportError ? failure : new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }); }
function isConflict(error: TransportError): boolean { return error.kind === 'conflict' || error.kind === 'precondition-required'; }
function needsOverride(check: AllergyCheck | undefined): boolean { return check?.outcome === 'conflict' || check?.outcome === 'warning' || check?.outcome === 'unresolved'; }
function hasText(value: string | null | undefined): value is string { return value !== undefined && value !== null && value !== ''; }


function toOptional(value: string | null | undefined): string | null {
  return hasText(value) ? value : null;
}

function toFiniteNumber(value: string | null | undefined): number | null {
  if (!hasText(value)) { return null; }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Builds the prescription create request from the current draft and form state. */
function buildPrescriptionRequest(draft: Draft, patientId: string, selectedEntryId: string, destination: string | undefined) {
  const dose = toOptional(draft.doseValue);
  const strength = dose === null ? null : `${dose} ${draft.doseUnit ?? ''}`.trim();
  return {
    prescriptionId: crypto.randomUUID(),
    patientId: draft.patientId ?? patientId,
    medication: draft.drugGenericName ?? selectedEntryId,
    strength,
    dose,
    route: draft.route ?? null,
    frequency: draft.frequency ?? null,
    quantity: toFiniteNumber(draft.quantity),
    prescriberSubject: draft.prescriberSubject ?? 'prescriber',
    destinationPharmacy: draft.destination ?? destination ?? null,
  };
}
export function PrescribingPanel(props: PrescribingPanelProps) {
  const organizationId = useActiveOrganization();
  return <PrescribingPanelInner key={organizationId} {...props} organizationId={organizationId} />;
}

interface InnerProps extends PrescribingPanelProps { organizationId: string; }

interface PanelState {
  draft: Draft | undefined; draftVersion: number; query: string; formulation: string; catalog: DrugCatalogHits; selectedEntryId: string;
  allergyCheck: AllergyCheck | undefined; overrideReason: string; doseValue: string; doseUnit: string; doseRoute: string; frequency: string;
  quantity: string; quantityUnit: string; refills: string; instructions: string; prescription: Prescription | undefined; prescriptionVersion: number;
  prescriptionView: PrescriptionView | undefined; printable: PrintablePrescription | undefined; attestNote: string; transmitChannel: string;
  partnerStatus: 'present' | 'absent' | 'unknown'; verifiedAbsentSubmissionId: string; commandError: TransportError | undefined; announcement: string; compareOpen: boolean; copied: boolean; busy: boolean; searchEmpty: boolean;
}

function canRetryPrescription(prescription: Prescription | undefined, partnerStatus: string, verifiedAbsentSubmissionId: string, submissionId: string): boolean {
  return submissionId !== '' && prescription?.state === 'ambiguous' && prescription.retryAllowed === true && partnerStatus === 'absent' && verifiedAbsentSubmissionId === submissionId;
}

function usePrescribingPanel({ patientId, encounterReference, destination, organizationId }: InnerProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [s, setS] = useState<PanelState>({ draft: undefined, draftVersion: 1, query: '', formulation: '', catalog: [], selectedEntryId: '', allergyCheck: undefined, overrideReason: '', doseValue: '', doseUnit: '', doseRoute: '', frequency: '', quantity: '', quantityUnit: '', refills: '0', instructions: '', prescription: undefined, prescriptionVersion: 1, prescriptionView: undefined, printable: undefined, attestNote: '', transmitChannel: 'e-prescribing', partnerStatus: 'unknown', verifiedAbsentSubmissionId: '', commandError: undefined, announcement: '', compareOpen: false, copied: false, busy: false, searchEmpty: false });
  const patch = (p: Partial<PanelState>) => setS((prev) => ({ ...prev, ...p }));
  const run = async (action: () => Promise<void>): Promise<void> => { patch({ busy: true, commandError: undefined }); try { await action(); } catch (failure: unknown) { patch({ commandError: toTransportError(failure) }); } finally { setS((prev) => ({ ...prev, busy: false })); } };

  const refreshPrescription = async (id: string): Promise<void> => {
    const view = await getPrescription(id, organizationId);
    const next: Partial<PanelState> = { prescriptionView: view };
    if (view.prescription) { next.prescription = view.prescription; next.prescriptionVersion = view.prescription.version ?? s.prescriptionVersion; }
    patch(next);
  };

  const handleCreateDraft = () => { void run(async () => { const request = { patientId, ...(encounterReference !== undefined ? { encounterReference } : {}), ...(destination !== undefined ? { destination } : {}) }; const created = await createDraft(request, organizationId, crypto.randomUUID()); patch({ draft: created, draftVersion: created.version ?? 1, announcement: prescriptionText(locale, 'draftCreated') }); }); };
  const handleSearch = () => { void run(async () => { const hits = await searchDrugCatalog(s.query, s.formulation, organizationId); patch({ catalog: hits, searchEmpty: hits.length === 0 }); }); };
  const handleAllergyCheck = (entryId: string) => { const draftId = s.draft?.id ?? ''; patch({ selectedEntryId: entryId }); void run(async () => { const result = await checkAllergies({ draftId, request: { catalogEntryId: entryId }, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ allergyCheck: result, announcement: prescriptionText(locale, 'allergyCheck') }); }); };
  const handleSelectMedication = () => { const draftId = s.draft?.id ?? ''; void run(async () => { const request = { catalogEntryId: s.selectedEntryId, doseValue: s.doseValue, doseUnit: s.doseUnit, route: s.doseRoute, frequency: s.frequency, quantity: s.quantity, quantityUnit: s.quantityUnit, refills: toFiniteNumber(s.refills) ?? 0, instructions: s.instructions, ...(s.overrideReason.trim().length > 0 ? { overrideReason: s.overrideReason } : {}) }; const updated = await selectMedication({ draftId, request, version: s.draftVersion, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ draft: updated, draftVersion: updated.version ?? s.draftVersion, announcement: prescriptionText(locale, 'medicationSelected') }); }); };
  const handleCreatePrescription = (currentDraft: Draft) => { void run(async () => { const created = await createPrescription(buildPrescriptionRequest(currentDraft, patientId, s.selectedEntryId, destination), organizationId, crypto.randomUUID()); patch({ prescription: created, prescriptionVersion: created.version ?? 1, announcement: prescriptionText(locale, 'prescriptionCreated') }); }); };
  const prescriptionId = s.prescription?.id ?? '';
  const handleAttest = () => { void run(async () => { const updated = await attestPrescription({ id: prescriptionId, request: { note: s.attestNote === '' ? null : s.attestNote }, version: s.prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, prescriptionVersion: updated.version ?? s.prescriptionVersion }); await refreshPrescription(prescriptionId); }); };
  const handleTransmit = () => { void run(async () => { const updated = await transmitPrescription({ id: prescriptionId, request: { channel: s.transmitChannel }, version: s.prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, prescriptionVersion: updated.version ?? s.prescriptionVersion }); await refreshPrescription(prescriptionId); }); };
  const submissionId = s.prescription?.submissionId ?? '';
  const handleVerify = () => { if (submissionId === '') { return; } void run(async () => { const updated = await verifyPartnerStatus({ id: prescriptionId, request: { submissionId, status: s.partnerStatus }, version: s.prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, prescriptionVersion: updated.version ?? s.prescriptionVersion, verifiedAbsentSubmissionId: s.partnerStatus === 'absent' ? submissionId : '' }); await refreshPrescription(prescriptionId); }); };
  const handleRetry = () => { if (!canRetryPrescription(s.prescription, s.partnerStatus, s.verifiedAbsentSubmissionId, submissionId)) { return; } void run(async () => { const updated = await retryPrescription({ id: prescriptionId, request: { submissionId, outcome: 'submitted' }, version: s.prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); patch({ prescription: updated, prescriptionVersion: updated.version ?? s.prescriptionVersion, verifiedAbsentSubmissionId: '' }); await refreshPrescription(prescriptionId); }); };
  const handlePrint = () => { void run(async () => { patch({ printable: await getPrintablePrescription(prescriptionId, organizationId) }); }); };
  const handleReload = () => { patch({ compareOpen: false, commandError: undefined, copied: false }); void run(async () => { const id = s.prescription?.id; if (hasText(id)) { await refreshPrescription(id); patch({ announcement: prescriptionText(locale, 'reloadNotice') }); return; } const draftId = s.draft?.id ?? ''; const view = await getDraft(draftId, organizationId); const next: Partial<PanelState> = { announcement: prescriptionText(locale, 'reloadNotice') }; if (view.draft) { next.draft = view.draft; next.draftVersion = view.draft.version ?? s.draftVersion; } patch(next); }); };
  const handleCopy = () => { void navigator.clipboard.writeText(JSON.stringify({ doseValue: s.doseValue, doseUnit: s.doseUnit, doseRoute: s.doseRoute, frequency: s.frequency, quantity: s.quantity, quantityUnit: s.quantityUnit, refills: s.refills, instructions: s.instructions, overrideReason: s.overrideReason, attestNote: s.attestNote, transmitChannel: s.transmitChannel, partnerStatus: s.partnerStatus })); patch({ copied: true, announcement: prescriptionText(locale, 'copied') }); };

  const conflict = s.commandError !== undefined && isConflict(s.commandError);
  const showAmbiguous = s.prescription?.state === 'ambiguous';
  const showRetry = showAmbiguous && s.prescription?.retryAllowed === true && s.partnerStatus === 'absent' && s.verifiedAbsentSubmissionId === (s.prescription.submissionId ?? '');
  return { locale, tokens, s, patch, conflict, showAmbiguous, showRetry, handleCreateDraft, handleSearch, handleAllergyCheck, handleSelectMedication, handleCreatePrescription, handleAttest, handleTransmit, handleVerify, handleRetry, handlePrint, handleReload, handleCopy };
}

function PanelCommandError({ error }: { error: TransportError }) {
  return <p role="alert" data-testid="command-error">{error.kind}: {error.correlationId ?? error.kind}</p>;
}

function PrescribingPanelInner(props: InnerProps) {
  const panel = usePrescribingPanel(props);
  const { locale, tokens, s, patch } = panel;
  const commandError = panel.conflict ? undefined : s.commandError;
  return (
    <section aria-label={prescriptionText(locale, 'prescriptions')} style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h2>{prescriptionText(locale, 'prescriptions')}</h2><p>{prescriptionText(locale, 'syntheticNotice')}</p><p role="status" aria-live="polite">{s.announcement}</p>
      {panel.conflict ? <ConflictBlock version={s.prescription?.version ?? s.draftVersion} doseValue={s.doseValue} draftDose={s.draft?.doseValue ?? ''} instructions={s.instructions} draftInstructions={s.draft?.instructions ?? ''} compareOpen={s.compareOpen} copied={s.copied} onCompare={() => patch({ compareOpen: true })} onReload={panel.handleReload} onCopy={panel.handleCopy} onClose={() => patch({ compareOpen: false })} /> : null}
      {commandError ? <PanelCommandError error={commandError} /> : null}
      {s.draft === undefined ? <StartDraft patientId={props.patientId} busy={s.busy} onCreate={panel.handleCreateDraft} /> : <DraftBlock locale={locale} tokens={tokens} draft={s.draft} query={s.query} formulation={s.formulation} catalog={s.catalog} selectedEntryId={s.selectedEntryId} allergyCheck={s.allergyCheck} overrideReason={s.overrideReason} doseValue={s.doseValue} doseUnit={s.doseUnit} doseRoute={s.doseRoute} frequency={s.frequency} quantity={s.quantity} quantityUnit={s.quantityUnit} refills={s.refills} instructions={s.instructions} busy={s.busy} searchEmpty={s.searchEmpty} draftSelected={hasText(s.draft.selectedEntryId)} prescriptionCreated={s.prescription !== undefined} setQuery={(v) => patch({ query: v })} setFormulation={(v) => patch({ formulation: v })} onSearch={panel.handleSearch} onAllergyCheck={panel.handleAllergyCheck} setOverrideReason={(v) => patch({ overrideReason: v })} setDoseValue={(v) => patch({ doseValue: v })} setDoseUnit={(v) => patch({ doseUnit: v })} setDoseRoute={(v) => patch({ doseRoute: v })} setFrequency={(v) => patch({ frequency: v })} setQuantity={(v) => patch({ quantity: v })} setQuantityUnit={(v) => patch({ quantityUnit: v })} setRefills={(v) => patch({ refills: v })} setInstructions={(v) => patch({ instructions: v })} onSelectMedication={panel.handleSelectMedication} onCreatePrescription={panel.handleCreatePrescription} />}
      {s.prescription === undefined ? null : <PrescriptionActions locale={locale} tokens={tokens} prescription={s.prescription} prescriptionView={s.prescriptionView} printable={s.printable} attestNote={s.attestNote} transmitChannel={s.transmitChannel} partnerStatus={s.partnerStatus} busy={s.busy} showAmbiguous={panel.showAmbiguous} showRetry={panel.showRetry} setAttestNote={(v) => patch({ attestNote: v })} setTransmitChannel={(v) => patch({ transmitChannel: v })} setPartnerStatus={(v) => patch({ partnerStatus: v })} onAttest={panel.handleAttest} onTransmit={panel.handleTransmit} onPrint={panel.handlePrint} onVerify={panel.handleVerify} onRetry={panel.handleRetry} />}
    </section>
  );
}

function StartDraft({ patientId, busy, onCreate }: { patientId: string; busy: boolean; onCreate: () => void }) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  return <div style={{ display: 'grid', gap: tokens.spacing.sm }}><p>{prescriptionText(locale, 'patientId')}: <MixedScriptText text={patientId} lang="en" /></p><Button onClick={onCreate} disabled={busy}>{prescriptionText(locale, 'createDraft')}</Button></div>;
}

function ConflictBlock(props: { version: number; doseValue: string; draftDose: string; instructions: string; draftInstructions: string; compareOpen: boolean; copied: boolean; onCompare: () => void; onReload: () => void; onCopy: () => void; onClose: () => void }) {
  const { locale } = useI18n();
  return (
    <div>
      <p role="alert">{prescriptionText(locale, 'staleNotice')}</p>
      <ConflictState onCompare={props.onCompare} onReload={props.onReload} onCopy={props.onCopy} />
      {props.compareOpen ? <div data-testid="compare-panel"><h3>{prescriptionText(locale, 'compareTitle')}</h3><p>{prescriptionText(locale, 'openedVersion')}: {props.version}</p><p>{prescriptionText(locale, 'doseValue')}: {props.doseValue} {prescriptionText(locale, 'changedTo')} {props.draftDose}</p><p>{prescriptionText(locale, 'instructions')}: {props.instructions} {prescriptionText(locale, 'changedTo')} {props.draftInstructions}</p><Button variant="secondary" onClick={props.onClose}>{prescriptionText(locale, 'close')}</Button></div> : null}
      {props.copied ? <p data-testid="copied-draft">{prescriptionText(locale, 'copied')}</p> : null}
    </div>
  );
}

interface DraftBlockProps { locale: 'en' | 'ar'; tokens: { spacing: { sm: string; md: string; lg: string } }; draft: Draft; query: string; formulation: string; catalog: DrugCatalogHits; selectedEntryId: string; allergyCheck: AllergyCheck | undefined; overrideReason: string; doseValue: string; doseUnit: string; doseRoute: string; frequency: string; quantity: string; quantityUnit: string; refills: string; instructions: string; busy: boolean; searchEmpty: boolean; draftSelected: boolean; prescriptionCreated: boolean; setQuery: (v: string) => void; setFormulation: (v: string) => void; onSearch: () => void; onAllergyCheck: (id: string) => void; setOverrideReason: (v: string) => void; setDoseValue: (v: string) => void; setDoseUnit: (v: string) => void; setDoseRoute: (v: string) => void; setFrequency: (v: string) => void; setQuantity: (v: string) => void; setQuantityUnit: (v: string) => void; setRefills: (v: string) => void; setInstructions: (v: string) => void; onSelectMedication: () => void; onCreatePrescription: (draft: Draft) => void; }

function CatalogRow({ hit, busy, onAllergyCheck, label }: { hit: DrugCatalogHits[number]; busy: boolean; onAllergyCheck: (id: string) => void; label: string }) {
  const entry = hit.entry;
  const entryId = entry?.entryId ?? '';
  return (
    <li>
      <span>{entry?.genericName ?? ''} {entry?.tradeName ?? ''} {entry?.formulation ?? ''}</span>
      <Button variant="secondary" onClick={() => onAllergyCheck(entryId)} disabled={busy || entryId === ''}>{label}</Button>
    </li>
  );
}

function DraftBlock(p: DraftBlockProps) {
  const t = (k: Parameters<typeof prescriptionText>[1]) => prescriptionText(p.locale, k);
  return (
    <div style={{ display: 'grid', gap: p.tokens.spacing.sm }}>
      <p>{t('draftCreated')}: <MixedScriptText text={p.draft.id ?? ''} lang="en" /></p>
      <Form label={t('drugSearch')} submitLabel={t('search')} onSubmit={p.onSearch}>
        <FormField id="rx-search-query" label={t('searchQuery')} value={p.query} placeholder={t('searchQueryPlaceholder')} onChange={p.setQuery} />
        <FormField id="rx-search-formulation" label={t('formulation')} value={p.formulation} placeholder={t('formulationPlaceholder')} onChange={p.setFormulation} />
      </Form>
      {p.searchEmpty ? <p role="status">{t('noMatches')}</p> : null}
      {p.catalog.length > 0 ? <ul aria-label={t('drugSearch')}>{p.catalog.map((hit) => <CatalogRow key={hit.entry?.entryId ?? hit.entry?.genericName ?? 'entry'} hit={hit} busy={p.busy} onAllergyCheck={p.onAllergyCheck} label={t('runAllergyCheck')} />)}</ul> : null}
      {p.allergyCheck ? <AllergyBlock check={p.allergyCheck} locale={p.locale} spacing={p.tokens.spacing.sm} overrideReason={p.overrideReason} onOverrideReason={p.setOverrideReason} /> : null}
      {p.selectedEntryId !== '' ? <MedicationForm p={p} t={t} /> : null}
      {p.draftSelected ? <Button onClick={() => p.onCreatePrescription(p.draft)} disabled={p.busy || p.prescriptionCreated}>{t('createPrescription')}</Button> : null}
    </div>
  );
}

function AllergyBlock(props: { check: AllergyCheck; locale: 'en' | 'ar'; spacing: string; overrideReason: string; onOverrideReason: (v: string) => void }) {
  const t = (k: Parameters<typeof prescriptionText>[1]) => prescriptionText(props.locale, k);
  return (
    <div data-testid="allergy-result" style={{ display: 'grid', gap: props.spacing }}>
      <p>{t('allergyOutcome')}: {props.check.outcome ?? ''}</p>
      <p>{t('allergyCheck')}: {props.check.allergyStatus ?? ''}</p>
      {(props.check.findings ?? []).map((finding) => { const kind = finding.kind; let label = ''; if (kind === 'exact_match') { label = t('allergyMatch'); } else if (kind === 'cross_reactivity') { label = t('allergyCrossReactivity'); } else if (kind === 'unresolved_ingredient') { label = t('allergyUnknown'); } else if (kind === 'incomplete_assessment') { label = t('allergyIncomplete'); } const detail = finding.detail ?? ''; const key = finding.detail ?? finding.substanceId ?? kind ?? 'finding'; return <p key={key} data-testid="allergy-finding">{label}{detail !== '' ? `: ${detail}` : ''}</p>; })}
      {needsOverride(props.check) ? <div><p role="alert">{t('overrideRequired')}</p><label>{t('overrideReason')}<input aria-label={t('overrideReason')} value={props.overrideReason} onChange={(event) => props.onOverrideReason(event.target.value)} /></label></div> : null}
    </div>
  );
}

function MedicationForm({ p, t }: { p: DraftBlockProps; t: (k: Parameters<typeof prescriptionText>[1]) => string }) {
  return (
    <div style={{ display: 'grid', gap: p.tokens.spacing.sm }}>
      <h3>{t('selectMedication')}</h3>
      <label>{t('doseValue')}<input aria-label={t('doseValue')} value={p.doseValue} onChange={(e) => p.setDoseValue(e.target.value)} /></label>
      <label>{t('doseUnit')}<input aria-label={t('doseUnit')} value={p.doseUnit} onChange={(e) => p.setDoseUnit(e.target.value)} /></label>
      <label>{t('doseRoute')}<input aria-label={t('doseRoute')} value={p.doseRoute} onChange={(e) => p.setDoseRoute(e.target.value)} /></label>
      <label>{t('frequency')}<input aria-label={t('frequency')} value={p.frequency} onChange={(e) => p.setFrequency(e.target.value)} /></label>
      <label>{t('quantity')}<input aria-label={t('quantity')} value={p.quantity} onChange={(e) => p.setQuantity(e.target.value)} /></label>
      <label>{t('quantityUnit')}<input aria-label={t('quantityUnit')} value={p.quantityUnit} onChange={(e) => p.setQuantityUnit(e.target.value)} /></label>
      <label>{t('refills')}<input aria-label={t('refills')} value={p.refills} onChange={(e) => p.setRefills(e.target.value)} /></label>
      <label>{t('instructions')}<input aria-label={t('instructions')} value={p.instructions} onChange={(e) => p.setInstructions(e.target.value)} /></label>
      <Button onClick={p.onSelectMedication} disabled={p.busy || (needsOverride(p.allergyCheck) && p.overrideReason.trim().length === 0)}>{t('selectMedication')}</Button>
    </div>
  );
}

interface ActionsProps { locale: 'en' | 'ar'; tokens: { spacing: { sm: string; md: string; lg: string } }; prescription: Prescription; prescriptionView: PrescriptionView | undefined; printable: PrintablePrescription | undefined; attestNote: string; transmitChannel: string; partnerStatus: 'present' | 'absent' | 'unknown'; busy: boolean; showAmbiguous: boolean; showRetry: boolean; setAttestNote: (v: string) => void; setTransmitChannel: (v: string) => void; setPartnerStatus: (v: 'present' | 'absent' | 'unknown') => void; onAttest: () => void; onTransmit: () => void; onPrint: () => void; onVerify: () => void; onRetry: () => void; }

function PrescriptionActions(p: ActionsProps) {
  const t = (k: Parameters<typeof prescriptionText>[1]) => prescriptionText(p.locale, k);
  const events = p.prescriptionView?.events ?? [];
  return (
    <div data-testid="prescription-actions" style={{ display: 'grid', gap: p.tokens.spacing.sm }}>
      <p>{t('status')}: {p.prescription.state ?? ''}</p>
      <p>{t('submissionId')}: {p.prescription.submissionId ?? ''}</p>
      <label>{t('attestNote')}<input aria-label={t('attestNote')} value={p.attestNote} onChange={(e) => p.setAttestNote(e.target.value)} /></label>
      <Button onClick={p.onAttest} disabled={p.busy}>{t('attestAction')}</Button>
      <label>{t('transmitChannel')}<select aria-label={t('transmitChannel')} value={p.transmitChannel} onChange={(e) => p.setTransmitChannel(e.target.value)}><option value="e-prescribing">{t('channelEPrescribing')}</option><option value="printable">{t('channelPrintable')}</option></select></label>
      <Button onClick={p.onTransmit} disabled={p.busy || p.showAmbiguous}>{t('transmitAction')}</Button>
      <Button onClick={p.onPrint} disabled={p.busy}>{t('printAction')}</Button>
      {p.printable ? <p data-testid="printable-ready">{p.printable.channel ?? 'printable'}</p> : null}
      {p.showAmbiguous ? (
        <div data-testid="ambiguous-block" style={{ display: 'grid', gap: p.tokens.spacing.sm }}>
          <p role="alert">{t('ambiguousNotice')}</p><p>{t('noBlindResend')}</p>
          <label>{t('partnerStatus')}<select aria-label={t('partnerStatus')} value={p.partnerStatus} onChange={(e) => p.setPartnerStatus(e.target.value as 'present' | 'absent' | 'unknown')}><option value="present">{t('partnerPresent')}</option><option value="absent">{t('partnerAbsent')}</option><option value="unknown">{t('partnerUnknown')}</option></select></label>
          <Button onClick={p.onVerify} disabled={p.busy}>{t('verifyAction')}</Button>
          <Button onClick={p.onRetry} disabled={p.busy || !p.showRetry}>{t('retryAction')}</Button>
        </div>
      ) : null}
      {events.length > 0 ? <ul aria-label={t('events')}>{events.map((event) => <li key={event.id ?? `${event.eventType ?? 'event'}-${event.occurredAt ?? ''}`}>{event.eventType ?? ''}</li>)}</ul> : <p>{t('noEvents')}</p>}
    </div>
  );
}
