import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { prescriptionText } from './messages';
import { PrescribingPanel } from './PrescribingPanel';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function wrap(ui: ReactElement, organizationId = 'org-a', locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          {ui}
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], correlationId = `corr-${kind}`) {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('PrescribingPanel', () => {
  it('creates draft, searches, shows allergy mismatch/unknown and requires override reason', async () => {
    wrap(<PrescribingPanel patientId="pat-1" encounterReference="enc-1" destination="pharm-1" />);

    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1', state: 'draft' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    expect((await screen.findAllByText(/Draft created/i)).length).toBeGreaterThan(0);

    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'Amoxil', formulation: 'tablet' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    expect(await screen.findByText(/Amox/)).toBeTruthy();

    sendMock.mockResolvedValueOnce({ outcome: 'conflict', allergyStatus: 'verified_list', findings: [{ kind: 'exact_match', detail: 'penicillin' }, { kind: 'unresolved_ingredient', detail: 'unknown' }], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    expect(await screen.findByTestId('allergy-result')).toBeTruthy();
    expect(screen.getAllByTestId('allergy-finding').length).toBe(2);
    expect(screen.getByText(prescriptionText('en', 'overrideRequired'))).toBeTruthy();

    // cannot select without override reason
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'daily' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'take it' } });
    const selectBtn = screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'selectMedication') });
    expect(selectBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'overrideReason')), { target: { value: 'clinical need' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'selectMedication') }).disabled).toBe(false);

    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 2, patientId: 'pat-1', selectedEntryId: 'e1', drugGenericName: 'Amox', doseValue: '500', doseUnit: 'mg', route: 'oral', frequency: 'daily', quantity: '10', quantityUnit: 'tab', instructions: 'take it' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    expect(await screen.findByText(prescriptionText('en', 'medicationSelected'))).toBeTruthy();

    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 1, state: 'draft', submissionId: null });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createPrescription') }));
    expect(await screen.findByText(prescriptionText('en', 'prescriptionCreated'))).toBeTruthy();
  });

  it('keeps typed work on stale version conflict and supports compare/reload/copy', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'Amoxil', formulation: 'tablet' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByText(/Amox/);
    sendMock.mockResolvedValueOnce({ outcome: 'no_conflict', allergyStatus: 'verified_none', findings: [], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'daily' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'keep me' } });

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'instructions')).value).toBe('keep me');

    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('compare-panel')).toBeTruthy();

    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(await screen.findByTestId('copied-draft')).toBeTruthy();

    sendMock.mockResolvedValueOnce({ draft: { id: 'draft-1', version: 2, patientId: 'pat-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await screen.findByText(prescriptionText('en', 'reloadNotice'));
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'instructions')).value).toBe('keep me');
  });

  it('shows forbidden and session-expired command errors and clears on tenant switch', async () => {
    const { rerender } = wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockRejectedValueOnce(transportFailure('forbidden', 'corr-f'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    expect(await screen.findByTestId('command-error')).toBeTruthy();
    expect(screen.getByText(/forbidden/)).toBeTruthy();

    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-b' }}>
            <PrescribingPanel patientId="pat-1" />
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    // after tenant switch, error cleared and form reset
    expect(screen.queryByTestId('command-error')).toBeNull();

    sendMock.mockRejectedValueOnce(transportFailure('session-expired', 'corr-s'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    expect(await screen.findByTestId('command-error')).toBeTruthy();
    expect(screen.getByText(/session-expired/)).toBeTruthy();
  });

  it('shows timeout and offline command errors', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockRejectedValueOnce(transportFailure('timeout', 'corr-t'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    expect(await screen.findByTestId('command-error')).toBeTruthy();
    expect(screen.getByText(/timeout/)).toBeTruthy();

    sendMock.mockRejectedValueOnce(transportFailure('offline', 'corr-off'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    expect(await screen.findByTestId('command-error')).toBeTruthy();
    expect(screen.getByText(/offline/)).toBeTruthy();
  });

  it('renders Arabic labels', () => {
    wrap(<PrescribingPanel patientId="pat-1" />, 'org-a', 'ar');
    expect(screen.getByRole('heading', { name: prescriptionText('ar', 'prescriptions') })).toBeTruthy();
    expect(screen.getByRole('button', { name: prescriptionText('ar', 'createDraft') })).toBeTruthy();
  });
});

async function createDraftAndSelectMedication() {
  wrap(<PrescribingPanel patientId="pat-1" />);
  sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
  await screen.findAllByText(/Draft created/);
  sendMock.mockResolvedValueOnce([]);
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
  expect(await screen.findByText(prescriptionText('en', 'noMatches'))).toBeTruthy();
  sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'Amoxil', formulation: 'tablet' }, alternatives: [] }]);
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'searchQuery')), { target: { value: 'amox' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'formulation')), { target: { value: 'tablet' } });
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
  await screen.findByText(/Amox/);
  sendMock.mockResolvedValueOnce({ outcome: 'warning', allergyStatus: 'unknown', findings: [{ kind: 'unresolved_ingredient', detail: 'x' }], catalogVersion: 'v1' });
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
  await screen.findByTestId('allergy-result');
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'overrideReason')), { target: { value: 'reason' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'd' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
  fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'i' } });
  sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 2, patientId: 'pat-1', selectedEntryId: 'e1', drugGenericName: 'Amox', doseValue: '1', doseUnit: 'mg', route: 'oral', frequency: 'd', quantity: '1', quantityUnit: 'tab', instructions: 'i' });
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
  await screen.findByText(prescriptionText('en', 'medicationSelected'));
  sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 1, state: 'draft', submissionId: null, patientId: 'pat-1' });
  fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createPrescription') }));
  await screen.findByText(prescriptionText('en', 'prescriptionCreated'));
}

describe('PrescribingPanel prescription actions', () => {
  it('handles attest, transmit, ambiguous verify/retry and print', async () => {
    await createDraftAndSelectMedication();

    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 2, state: 'attested', submissionId: null });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 2, state: 'attested', submissionId: null }, events: [] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: 'note' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/attested/);
    expect(screen.getByText(prescriptionText('en', 'noEvents'))).toBeTruthy();

    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: false }, events: [{ id: 'e1', eventType: 'submitted' }] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'transmitChannel')), { target: { value: 'printable' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    expect(await screen.findByTestId('ambiguous-block')).toBeTruthy();
    expect(screen.getByText(prescriptionText('en', 'noBlindResend'))).toBeTruthy();

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 4, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 4, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await screen.findByText(/ambiguous/);

    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 5, state: 'submitted', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 5, state: 'submitted', submissionId: 'sub-1', retryAllowed: false }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'retryAction') }));
    await screen.findByText(/submitted/);

    sendMock.mockResolvedValueOnce({ prescriptionId: 'rx-1', channel: 'printable' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'printAction') }));
    expect(await screen.findByTestId('printable-ready')).toBeTruthy();
  });


  it('covers non-TransportError command errors and missing optional request fields', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    // non-TransportError rejection -> toTransportError fallback (correlationId undefined -> shows kind)
    sendMock.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    const err = await screen.findByTestId('command-error');
    expect(err.textContent).toContain('server: server');

    // create draft without encounterReference/destination
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, state: 'draft' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    // search hit with missing entry fields to cover nullish display branches
    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: undefined, tradeName: undefined, formulation: undefined }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByRole('button', { name: prescriptionText('en', 'runAllergyCheck') });

    // allergy check with missing outcome/allergyStatus/findings
    sendMock.mockResolvedValueOnce({ outcome: undefined, allergyStatus: undefined, findings: undefined, catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    expect(await screen.findByTestId('allergy-result')).toBeTruthy();
  });

});

describe('PrescribingPanel prescription actions (2)', () => {
  it('covers prescription conflict reload, close compare, and missing prescription view fields', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'Amoxil', formulation: 'tablet' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByText(/Amox/);
    sendMock.mockResolvedValueOnce({ outcome: 'no_conflict', allergyStatus: 'verified_none', findings: [{ kind: 'cross_reactivity', detail: 'x' }, { kind: 'incomplete_assessment', detail: '' }, { kind: 'other', substanceId: 's1' }], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');

    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'daily' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'refills')), { target: { value: 'abc' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'i' } });
    // select medication with NaN refills (toFiniteNumber returns null -> 0)
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 2, patientId: 'pat-1', selectedEntryId: 'e1', drugGenericName: 'Amox', doseValue: '500', doseUnit: 'mg', route: 'oral', frequency: 'daily', quantity: '10', quantityUnit: 'tab', instructions: 'i' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    await screen.findByText(prescriptionText('en', 'medicationSelected'));

    // create prescription where draft has missing optional fields to cover buildPrescriptionRequest nullish branches
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 1, state: 'draft', submissionId: 'sub-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createPrescription') }));
    await screen.findByText(prescriptionText('en', 'prescriptionCreated'));

    // attest but refreshPrescription returns view without prescription (covers line 80 false branch)
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 2, state: 'attested', submissionId: 'sub-1' });
    sendMock.mockResolvedValueOnce({ events: [] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/attested/);

    // transmit conflict to get conflict block with prescription present, then close compare
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c2'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('compare-panel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'close') }));
    expect(screen.queryByTestId('compare-panel')).toBeNull();

    // reload when prescription exists (line 96 hasText(id) true path)
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 3, state: 'attested', submissionId: 'sub-1' }, events: [{ id: undefined, eventType: undefined, occurredAt: undefined }] });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await screen.findByText(prescriptionText('en', 'reloadNotice'));
  });

  it('covers nullish panel display fallbacks', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: undefined, version: undefined, patientId: undefined, state: 'draft' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);
    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: undefined, tradeName: undefined, formulation: undefined }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByRole('button', { name: prescriptionText('en', 'runAllergyCheck') });
    sendMock.mockResolvedValueOnce({ outcome: 'no_conflict', allergyStatus: 'verified_none', findings: [{ kind: undefined, detail: undefined, substanceId: undefined }], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'refills')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: '' } });
    sendMock.mockResolvedValueOnce({ id: undefined, version: undefined, selectedEntryId: 'e1', drugGenericName: undefined, doseValue: undefined, doseUnit: undefined, route: undefined, frequency: undefined, quantity: undefined, quantityUnit: undefined, instructions: undefined, patientId: undefined, prescriberSubject: undefined, destination: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    await screen.findByText(prescriptionText('en', 'medicationSelected'));
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: undefined, submissionId: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createPrescription') }));
    await screen.findByText(prescriptionText('en', 'prescriptionCreated'));
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: undefined, submissionId: undefined });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: undefined, submissionId: undefined }, events: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByRole('button', { name: prescriptionText('en', 'printAction') });
    sendMock.mockResolvedValueOnce({ prescriptionId: 'rx-1', channel: undefined });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'printAction') }));
    expect(await screen.findByTestId('printable-ready')).toBeTruthy();
  });

});

describe('PrescribingPanel prescription actions (3)', () => {
  it('disables retry unless partner status is verified absent', async () => {
    await createDraftAndSelectMedication();
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 2, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 2, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/ambiguous/);
    const retry = () => screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') });
    // default unknown + not verified => disabled
    expect(retry().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'present' } });
    expect(retry().disabled).toBe(true);
    const presentVerifyCalls = sendMock.mock.calls.length;
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBe(presentVerifyCalls + 2));
    expect(retry().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    // selected absent but not verified yet => still disabled
    expect(retry().disabled).toBe(true);
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await waitFor(() => expect(retry().disabled).toBe(false));
    expect(retry().disabled).toBe(false);
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: undefined, state: 'submitted', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'submitted', submissionId: 'sub-1', retryAllowed: false }, events: [] });
    fireEvent.click(retry());
    await screen.findByText(/submitted/);
  });

  it('does not enable or dispatch retry without a partner submission id', async () => {
    await createDraftAndSelectMedication();
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 2, state: 'ambiguous', submissionId: undefined, retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 2, state: 'ambiguous', submissionId: undefined, retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByTestId('ambiguous-block');
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    const retry = screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'retryAction') });
    expect(retry.disabled).toBe(true);

    const before = sendMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    fireEvent.click(retry);
    expect(sendMock.mock.calls.length).toBe(before);
  });

  it('covers unresolved override and precondition-required conflict', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);
    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'A', formulation: 'tab' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByText(/Amox/);
    sendMock.mockResolvedValueOnce({ outcome: 'unresolved', allergyStatus: 'unknown', findings: [{ kind: 'unresolved_ingredient', detail: 'x' }], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');
    expect(screen.getByText(prescriptionText('en', 'overrideRequired'))).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: prescriptionText('en', 'selectMedication') }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'overrideReason')), { target: { value: 'reason' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'd' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'i' } });
    sendMock.mockRejectedValueOnce(transportFailure('precondition-required', 'corr-p'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(prescriptionText('en', 'instructions')).value).toBe('i');
  });

  it('covers buildPrescriptionRequest dose present without doseUnit and reload draft missing version', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'A', formulation: 'tab' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByText(/Amox/);
    sendMock.mockResolvedValueOnce({ outcome: 'no_conflict', allergyStatus: 'verified_none', findings: [{ kind: 'unresolved_ingredient', detail: undefined, substanceId: 'sub-1' }], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: 'mg' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'd' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'i' } });
    // select returns draft with doseValue but no doseUnit (covers L41 doseUnit ?? '')
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 2, patientId: 'pat-1', selectedEntryId: 'e1', drugGenericName: 'Amox', doseValue: '1', doseUnit: undefined, route: 'oral', frequency: 'd', quantity: '1', quantityUnit: 'tab', instructions: 'i' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    await screen.findByText(prescriptionText('en', 'medicationSelected'));

    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 1, state: 'draft', submissionId: null });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createPrescription') }));
    await screen.findByText(prescriptionText('en', 'prescriptionCreated'));

    // conflict then reload where draft exists but has no version (covers L96 version ?? fallback)
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    // reload prescription path (has prescription id)
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: undefined, state: 'draft', submissionId: null }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await screen.findByText(prescriptionText('en', 'reloadNotice'));
  });

  it('covers draft reload missing draft and missing entry id key fallback', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: undefined, version: undefined, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    // search hit with missing entryId/genericName to cover key fallbacks
    sendMock.mockResolvedValueOnce([{ entry: { entryId: undefined, genericName: undefined, tradeName: undefined, formulation: undefined }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByRole('button', { name: prescriptionText('en', 'runAllergyCheck') });

    // real entry flow
    sendMock.mockResolvedValueOnce([{ entry: { entryId: 'e1', genericName: 'Amox', tradeName: 'A', formulation: 'tab' }, alternatives: [] }]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    await screen.findByText(/Amox/);
    sendMock.mockResolvedValueOnce({ outcome: 'no_conflict', allergyStatus: 'verified_none', findings: [], catalogVersion: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'runAllergyCheck') }));
    await screen.findByTestId('allergy-result');
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseValue')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseUnit')), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'doseRoute')), { target: { value: 'oral' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'frequency')), { target: { value: 'd' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantity')), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'quantityUnit')), { target: { value: 'tab' } });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'instructions')), { target: { value: 'i' } });
    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-c'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();

    // reload returns draft with no version (covers version ?? fallback) and no draft id
    sendMock.mockResolvedValueOnce({ draft: { id: undefined, version: undefined } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await screen.findByText(prescriptionText('en', 'reloadNotice'));

    sendMock.mockRejectedValueOnce(transportFailure('conflict', 'corr-reload'));
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'selectMedication') }));
    expect(await screen.findByText(prescriptionText('en', 'staleNotice'))).toBeTruthy();
    const reloadCalls = sendMock.mock.calls.length;
    sendMock.mockResolvedValueOnce({ draft: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(sendMock.mock.calls.length).toBe(reloadCalls + 1));
  });
});
