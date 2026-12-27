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


function buildPrescriptionRequest(draft: Draft, patientId: string, selectedEntryId: string, destination: string | undefined) {
  const strength = draft.doseValue !== undefined && draft.doseValue !== null ? `${draft.doseValue} ${draft.doseUnit ?? ''}`.trim() : null;
  const qty = draft.quantity !== undefined && draft.quantity !== null && draft.quantity !== '' ? Number(draft.quantity) : null;
  return { prescriptionId: crypto.randomUUID(), patientId: draft.patientId ?? patientId, medication: draft.drugGenericName ?? selectedEntryId, strength, dose: draft.doseValue ?? null, route: draft.route ?? null, frequency: draft.frequency ?? null, quantity: qty, prescriberSubject: draft.prescriberSubject ?? 'prescriber', destinationPharmacy: draft.destination ?? destination ?? null };
}
export function PrescribingPanel(props: PrescribingPanelProps) {
  const organizationId = useActiveOrganization();
  return <PrescribingPanelInner key={organizationId} {...props} organizationId={organizationId} />;
}

interface InnerProps extends PrescribingPanelProps { organizationId: string; }

function PrescribingPanelInner({ patientId, encounterReference, destination, organizationId }: InnerProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [draft, setDraft] = useState<Draft | undefined>(undefined);
  const [draftVersion, setDraftVersion] = useState<number>(1);
  const [query, setQuery] = useState(''); const [formulation, setFormulation] = useState('');
  const [catalog, setCatalog] = useState<DrugCatalogHits>([]); const [selectedEntryId, setSelectedEntryId] = useState('');
  const [allergyCheck, setAllergyCheck] = useState<AllergyCheck | undefined>(undefined); const [overrideReason, setOverrideReason] = useState('');
  const [doseValue, setDoseValue] = useState(''); const [doseUnit, setDoseUnit] = useState(''); const [doseRoute, setDoseRoute] = useState('');
  const [frequency, setFrequency] = useState(''); const [quantity, setQuantity] = useState(''); const [quantityUnit, setQuantityUnit] = useState('');
  const [refills, setRefills] = useState('0'); const [instructions, setInstructions] = useState('');
  const [prescription, setPrescription] = useState<Prescription | undefined>(undefined); const [prescriptionVersion, setPrescriptionVersion] = useState<number>(1);
  const [prescriptionView, setPrescriptionView] = useState<PrescriptionView | undefined>(undefined);
  const [printable, setPrintable] = useState<PrintablePrescription | undefined>(undefined);
  const [attestNote, setAttestNote] = useState(''); const [transmitChannel, setTransmitChannel] = useState('e-prescribing');
  const [partnerStatus, setPartnerStatus] = useState<'present' | 'absent' | 'unknown'>('absent');
  const [commandError, setCommandError] = useState<TransportError | undefined>(undefined);
  const [announcement, setAnnouncement] = useState(''); const [compareOpen, setCompareOpen] = useState(false); const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false); const [searchEmpty, setSearchEmpty] = useState(false);

  async function run(action: () => Promise<void>): Promise<void> { setBusy(true); setCommandError(undefined); try { await action(); } catch (failure: unknown) { setCommandError(toTransportError(failure)); } finally { setBusy(false); } }

  async function handleCreateDraft(): Promise<void> { await run(async () => { const request = { patientId }; if (encounterReference !== undefined) { (request as { encounterReference?: string }).encounterReference = encounterReference; } if (destination !== undefined) { (request as { destination?: string }).destination = destination; } const created = await createDraft(request, organizationId, crypto.randomUUID()); setDraft(created); setDraftVersion(created.version ?? 1); setAnnouncement(prescriptionText(locale, 'draftCreated')); }); }
  async function handleSearch(): Promise<void> { await run(async () => { const hits = await searchDrugCatalog(query, formulation, organizationId); setCatalog(hits); setSearchEmpty(hits.length === 0); }); }
  async function handleAllergyCheck(entryId: string): Promise<void> { const draftId = draft?.id; if (!hasText(draftId)) { return; } setSelectedEntryId(entryId); await run(async () => { const result = await checkAllergies({ draftId, request: { catalogEntryId: entryId }, organizationId, idempotencyKey: crypto.randomUUID() }); setAllergyCheck(result); setAnnouncement(prescriptionText(locale, 'allergyCheck')); }); }
  async function handleSelectMedication(): Promise<void> { const draftId = draft?.id; if (!hasText(draftId) || selectedEntryId === '') { return; } await run(async () => { const request = { catalogEntryId: selectedEntryId, doseValue, doseUnit, route: doseRoute, frequency, quantity, quantityUnit, refills: Number(refills), instructions }; if (overrideReason.trim().length > 0) { (request as { overrideReason?: string | null }).overrideReason = overrideReason; } const updated = await selectMedication({ draftId, request, version: draftVersion, organizationId, idempotencyKey: crypto.randomUUID() }); setDraft(updated); setDraftVersion(updated.version ?? draftVersion); setAnnouncement(prescriptionText(locale, 'medicationSelected')); }); }
  async function handleCreatePrescription(): Promise<void> { if (draft?.id === undefined || draft.id === '') { return; } await run(async () => { const created = await createPrescription(buildPrescriptionRequest(draft, patientId, selectedEntryId, destination), organizationId, crypto.randomUUID()); setPrescription(created); setPrescriptionVersion(created.version ?? 1); setAnnouncement(prescriptionText(locale, 'prescriptionCreated')); }); }
  async function refreshPrescription(id: string): Promise<void> { const view = await getPrescription(id, organizationId); setPrescriptionView(view); if (view.prescription) { setPrescription(view.prescription); setPrescriptionVersion(view.prescription.version ?? prescriptionVersion); } }
  async function handleAttest(): Promise<void> { const id = prescription?.id; if (!hasText(id)) { return; } await run(async () => { const updated = await attestPrescription({ id, request: { note: attestNote === '' ? null : attestNote }, version: prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); setPrescription(updated); setPrescriptionVersion(updated.version ?? prescriptionVersion); await refreshPrescription(id); }); }
  async function handleTransmit(): Promise<void> { const id = prescription?.id; if (!hasText(id)) { return; } await run(async () => { const updated = await transmitPrescription({ id, request: { channel: transmitChannel }, version: prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); setPrescription(updated); setPrescriptionVersion(updated.version ?? prescriptionVersion); await refreshPrescription(id); }); }
  async function handleVerify(): Promise<void> { const id = prescription?.id; const submissionId = prescription?.submissionId; if (!hasText(id) || !hasText(submissionId)) { return; } await run(async () => { const updated = await verifyPartnerStatus({ id, request: { submissionId, status: partnerStatus }, version: prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); setPrescription(updated); setPrescriptionVersion(updated.version ?? prescriptionVersion); await refreshPrescription(id); }); }
  async function handleRetry(): Promise<void> { const id = prescription?.id; const submissionId = prescription?.submissionId; if (!hasText(id) || !hasText(submissionId)) { return; } await run(async () => { const updated = await retryPrescription({ id, request: { submissionId, outcome: 'submitted' }, version: prescriptionVersion, organizationId, idempotencyKey: crypto.randomUUID() }); setPrescription(updated); setPrescriptionVersion(updated.version ?? prescriptionVersion); await refreshPrescription(id); }); }
  async function handlePrint(): Promise<void> { const id = prescription?.id; if (!hasText(id)) { return; } await run(async () => { setPrintable(await getPrintablePrescription(id, organizationId)); }); }
  async function handleReload(): Promise<void> { setCompareOpen(false); setCommandError(undefined); setCopied(false); await run(async () => { const id = prescription?.id; if (hasText(id)) { await refreshPrescription(id); setAnnouncement(prescriptionText(locale, 'reloadNotice')); return; } const draftId = draft?.id; if (hasText(draftId)) { const view = await getDraft(draftId, organizationId); if (view.draft) { setDraft(view.draft); setDraftVersion(view.draft.version ?? draftVersion); } setAnnouncement(prescriptionText(locale, 'reloadNotice')); } }); }
  function handleCopy(): void { void navigator.clipboard?.writeText(JSON.stringify({ draft, prescription, doseValue, doseUnit, doseRoute, frequency, quantity, quantityUnit, refills, instructions, overrideReason, attestNote })); setCopied(true); setAnnouncement(prescriptionText(locale, 'copied')); }

  const conflict = commandError !== undefined && isConflict(commandError);
  const showAmbiguous = prescription?.state === 'ambiguous';
  const showRetry = prescription?.state === 'ambiguous' && prescription?.retryAllowed === true;
  const draftSelected = hasText(draft?.selectedEntryId);

  return (
    <section aria-label={prescriptionText(locale, 'prescriptions')} style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h2>{prescriptionText(locale, 'prescriptions')}</h2><p>{prescriptionText(locale, 'syntheticNotice')}</p><p role="status" aria-live="polite">{announcement}</p>
      {conflict ? <ConflictBlock version={prescription?.version ?? draftVersion} doseValue={doseValue} draftDose={draft?.doseValue ?? ''} instructions={instructions} draftInstructions={draft?.instructions ?? ''} compareOpen={compareOpen} copied={copied} onCompare={() => setCompareOpen(true)} onReload={() => { void handleReload(); }} onCopy={handleCopy} onClose={() => setCompareOpen(false)} /> : null}
      {commandError !== undefined && !conflict ? <p role="alert" data-testid="command-error">{commandError.kind}: {commandError.correlationId ?? commandError.kind}</p> : null}
      {draft === undefined ? (
        <div style={{ display: 'grid', gap: tokens.spacing.sm }}><p>{prescriptionText(locale, 'patientId')}: <MixedScriptText text={patientId} lang="en" /></p><Button onClick={() => { void handleCreateDraft(); }} disabled={busy}>{prescriptionText(locale, 'createDraft')}</Button></div>
      ) : (
        <DraftBlock locale={locale} tokens={tokens} draft={draft} query={query} formulation={formulation} catalog={catalog} selectedEntryId={selectedEntryId} allergyCheck={allergyCheck} overrideReason={overrideReason} doseValue={doseValue} doseUnit={doseUnit} doseRoute={doseRoute} frequency={frequency} quantity={quantity} quantityUnit={quantityUnit} refills={refills} instructions={instructions} busy={busy} searchEmpty={searchEmpty} draftSelected={draftSelected} prescriptionCreated={prescription !== undefined} setQuery={setQuery} setFormulation={setFormulation} onSearch={() => { void handleSearch(); }} onAllergyCheck={(id) => { void handleAllergyCheck(id); }} setOverrideReason={setOverrideReason} setDoseValue={setDoseValue} setDoseUnit={setDoseUnit} setDoseRoute={setDoseRoute} setFrequency={setFrequency} setQuantity={setQuantity} setQuantityUnit={setQuantityUnit} setRefills={setRefills} setInstructions={setInstructions} onSelectMedication={() => { void handleSelectMedication(); }} onCreatePrescription={() => { void handleCreatePrescription(); }} />
      )}
      {prescription !== undefined ? <PrescriptionActions locale={locale} tokens={tokens} prescription={prescription} prescriptionView={prescriptionView} printable={printable} attestNote={attestNote} transmitChannel={transmitChannel} partnerStatus={partnerStatus} busy={busy} showAmbiguous={showAmbiguous} showRetry={showRetry} setAttestNote={setAttestNote} setTransmitChannel={setTransmitChannel} setPartnerStatus={setPartnerStatus} onAttest={() => { void handleAttest(); }} onTransmit={() => { void handleTransmit(); }} onPrint={() => { void handlePrint(); }} onVerify={() => { void handleVerify(); }} onRetry={() => { void handleRetry(); }} /> : null}
    </section>
  );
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

interface DraftBlockProps { locale: 'en' | 'ar'; tokens: { spacing: { sm: string; md: string; lg: string } }; draft: Draft; query: string; formulation: string; catalog: DrugCatalogHits; selectedEntryId: string; allergyCheck: AllergyCheck | undefined; overrideReason: string; doseValue: string; doseUnit: string; doseRoute: string; frequency: string; quantity: string; quantityUnit: string; refills: string; instructions: string; busy: boolean; searchEmpty: boolean; draftSelected: boolean; prescriptionCreated: boolean; setQuery: (v: string) => void; setFormulation: (v: string) => void; onSearch: () => void; onAllergyCheck: (id: string) => void; setOverrideReason: (v: string) => void; setDoseValue: (v: string) => void; setDoseUnit: (v: string) => void; setDoseRoute: (v: string) => void; setFrequency: (v: string) => void; setQuantity: (v: string) => void; setQuantityUnit: (v: string) => void; setRefills: (v: string) => void; setInstructions: (v: string) => void; onSelectMedication: () => void; onCreatePrescription: () => void; }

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
      {p.catalog.length > 0 ? <ul aria-label={t('drugSearch')}>{p.catalog.map((hit) => { const entry = hit.entry; const entryId = entry?.entryId ?? ''; const key = entryId !== '' ? entryId : (entry?.genericName ?? 'entry'); return <li key={key}><span>{entry?.genericName ?? ''} {entry?.tradeName ?? ''} {entry?.formulation ?? ''}</span><Button variant="secondary" onClick={() => p.onAllergyCheck(entryId)} disabled={p.busy || entryId === ''}>{t('runAllergyCheck')}</Button></li>; })}</ul> : null}
      {p.allergyCheck ? <AllergyBlock check={p.allergyCheck} locale={p.locale} spacing={p.tokens.spacing.sm} overrideReason={p.overrideReason} onOverrideReason={p.setOverrideReason} /> : null}
      {p.selectedEntryId !== '' ? <MedicationForm p={p} t={t} /> : null}
      {p.draftSelected ? <Button onClick={p.onCreatePrescription} disabled={p.busy || p.prescriptionCreated}>{t('createPrescription')}</Button> : null}
    </div>
  );
}

function AllergyBlock(props: { check: AllergyCheck; locale: 'en' | 'ar'; spacing: string; overrideReason: string; onOverrideReason: (v: string) => void }) {
  const t = (k: Parameters<typeof prescriptionText>[1]) => prescriptionText(props.locale, k);
  return (
    <div data-testid="allergy-result" style={{ display: 'grid', gap: props.spacing }}>
      <p>{t('allergyOutcome')}: {props.check.outcome ?? ''}</p>
      <p>{t('allergyCheck')}: {props.check.allergyStatus ?? ''}</p>
      {(props.check.findings ?? []).map((finding) => { const kind = finding.kind; let label = ''; if (kind === 'exact_match') { label = t('allergyMatch'); } else if (kind === 'cross_reactivity') { label = t('allergyCrossReactivity'); } else if (kind === 'unresolved_ingredient') { label = t('allergyUnknown'); } else if (kind === 'incomplete_assessment') { label = t('allergyIncomplete'); } return <p key={`${kind ?? 'finding'}-${finding.detail ?? finding.substanceId ?? 'x'}`} data-testid="allergy-finding">{label}{finding.detail !== undefined && finding.detail !== '' ? `: ${finding.detail}` : ''}</p>; })}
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
      <Button onClick={p.onTransmit} disabled={p.busy}>{t('transmitAction')}</Button>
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
