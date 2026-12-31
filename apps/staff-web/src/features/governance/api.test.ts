import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { RequestDescriptor } from '../../api/client';
import {
  asGovernanceTransportError,
  createMessagingExport,
  createStaffMessageExport,
  getMessagingRetention,
  getMessagingGovernanceAudit,
  getStaffMessageAudit,
  getStaffMessageRetention,
  grantEmergencyAccess,
  listActiveEmergencyAccess,
  listEmergencyReviewQueue,
  placeMessagingLegalHold,
  placeStaffMessageLegalHold,
  readArray,
  readString,
  releaseMessagingLegalHold,
  releaseStaffMessageLegalHold,
  requestMessagingCopy,
  reviewEmergencyAccess,
  revokeEmergencyAccess,
  searchStaffMessageGovernance,
  viewId,
} from './api';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const org = '11111111-1111-4111-8111-111111111111';

function descriptorAt(call: number): RequestDescriptor {
  const entry = sendMock.mock.calls[call];
  if (!entry) {
    throw new Error('missing call');
  }
  return entry[0];
}

describe('governance api helpers', () => {
  it('normalizes unknown failures to server TransportError', () => {
    expect(asGovernanceTransportError('boom')).toMatchObject({ kind: 'server' });
    const err = new TransportError('forbidden', { correlationId: 'c', code: 'FORBIDDEN', retryAfterSeconds: undefined });
    expect(asGovernanceTransportError(err)).toBe(err);
  });

  it('reads strings and arrays safely', () => {
    expect(readString({ a: 'x', b: 1 }, 'a')).toBe('x');
    expect(readString({ a: 1 }, 'a')).toBeUndefined();
    expect(readArray({ items: [{ id: '1' }, 'nope', null] }, 'items')).toEqual([{ id: '1' }]);
    expect(readArray({ items: 'nope' }, 'items')).toEqual([]);
  });

  it('picks a stable view id', () => {
    expect(viewId({ id: 'a' })).toBe('a');
    expect(viewId({ requestId: 'b' })).toBe('b');
    expect(viewId({ holdId: 'c' })).toBe('c');
    expect(viewId({ exportId: 'd' })).toBe('d');
    expect(viewId({ resourceId: 'e' })).toBe('e');
    expect(viewId({ conversationId: 'f' })).toBe('f');
    expect(viewId({})).toBe('');
  });
});

describe('governance api wrappers', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('lists active emergency access', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await expect(listActiveEmergencyAccess(org)).resolves.toEqual({ items: [] });
    const d = descriptorAt(0);
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/access/emergency/active');
    expect(d.headers['X-Active-Organization']).toBe(org);
  });

  it('lists emergency review queue', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await listEmergencyReviewQueue(org);
    expect(descriptorAt(0).url).toBe('/api/v1/access/emergency/review-queue');
    expect(descriptorAt(0).method).toBe('GET');
  });

  it('grants emergency access with idempotency key and body', async () => {
    sendMock.mockResolvedValueOnce({ id: 'g1' });
    await grantEmergencyAccess(org, { reason: 'break-glass', patientId: 'p1' });
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/access/emergency');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(d.body).toEqual({ reason: 'break-glass', patientId: 'p1' });
  });

  it('reviews emergency access with encoded id', async () => {
    sendMock.mockResolvedValueOnce({ id: 'r1' });
    await reviewEmergencyAccess('req/1', org, { decision: 'approved' });
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/access/emergency/req%2F1/review');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(d.body).toEqual({ decision: 'approved' });
  });

  it('revokes emergency access with encoded id', async () => {
    sendMock.mockResolvedValueOnce({ id: 'r1' });
    await revokeEmergencyAccess('req/1', org, { reason: 'done' });
    const d = descriptorAt(0);
    expect(d.url).toBe('/api/v1/access/emergency/req%2F1/revoke');
    expect(d.method).toBe('POST');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

});

describe('governance api wrappers - messaging governance', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('gets messaging retention with encoded resource id', async () => {
    sendMock.mockResolvedValueOnce({ resourceId: 'm1' });
    await getMessagingRetention('res/1', org);
    const d = descriptorAt(0);
    expect(d.method).toBe('GET');
    expect(d.url).toBe('/api/v1/messaging-governance/retention/res%2F1');
  });

  it('requests messaging copy', async () => {
    sendMock.mockResolvedValueOnce({ id: 'c1' });
    await requestMessagingCopy(org, { resourceId: 'm1' });
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/messaging-governance/copy-requests');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('places messaging legal hold', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await placeMessagingLegalHold(org, { resourceId: 'm1' });
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/legal-holds');
  });

  it('releases messaging legal hold with encoded id and reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseMessagingLegalHold('hold/1', org, { note: 'ok' }, 'case closed');
    const d = descriptorAt(0);
    expect(d.method).toBe('POST');
    expect(d.url).toBe('/api/v1/messaging-governance/legal-holds/hold%2F1/release?reason=case%20closed');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('releases messaging legal hold without reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseMessagingLegalHold('h1', org, {});
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/legal-holds/h1/release');
  });

  it('releases messaging legal hold with blank reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseMessagingLegalHold('h1', org, {}, '   ');
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/legal-holds/h1/release');
  });

  it('creates messaging export', async () => {
    sendMock.mockResolvedValueOnce({ id: 'e1' });
    await createMessagingExport(org, { resourceId: 'm1' });
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/exports');
    expect(descriptorAt(0).method).toBe('POST');
  });

  it('gets messaging governance audit trail', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getMessagingGovernanceAudit(org);
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/audit');
  });

  it('gets messaging governance audit trail with resource id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getMessagingGovernanceAudit(org, 'res/3');
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/audit?resourceId=res%2F3');
  });

  it('gets messaging governance audit trail with blank resource id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getMessagingGovernanceAudit(org, '   ');
    expect(descriptorAt(0).url).toBe('/api/v1/messaging-governance/audit');
  });

});

describe('governance api wrappers - staff message governance', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('searches staff message governance', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await searchStaffMessageGovernance(org);
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/search');
  });

  it('gets staff message audit without resource id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getStaffMessageAudit(org);
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/audit');
  });

  it('gets staff message audit with encoded resource id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getStaffMessageAudit(org, 'res/2');
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/audit?resourceId=res%2F2');
  });

  it('gets staff message audit with blank resource id', async () => {
    sendMock.mockResolvedValueOnce({ items: [] });
    await getStaffMessageAudit(org, '');
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/audit');
  });

  it('gets staff message retention with encoded id', async () => {
    sendMock.mockResolvedValueOnce({ conversationId: 'c1' });
    await getStaffMessageRetention('conv/1', org);
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/retention/conv%2F1');
  });

  it('places staff message legal hold', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await placeStaffMessageLegalHold(org, { conversationId: 'c1' });
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/legal-holds');
  });

  it('releases staff message legal hold with reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseStaffMessageLegalHold('h/2', org, {}, 'done');
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/legal-holds/h%2F2/release?reason=done');
  });

  it('releases staff message legal hold without reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseStaffMessageLegalHold('h2', org, {});
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/legal-holds/h2/release');
  });

  it('releases staff message legal hold with blank reason', async () => {
    sendMock.mockResolvedValueOnce({ id: 'h1' });
    await releaseStaffMessageLegalHold('h2', org, {}, '  ');
    expect(descriptorAt(0).url).toBe('/api/v1/staff-messages/governance/legal-holds/h2/release');
  });

  it('creates staff message export', async () => {
    sendMock.mockResolvedValueOnce({ id: 'e1' });
    await createStaffMessageExport(org, { conversationId: 'c1' });
    const d = descriptorAt(0);
    expect(d.url).toBe('/api/v1/staff-messages/governance/exports');
    expect(d.method).toBe('POST');
    expect(d.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('propagates transport errors', async () => {
    const failure = new TransportError('conflict', { correlationId: 'c', code: 'CONFLICT', retryAfterSeconds: undefined });
    sendMock.mockRejectedValueOnce(failure);
    await expect(listActiveEmergencyAccess(org)).rejects.toBe(failure);
  });
});
