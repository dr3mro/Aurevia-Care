import { jest } from '@jest/globals';

import { TransportError } from '../../api/transport';
import type { Transport } from '../../api/transport';

import { createPatientAccessClient, toTransportError } from './patientAccessClient';

function mockTransport(post: jest.Mock): Transport {
  return {
    get: jest.fn() as unknown as Transport['get'],
    post: post as unknown as Transport['post'],
    put: jest.fn() as unknown as Transport['put'],
  };
}

describe('createPatientAccessClient', () => {
  it('redeems an invitation with the versioned endpoint and body', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const client = createPatientAccessClient(mockTransport(post));

    await client.redeemInvitation('ABCD1234', 'facts');

    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/invitations/redeem', {
      code: 'ABCD1234',
      factDigest: 'facts',
    });
  });

  it('redeems recovery with account, code and fact digest', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const client = createPatientAccessClient(mockTransport(post));

    await client.redeemRecovery('acct-1', 'CODE1', 'facts');

    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/accounts/recovery/redeem', {
      accountId: 'acct-1',
      code: 'CODE1',
      factDigest: 'facts',
    });
  });

  it('issues reauth and returns the token', async () => {
    const post = jest.fn(async () => ({ token: 'tok-1' }));
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.issueReauth('change_contact')).resolves.toBe('tok-1');
    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/reauth?purpose=change_contact');
  });

  it('rejects a malformed reauth response', async () => {
    const post = jest.fn(async () => ({}));
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.issueReauth('change_contact')).rejects.toMatchObject({ kind: 'server' });
  });

  it('rejects an empty reauth token', async () => {
    const post = jest.fn(async () => ({ token: '' }));
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.issueReauth('change_contact')).rejects.toMatchObject({ kind: 'server' });
  });

  it('submits a sensitive change', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const client = createPatientAccessClient(mockTransport(post));

    await client.submitSensitiveChange({
      accountId: 'acct-1',
      action: 'unlink_chart',
      token: 'tok-1',
      value: 'chart-1',
    });

    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/accounts/sensitive-change', {
      accountId: 'acct-1',
      action: 'unlink_chart',
      token: 'tok-1',
      value: 'chart-1',
    });
  });

  it('rejects a null response as a server error', async () => {
    const post = jest.fn(async () => null);
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.redeemInvitation('ABCD1234', 'facts')).rejects.toMatchObject({ kind: 'server' });
  });

  it('rejects an array response as a server error', async () => {
    const post = jest.fn(async () => []);
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.redeemInvitation('ABCD1234', 'facts')).rejects.toMatchObject({ kind: 'server' });
  });

  it('opens a support case', async () => {
    const post = jest.fn(async () => ({ id: 'case-1' }));
    const client = createPatientAccessClient(mockTransport(post));

    await client.openSupportCase({
      patientId: 'pat-1',
      kind: 'accessibility',
      summary: 'Need help',
    });

    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/cases', {
      patientId: 'pat-1',
      kind: 'accessibility',
      summary: 'Need help',
    });
  });

  it('rejects non-object responses as server errors', async () => {
    const post = jest.fn(async () => 'bad');
    const client = createPatientAccessClient(mockTransport(post));

    await expect(client.redeemInvitation('ABCD1234', 'facts')).rejects.toMatchObject({ kind: 'server' });
  });
});

describe('toTransportError', () => {
  it('returns TransportError unchanged', () => {
    const error = new TransportError('conflict', { correlationId: 'c1' });
    expect(toTransportError(error)).toBe(error);
  });

  it('wraps unknown values', () => {
    expect(toTransportError(new Error('boom')).kind).toBe('server');
  });
});
