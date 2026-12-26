import { describe, expect, it, vi } from 'vitest';
import type { RequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import {
  acknowledgeAddendum,
  addAddendum,
  getReport,
  listOpenAddenda,
  listOverdueAddenda,
  listRevisions,
  publishReport,
  toReport,
  toRevision,
  toAddendumReceipt,
} from './api';
import type { AddendumReceiptWire, ReportDeliveryWire } from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const org = 'org-1';

function descriptorAt(call: number): RequestDescriptor {
  const value = sendMock.mock.calls[call]?.[0];
  if (value === undefined) {
    throw new Error('Expected descriptor');
  }
  return value;
}

function reportWire(overrides: Partial<ReportDeliveryWire> = {}): ReportDeliveryWire {
  return {
    organizationId: org,
    orderId: 'ord-1',
    patientId: 'pat-1',
    referrer: 'ref-1',
    version: 1,
    revisions: [
      {
        organizationId: org,
        orderId: 'ord-1',
        version: 1,
        supersedesVersion: null,
        kind: 'INITIAL',
        patientId: 'pat-1',
        studyInstanceUid: 'study-1',
        technique: 't',
        comparison: 'c',
        findings: 'f',
        impression: 'i',
        followUp: 'fu',
        signer: 'dr-1',
        attestation: 'att',
        signedAt: '2026-01-01T00:00:00Z',
        templateVersion: 'v1',
        reason: null,
      },
    ],
    addenda: [],
    ...overrides,
  };
}

function receiptWire(overrides: Partial<AddendumReceiptWire> = {}): AddendumReceiptWire {
  return {
    organizationId: org,
    orderId: 'ord-1',
    version: 2,
    referrer: 'ref-1',
    notifiedAt: '2026-01-01T00:00:00Z',
    state: 'OPEN',
    acknowledgedAt: null,
    acknowledgedBy: null,
    ...overrides,
  };
}

describe('radreport API requests', () => {
  it('gets a report by order id', async () => {
    sendMock.mockResolvedValueOnce(reportWire());
    await getReport('ord/1', org);
    const d = descriptorAt(0);
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/radiology/reports/ord%2F1');
    expect(d.headers['X-Active-Organization']).toBe(org);
    expect(sendMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('forwards AbortSignal on GET requests when provided', async () => {
    const controller = new AbortController();
    sendMock.mockResolvedValueOnce(reportWire());
    await getReport('ord-1', org, controller.signal);
    expect(sendMock.mock.calls[0]?.[1]).toEqual({ signal: controller.signal });

    sendMock.mockResolvedValueOnce([]);
    await listRevisions('ord-1', org, controller.signal);
    expect(sendMock.mock.calls[1]?.[1]).toEqual({ signal: controller.signal });

    sendMock.mockResolvedValueOnce([]);
    await listOpenAddenda(org, controller.signal);
    expect(sendMock.mock.calls[2]?.[1]).toEqual({ signal: controller.signal });

    sendMock.mockResolvedValueOnce([]);
    await listOverdueAddenda(org, controller.signal);
    expect(sendMock.mock.calls[3]?.[1]).toEqual({ signal: controller.signal });
  });

  it('lists revisions', async () => {
    sendMock.mockResolvedValueOnce([]);
    await listRevisions('ord-1', org);
    expect(descriptorAt(0).url).toBe('/api/v1/radiology/reports/ord-1/revisions');
    expect(sendMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('lists open and overdue addenda', async () => {
    sendMock.mockResolvedValueOnce([]);
    await listOpenAddenda(org);
    expect(descriptorAt(0).url).toBe('/api/v1/radiology/reports/addenda/open');
    expect(sendMock.mock.calls[0]?.[1]).toBeUndefined();
    sendMock.mockResolvedValueOnce([]);
    await listOverdueAddenda(org);
    expect(descriptorAt(1).url).toBe('/api/v1/radiology/reports/addenda/overdue');
    expect(sendMock.mock.calls[1]?.[1]).toBeUndefined();
  });

  it('publishes a signed report with idempotency key', async () => {
    sendMock.mockResolvedValueOnce(reportWire());
    await publishReport(
      {
        orderId: 'ord-1',
        referrer: 'ref-1',
        patientId: 'pat-1',
        studyInstanceUid: 'study-1',
        technique: 't',
        comparison: 'c',
        findings: 'f',
        impression: 'i',
        followUp: 'fu',
        attestation: 'att',
        signedAt: '2026-01-01T00:00:00Z',
        templateVersion: 'v1',
      },
      org,
    );
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/radiology/reports');
    expect(d.headers['Idempotency-Key']).toBeTruthy();
    expect(d.headers['X-Active-Organization']).toBe(org);
    expect(d.body).toMatchObject({ orderId: 'ord-1', referrer: 'ref-1', patientId: 'pat-1' });
  });

  it('posts addendum with expectedVersion and idempotency key', async () => {
    sendMock.mockResolvedValueOnce(reportWire());
    await addAddendum(
      'ord-1',
      {
        expectedVersion: 1,
        patientId: 'pat-1',
        studyInstanceUid: 'study-1',
        technique: 't',
        comparison: 'c',
        findings: 'f',
        impression: 'i',
        followUp: 'fu',
        attestation: 'att',
        signedAt: '2026-01-02T00:00:00Z',
        templateVersion: 'v1',
        reason: 'correction',
      },
      org,
    );
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/radiology/reports/ord-1/addenda');
    expect(d.headers['Idempotency-Key']).toBeTruthy();
    expect(d.headers['If-Match']).toBe('1');
    expect(d.body).toMatchObject({ expectedVersion: 1, reason: 'correction' });
  });

  it('acknowledges an addendum revision', async () => {
    sendMock.mockResolvedValueOnce(reportWire());
    await acknowledgeAddendum('ord-1', 2, org);
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/radiology/reports/ord-1/addenda/2/acknowledge');
    expect(d.headers['Idempotency-Key']).toBeTruthy();
  });
});

describe('radreport projections', () => {
  it('projects revision and receipt', () => {
    const rev = reportWire().revisions[0];
    if (rev === undefined) {
      throw new Error('missing');
    }
    expect(toRevision(rev).kind).toBe('INITIAL');
    expect(toAddendumReceipt(receiptWire(), true).overdue).toBe(true);
    expect(toAddendumReceipt(receiptWire(), false).overdue).toBe(false);
  });

  it('projects report and marks overdue addenda by version', () => {
    const wire = reportWire({ addenda: [receiptWire({ version: 2 }), receiptWire({ version: 3 })] });
    const projected = toReport(wire, new Set([3]));
    expect(projected.orderId).toBe('ord-1');
    expect(projected.revisions).toHaveLength(1);
    expect(projected.addenda[0]?.overdue).toBe(false);
    expect(projected.addenda[1]?.overdue).toBe(true);
  });
});
