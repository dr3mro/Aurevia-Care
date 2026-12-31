import { describe, expect, it, vi, beforeEach } from 'vitest';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { RequestDescriptor } from '../../api/client';
import {
  attestPrescription,
  checkAllergies,
  createDraft,
  createPrescription,
  getDraft,
  getPrescription,
  getPrintablePrescription,
  retryPrescription,
  searchDrugCatalog,
  selectMedication,
  transmitPrescription,
  verifyPartnerStatus,
} from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function call(n: number): RequestDescriptor {
  const value = sendMock.mock.calls[n]?.[0];
  if (!value) {
    throw new Error(`missing call ${n}`);
  }
  return value;
}

beforeEach(() => {
  sendMock.mockReset();
  sendMock.mockResolvedValue({});
});

describe('prescriptions api', () => {
  it('calls endpoints with expected paths', async () => {
    await createDraft({ patientId: 'p1' }, 'org', 'k1');
    expect(call(0).url).toBe('/api/v1/prescription-drafts');

    await getDraft('d/1', 'org');
    expect(call(1).url).toBe('/api/v1/prescription-drafts/d%2F1');

    await searchDrugCatalog('amox', 'tab', 'org');
    expect(call(2).url).toContain('/api/v1/drug-catalog/search?');
    expect(call(2).url).toContain('query=amox');
    expect(call(2).url).toContain('formulation=tab');

    await searchDrugCatalog('', '', 'org');
    expect(call(3).url).toBe('/api/v1/drug-catalog/search');

    await checkAllergies({ draftId: 'd1', request: { catalogEntryId: 'e1' }, organizationId: 'org', idempotencyKey: 'k2' });
    expect(call(4).url).toContain('/allergy-check');

    await selectMedication({ draftId: 'd1', request: { catalogEntryId: 'e1', doseValue: '1', doseUnit: 'mg', route: 'oral', frequency: 'd', quantity: '1', quantityUnit: 'tab', instructions: 'i' }, version: 2, organizationId: 'org', idempotencyKey: 'k3' });
    expect(call(5).headers['If-Match']).toBe('2');

    await createPrescription({ prescriptionId: 'rx1', patientId: 'p1', medication: 'm', prescriberSubject: 'dr' }, 'org', 'k4');
    expect(call(6).url).toBe('/api/v1/prescriptions');

    await getPrescription('rx/1', 'org');
    expect(call(7).url).toBe('/api/v1/prescriptions/rx%2F1');

    await attestPrescription({ id: 'rx1', request: { note: 'n' }, version: 1, organizationId: 'org', idempotencyKey: 'k5' });
    expect(call(8).url).toContain('/attest');

    await transmitPrescription({ id: 'rx1', request: { channel: 'printable' }, version: 1, organizationId: 'org', idempotencyKey: 'k6' });
    expect(call(9).url).toContain('/transmit');

    await verifyPartnerStatus({ id: 'rx1', request: { submissionId: 's1', status: 'absent' }, version: 1, organizationId: 'org', idempotencyKey: 'k7' });
    expect(call(10).url).toContain('/verify-partner-status');

    await retryPrescription({ id: 'rx1', request: { submissionId: 's1', outcome: 'submitted' }, version: 1, organizationId: 'org', idempotencyKey: 'k8' });
    expect(call(11).url).toContain('/retry');

    await getPrintablePrescription('rx1', 'org');
    expect(call(12).url).toContain('/printable');
  });
});
