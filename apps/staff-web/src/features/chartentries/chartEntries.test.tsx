import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { RequestDescriptor } from '../../api/client';
import { ChartEntriesPanel } from './ChartEntriesPanel';
import { ChartEntryForm } from './ChartEntryForm';
import { chartEntryKeys, chartEntryText } from './messages';
import { recordChartEntry, verifyChartEntry } from './api';
import type { ChartEntryRecord } from './api';
import { must } from '../../../tests/must';
import * as index from './index';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function descriptorAt(call: number): RequestDescriptor {
  return must(sendMock.mock.calls[call])[0];
}

function entry(overrides: Partial<ChartEntryRecord> = {}): ChartEntryRecord {
  return {
    id: 'entry-1',
    patientId: 'patient-1',
    encounterId: null,
    type: 'ALLERGY',
    originalText: 'Penicillin',
    originalCode: null,
    codeSystem: null,
    mappedCode: null,
    mappedText: null,
    catalogVersion: null,
    source: 'PATIENT_REPORTED',
    presence: 'PRESENT',
    unknownReason: null,
    verification: 'UNVERIFIED',
    verifiedBy: null,
    verifiedAt: null,
    effectiveFrom: null,
    effectiveTo: null,
    measuredAt: null,
    value: null,
    unit: null,
    clinicalAuthor: 'clinician-1',
    dataEntryActor: 'clerk-1',
    version: 1,
    recordedAt: '2026-03-09T09:00:00Z',
    ...overrides,
  };
}

function renderWithProviders(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  sendMock.mockReset();
  vi.restoreAllMocks();
});

describe('chartentries index exports', () => {
  it('exports the public surface', () => {
    expect(index.ChartEntriesPanel).toBeDefined();
    expect(index.ChartEntryForm).toBeDefined();
    expect(index.recordChartEntry).toBeDefined();
    expect(index.verifyChartEntry).toBeDefined();
    expect(index.chartEntryText).toBeDefined();
    expect(index.chartEntryKeys.length).toBeGreaterThan(0);
  });
});

describe('chart entry messages', () => {
  it('has identical en/ar key sets and resolves every key', () => {
    expect(Object.keys(chartEntryKeys)).toHaveLength(new Set(chartEntryKeys).size);
    for (const key of chartEntryKeys) {
      expect(chartEntryText('en', key).length).toBeGreaterThan(0);
      expect(chartEntryText('ar', key).length).toBeGreaterThan(0);
    }
  });
});

describe('chart entry API', () => {
  it('records an entry with tenant and idempotency headers', async () => {
    const created = entry();
    sendMock.mockResolvedValueOnce(created);
    const result = await recordChartEntry(
      {
        patientId: 'patient-1',
        encounterId: null,
        type: 'ALLERGY',
        originalText: 'Penicillin',
        originalCode: null,
        codeSystem: null,
        source: 'PATIENT_REPORTED',
        presence: 'ABSENT',
        unknownReason: null,
        effectiveFrom: null,
        effectiveTo: null,
        measuredAt: null,
        value: null,
        unit: null,
        clinicalAuthor: 'clinician-1',
      },
      'org-a',
    );
    expect(result).toEqual(created);
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/chart/records/entries');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.headers['Content-Type']).toBe('application/json');
  });

  it('verifies an entry with If-Match and idempotency key', async () => {
    const verified = entry({ verification: 'VERIFIED', version: 2, verifiedBy: 'clinician-1' });
    sendMock.mockResolvedValueOnce(verified);
    const result = await verifyChartEntry('entry/1', 1, 'org-a');
    expect(result.verification).toBe('VERIFIED');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/chart/records/entries/entry%2F1/verify');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['If-Match']).toBe('1');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
  });
});

describe('ChartEntryForm', () => {
  it('requires original text', async () => {
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.submit(screen.getByRole('form', { name: 'Record chart entry' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This field is required.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('requires units/value/measuredAt for vitals and does not submit', async () => {
    const onRecorded = vi.fn();
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={onRecorded} />,
    );

    fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'VITAL' } });
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Heart rate' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Record chart entry' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Vitals require a value, a unit, and a measurement time.');
    expect(sendMock).not.toHaveBeenCalled();
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('requires vitals unit when value and measuredAt are present', async () => {
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'VITAL' } });
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Heart rate' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-03-09T10:00' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Record chart entry' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Vitals require a value, a unit, and a measurement time.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('records an explicit none known allergy (ABSENT)', async () => {
    const created = entry({ type: 'ALLERGY', presence: 'ABSENT', originalText: 'No known allergies' });
    sendMock.mockResolvedValueOnce(created);
    const onRecorded = vi.fn();
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={onRecorded} />,
    );

    fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'ALLERGY' } });
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'No known allergies' } });
    fireEvent.click(screen.getByLabelText('None known (explicit)'));
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    const request = descriptorAt(0);
    expect(request.body).toMatchObject({
      type: 'ALLERGY',
      presence: 'ABSENT',
      originalText: 'No known allergies',
      clinicalAuthor: 'clinician-1',
    });
    expect(onRecorded).toHaveBeenCalledWith(created);
    expect((await screen.findByRole('status')).textContent).toContain('Chart entry recorded.');
  });

  it('requires a reason when presence is unknown', async () => {
    const onRecorded = vi.fn();
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={onRecorded} />,
    );

    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Something' } });
    fireEvent.click(screen.getByLabelText('Unknown'));
    fireEvent.submit(screen.getByRole('form', { name: 'Record chart entry' }));

    expect((await screen.findByRole('alert')).textContent).toContain('A reason is required when the assertion is unknown.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('submits unknown with reason', async () => {
    const created = entry({ presence: 'UNKNOWN', unknownReason: 'Patient unsure' });
    sendMock.mockResolvedValueOnce(created);
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Allergy history' } });
    fireEvent.click(screen.getByLabelText('Unknown'));
    fireEvent.change(screen.getByLabelText('Reason unknown'), { target: { value: 'Patient unsure' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(descriptorAt(0).body).toMatchObject({ presence: 'UNKNOWN', unknownReason: 'Patient unsure' });
  });

  it('requires code and code system to be paired (code only)', async () => {
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Hypertension' } });
    fireEvent.change(screen.getByLabelText('Code (original)'), { target: { value: 'I10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Code and code system must be provided together.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('requires code and code system to be paired (system only)', async () => {
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Hypertension' } });
    fireEvent.change(screen.getByLabelText('Code system'), { target: { value: 'ICD-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Code and code system must be provided together.');
    expect(sendMock).not.toHaveBeenCalled();
  });
});

describe('ChartEntryForm submission', () => {
  it('shows the clinical author as a separate read-only field and submits it', async () => {
    const created = entry({ clinicalAuthor: 'dr-author' });
    sendMock.mockResolvedValueOnce(created);
    const onRecorded = vi.fn();
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="dr-author" onRecorded={onRecorded} />,
    );

    const authorInput = screen.getByLabelText<HTMLInputElement>('Clinical author');
    expect(authorInput.value).toBe('dr-author');
    expect(authorInput.readOnly).toBe(true);
    expect(screen.getByText('Clinical author (separate from the person typing).')).toBeTruthy();
    expect(screen.getByText('The person typing is recorded separately as the data-entry actor.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Penicillin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(descriptorAt(0).body).toMatchObject({ clinicalAuthor: 'dr-author' });
  });

  it('submits a vital with value, unit, measuredAt and dates', async () => {
    const created = entry({ type: 'VITAL', value: '72', unit: 'bpm' });
    sendMock.mockResolvedValueOnce(created);
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'VITAL' } });
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Heart rate' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'bpm' } });
    fireEvent.change(screen.getByLabelText('Measured at'), { target: { value: '2026-03-09T10:30' } });
    fireEvent.change(screen.getByLabelText('Effective from'), { target: { value: '2026-03-09' } });
    fireEvent.change(screen.getByLabelText('Effective to'), { target: { value: '2026-03-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    const body = must(descriptorAt(0).body);
    expect(body.type).toBe('VITAL');
    expect(body.value).toBe('72');
    expect(body.unit).toBe('bpm');
    expect(body.effectiveFrom).toBe('2026-03-09T00:00:00Z');
    expect(body.effectiveTo).toBe('2026-03-10T00:00:00Z');
    expect(typeof body.measuredAt).toBe('string');
    expect(String(body.measuredAt)).toContain('2026-03-09');
  });

  it('surfaces transport errors on record', async () => {
    sendMock.mockRejectedValueOnce(
      new TransportError('server', { correlationId: 'corr-1', code: undefined, retryAfterSeconds: undefined }),
    );
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('surfaces non-TransportError failures as server error', async () => {
    sendMock.mockRejectedValueOnce(new Error('boom'));
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('rejects an invalid vital measuredAt value', async () => {
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'VITAL' } });
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Heart rate' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '72' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'bpm' } });
    const measuredAt = screen.getByLabelText<HTMLInputElement>('Measured at');
    // A datetime-local control rejects unparseable text; jsdom normalizes it to
    // empty, which the form rejects as a missing measurement time.
    fireEvent.change(measuredAt, { target: { value: 'not-a-date' } });
    expect(measuredAt.value).toBe('');
    fireEvent.submit(screen.getByRole('form', { name: 'Record chart entry' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Vitals require a value, a unit, and a measurement time.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('shows recording state while submit is pending and ignores re-submit', async () => {
    let resolve!: (value: ChartEntryRecord) => void;
    const pending = new Promise<ChartEntryRecord>((res) => { resolve = res; });
    sendMock.mockReturnValueOnce(pending);
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'X' } });
    const form = screen.getByRole('form', { name: 'Record chart entry' });
    fireEvent.submit(form);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Recording…' }).disabled).toBe(true);
    // A second submit while in-flight is ignored (defensive idempotency guard).
    fireEvent.submit(form);
    expect(sendMock).toHaveBeenCalledTimes(1);
    resolve(entry({ originalText: 'X' }));
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record entry' }).disabled).toBe(false));
  });

  it('submits a problem with paired code and system', async () => {
    const created = entry({ type: 'PROBLEM', originalCode: 'I10', codeSystem: 'ICD-10' });
    sendMock.mockResolvedValueOnce(created);
    renderWithProviders(
      <ChartEntryForm patientId="patient-1" organizationId="org-a" clinicalAuthor="" onRecorded={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Hypertension' } });
    fireEvent.change(screen.getByLabelText('Code (original)'), { target: { value: 'I10' } });
    fireEvent.change(screen.getByLabelText('Code system'), { target: { value: 'ICD-10' } });
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'EXTERNAL_RECORD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(descriptorAt(0).body).toMatchObject({
      originalCode: 'I10',
      codeSystem: 'ICD-10',
      clinicalAuthor: null,
      source: 'EXTERNAL_RECORD',
    });
  });
});

describe('ChartEntriesPanel', () => {
  it('renders empty state when there are no entries', () => {
    renderWithProviders(
      <ChartEntriesPanel patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" canVerify={false} initialEntries={[]} />,
    );
    expect(screen.getByText('No chart entries recorded in this session.')).toBeTruthy();
  });

  it('renders initial entries', () => {
    renderWithProviders(
      <ChartEntriesPanel patientId="patient-1" organizationId="org-a" clinicalAuthor="clinician-1" canVerify={false} initialEntries={[entry()]} />,
    );
    expect(screen.getByText('Penicillin')).toBeTruthy();
  });

  it('allows a role to enter but not verify (no verify action shown)', async () => {
    const created = entry({ id: 'entry-2', verification: 'UNVERIFIED' });
    sendMock.mockResolvedValueOnce(created);
    renderWithProviders(
      <ChartEntriesPanel patientId="patient-1" organizationId="org-a" clinicalAuthor="assistant-1" canVerify={false} />,
    );

    fireEvent.change(screen.getByLabelText('Text (original)'), { target: { value: 'Penicillin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));

    expect(screen.queryByRole('button', { name: 'Verify entry' })).toBeNull();
    expect(screen.getByText('You may record entries but you are not allowed to verify them.')).toBeTruthy();
  });

  it('shows stale version conflict when verify hits 412 conflict', async () => {
    const existing = entry({ id: 'entry-3', verification: 'UNVERIFIED', version: 1 });
    sendMock.mockRejectedValueOnce(
      new TransportError('conflict', { correlationId: 'corr-stale', code: 'STALE_VERSION', retryAfterSeconds: undefined }),
    );
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[existing]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Verify entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    const alert = await screen.findByRole('alert');
    expect(alert).toBeTruthy();
    // ConflictState renders the stale-version/conflict message
    expect(screen.getByRole('heading', { name: 'This record changed' })).toBeTruthy();
  });

  it('shows forbidden when verify is denied (403 role may enter but not verify)', async () => {
    const existing = entry({ id: 'entry-4', verification: 'UNVERIFIED', version: 1 });
    sendMock.mockRejectedValueOnce(
      new TransportError('forbidden', { correlationId: 'corr-403', code: 'FORBIDDEN', retryAfterSeconds: undefined }),
    );
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[existing]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Verify entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('verifies an entry successfully and updates it', async () => {
    const existing = entry({ id: 'entry-5', verification: 'UNVERIFIED', version: 1 });
    const other = entry({ id: 'entry-5b', originalText: 'Other', verification: 'UNVERIFIED', version: 1, clinicalAuthor: null });
    const verified = { ...existing, verification: 'VERIFIED' as const, version: 2, verifiedBy: 'clinician-1' };
    sendMock.mockResolvedValueOnce(verified);
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[existing, other]}
      />,
    );

    // The null clinical author renders the fallback.
    expect(screen.getByText('Clinical author: —')).toBeTruthy();

    const buttons = screen.getAllByRole('button', { name: 'Verify entry' });
    fireEvent.click(must(buttons[0]));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Chart entry verified.')).toBeTruthy();
    expect(screen.getByText('Verification: Verified')).toBeTruthy();
    // The other entry remains unverified.
    expect(screen.getAllByRole('button', { name: 'Verify entry' })).toHaveLength(1);
  });

  it('does not show verify for already verified entries even when canVerify is true', () => {
    const verified = entry({ id: 'entry-6', verification: 'VERIFIED', version: 2 });
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[verified]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Verify entry' })).toBeNull();
  });

  it('surfaces non-TransportError verify failures as server error', async () => {
    const existing = entry({ id: 'entry-7', verification: 'UNVERIFIED', version: 1 });
    sendMock.mockRejectedValueOnce(new Error('boom'));
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[existing]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Verify entry' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('shows verifying state while verify is pending and ignores re-entry', async () => {
    const existing = entry({ id: 'entry-8', verification: 'UNVERIFIED', version: 1 });
    const other = entry({ id: 'entry-8b', originalText: 'Other', verification: 'UNVERIFIED', version: 1 });
    let resolve!: (value: ChartEntryRecord) => void;
    const pending = new Promise<ChartEntryRecord>((res) => { resolve = res; });
    sendMock.mockReturnValueOnce(pending);
    renderWithProviders(
      <ChartEntriesPanel
        patientId="patient-1"
        organizationId="org-a"
        clinicalAuthor="clinician-1"
        canVerify={true}
        initialEntries={[existing, other]}
      />,
    );
    const [first, second] = screen.getAllByRole('button', { name: 'Verify entry' });
    fireEvent.click(must(first));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verifying…' }).disabled).toBe(true);
    // A second verify while in-flight is ignored (defensive guard).
    fireEvent.click(must(second));
    expect(sendMock).toHaveBeenCalledTimes(1);
    resolve({ ...existing, verification: 'VERIFIED', version: 2 });
    expect(await screen.findByText('Chart entry verified.')).toBeTruthy();
  });
});
