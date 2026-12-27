import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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

  it('renders Arabic labels', () => {
    wrap(<PrescribingPanel patientId="pat-1" />, 'org-a', 'ar');
    expect(screen.getByRole('heading', { name: prescriptionText('ar', 'prescriptions') })).toBeTruthy();
    expect(screen.getByRole('button', { name: prescriptionText('ar', 'createDraft') })).toBeTruthy();
  });
});

describe('PrescribingPanel prescription actions', () => {
  it('handles attest, transmit, ambiguous verify/retry and print', async () => {
    wrap(<PrescribingPanel patientId="pat-1" />);
    sendMock.mockResolvedValueOnce({ id: 'draft-1', version: 1, patientId: 'pat-1' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'createDraft') }));
    await screen.findAllByText(/Draft created/);

    // search empty
    sendMock.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'search') }));
    expect(await screen.findByText(prescriptionText('en', 'noMatches'))).toBeTruthy();

    // search with hit and select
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

    // attest
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 2, state: 'attested', submissionId: null });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 2, state: 'attested', submissionId: null }, events: [] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'attestNote')), { target: { value: 'note' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'attestAction') }));
    await screen.findByText(/attested/);

    // transmit -> ambiguous
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 3, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 3, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: false }, events: [{ id: 'e1', eventType: 'submitted' }] });
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'transmitChannel')), { target: { value: 'printable' } });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'transmitAction') }));
    expect(await screen.findByTestId('ambiguous-block')).toBeTruthy();
    expect(screen.getByText(prescriptionText('en', 'noBlindResend'))).toBeTruthy();

    // verify partner status -> absent, retryAllowed true
    fireEvent.change(screen.getByLabelText(prescriptionText('en', 'partnerStatus')), { target: { value: 'absent' } });
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 4, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 4, state: 'ambiguous', submissionId: 'sub-1', retryAllowed: true }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'verifyAction') }));
    await screen.findByText(/ambiguous/);

    // retry
    sendMock.mockResolvedValueOnce({ id: 'rx-1', version: 5, state: 'submitted', submissionId: 'sub-1', retryAllowed: false });
    sendMock.mockResolvedValueOnce({ prescription: { id: 'rx-1', version: 5, state: 'submitted', submissionId: 'sub-1', retryAllowed: false }, events: [] });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'retryAction') }));
    await screen.findByText(/submitted/);

    // print
    sendMock.mockResolvedValueOnce({ prescriptionId: 'rx-1', channel: 'printable' });
    fireEvent.click(screen.getByRole('button', { name: prescriptionText('en', 'printAction') }));
    expect(await screen.findByTestId('printable-ready')).toBeTruthy();
  });
});
