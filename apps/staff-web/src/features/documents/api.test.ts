import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransportError } from '../../api/transport';
import {
  asDocumentError,
  completeArtifact,
  fetchAssociationContent,
  getArtifact,
  getAssociation,
  linkAssociation,
  scanArtifact,
  toContentError,
  uploadArtifact,
  voidAssociation,
  _test,
} from './api';

const ORG = 'org-1';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function blobResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/octet-stream', ...headers } });
}

describe('documents api', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'corr-1' });
    document.cookie = 'XSRF-TOKEN=test-token';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('links an association with idempotency and tenant header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ id: 'a1', version: 1, status: 'active', subjectType: 'chart', subjectId: 'c1', fileName: 'f.pdf', mediaType: 'application/pdf', byteSize: 1, sha256: 's', rotationDegrees: 0, voidReason: null, createdBy: 'u', createdAt: 't', voidedAt: null }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await linkAssociation(
      { subjectType: 'chart', subjectId: 'c1', fileName: 'f.pdf', mediaType: 'application/pdf', contentBase64: 'Zm9v', rotationDegrees: 0 },
      ORG,
      'idem-1',
    );
    expect(result.id).toBe('a1');
    const call = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('/api/v1/documents/associations');
    const headers = (call[1].headers ?? {}) as Record<string, string>;
    expect(headers['X-Active-Organization']).toBe(ORG);
    expect(headers['Idempotency-Key']).toBe('idem-1');
    expect(headers['X-XSRF-TOKEN']).toBe('test-token');
  });

  it('gets an association view', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ association: { id: 'a1', version: 1, status: 'active', subjectType: 'order', subjectId: 'o1', fileName: 'x.png', mediaType: 'image/png', byteSize: 2, sha256: 'h', rotationDegrees: 0, voidReason: null, createdBy: 'u', createdAt: 't', voidedAt: null }, history: [] }),
      ),
    );
    const view = await getAssociation('a1', ORG);
    expect(view.association.id).toBe('a1');
    expect(view.history).toEqual([]);
  });

  it('voids an association with If-Match and refetchable result', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ id: 'a1', version: 2, status: 'voided', subjectType: 'result', subjectId: 'r1', fileName: 'x.pdf', mediaType: 'application/pdf', byteSize: 1, sha256: 's', rotationDegrees: 0, voidReason: 'mistake', createdBy: 'u', createdAt: 't', voidedAt: 't2' }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await voidAssociation({ id: 'a1', version: 1, reason: 'mistake' }, ORG, 'idem-v');
    expect(result.status).toBe('voided');
    expect(result.voidReason).toBe('mistake');
    const call = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('/api/v1/documents/associations/a1/void');
    const headers = (call[1].headers ?? {}) as Record<string, string>;
    expect(headers['If-Match']).toBe('1');
    expect(headers['Idempotency-Key']).toBe('idem-v');
    expect(call[1].body).toBe(JSON.stringify({ reason: 'mistake' }));
  });

});

describe('documents api content', () => {
  it('fetches association content as blob', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(blobResponse('PDFBYTES')));
    const blob = await fetchAssociationContent('a1', ORG);
    expect(blob.size).toBe('PDFBYTES'.length);
    expect(blob.type).toBe('application/octet-stream');
  });

});

describe('documents api content errors', () => {
  it('maps content 404 to not-found TransportError without leaking body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret', { status: 404, headers: { 'X-Correlation-Id': 'c1' } })));
    await expect(fetchAssociationContent('missing', ORG)).rejects.toMatchObject({
      name: 'TransportError',
      kind: 'not-found',
      correlationId: 'c1',
    });
  });

  it('maps content 403 to forbidden', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 403 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('maps content 401 to session-expired', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'session-expired' });
  });

  it('maps content 409/412 to conflict', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 409 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'conflict' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 412 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'conflict' });
  });

  it('maps content 422 to invalid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 422 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('maps content 428 and 429 and 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 428 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'precondition-required' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'Retry-After': '5' } })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'rate-limited', retryAfterSeconds: 5 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'server' });
  });

  it('maps content network failure to offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network down')));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'offline' });
  });

  it('maps aborted content fetch to timeout', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(blobResponse('x')));
    await expect(fetchAssociationContent('a1', ORG, { signal: controller.signal })).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('maps content abort from timeout to timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = init.signal;
        if (signal === null || signal === undefined) {
          reject(new Error('missing signal'));
          return;
        }
        signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }));
    await expect(fetchAssociationContent('a1', ORG, { timeoutMs: 1 })).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('aborts when caller signal aborts mid-flight', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = init.signal;
        if (signal === null || signal === undefined) {
          reject(new Error('missing signal'));
          return;
        }
        signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
        controller.abort();
      });
    }));
    await expect(fetchAssociationContent('a1', ORG, { signal: controller.signal })).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('maps content error with non-string code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 123 }), { status: 500, headers: { 'X-Correlation-Id': 'c3' } })));
    await expect(fetchAssociationContent('a1', ORG)).rejects.toMatchObject({ kind: 'server', code: undefined, correlationId: 'c3' });
  });

});

describe('documents api errors and artifacts', () => {
  it('normalizes unknown errors', () => {
    expect(asDocumentError(new Error('boom')).kind).toBe('server');
    const err = new TransportError('forbidden', { correlationId: 'c', code: undefined, retryAfterSeconds: undefined });
    expect(asDocumentError(err)).toBe(err);
  });

  it('maps toContentError code/retry header', async () => {
    const err = await toContentError(new Response(JSON.stringify({ code: 'X' }), { status: 429, headers: { 'Retry-After': '3', 'X-Correlation-Id': 'c2' } }), 'fallback');
    expect(err.kind).toBe('rate-limited');
    expect(err.code).toBe('X');
    expect(err.retryAfterSeconds).toBe(3);
    expect(err.correlationId).toBe('c2');
  });

  it('toContentError handles bad json body and bad retry-after', async () => {
    const err = await toContentError(new Response('not json', { status: 500 }), 'corr');
    expect(err.kind).toBe('server');
    expect(err.code).toBeUndefined();
    const err2 = await toContentError(new Response('', { status: 429, headers: { 'Retry-After': 'later' } }), 'corr');
    expect(err2.retryAfterSeconds).toBeUndefined();
  });

  it('uploads and loads and scans and completes artifact', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 'art1', version: 1, state: 'quarantined', verdict: 'pending', fileType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 1, checksum: 'c', organizationId: 'org', uploaderSubject: 'u', contextId: 'ctx', patientId: 'p', objectKey: 'k', objectVersion: 0, createdAt: 't' }))
      .mockResolvedValueOnce(jsonResponse({ artifact: { id: 'art1', version: 1, state: 'quarantined', verdict: 'pending', fileType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 1, checksum: 'c', organizationId: 'org', uploaderSubject: 'u', contextId: 'ctx', patientId: 'p', objectKey: 'k', objectVersion: 0, createdAt: 't' }, events: [] }))
      .mockResolvedValueOnce(jsonResponse({ id: 'art1', version: 2, state: 'clean', verdict: 'clean', fileType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 1, checksum: 'c', organizationId: 'org', uploaderSubject: 'u', contextId: 'ctx', patientId: 'p', objectKey: 'k', objectVersion: 1, createdAt: 't' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'art1', version: 3, state: 'completed', verdict: 'clean', fileType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 1, checksum: 'c', organizationId: 'org', uploaderSubject: 'u', contextId: 'ctx', patientId: 'p', objectKey: 'k', objectVersion: 1, createdAt: 't' }));
    vi.stubGlobal('fetch', fetchMock);

    const uploaded = await uploadArtifact({ contextId: 'ctx', fileName: 'a.pdf', contentType: 'application/pdf', magicHex: '25504446', sizeBytes: 1, checksum: 'c' }, ORG, 'i1');
    expect(uploaded.state).toBe('quarantined');

    const view = await getArtifact('art1', ORG);
    expect(view.artifact.id).toBe('art1');

    const scanned = await scanArtifact({ id: 'art1', version: 1, verdict: 'clean', detail: 'ok' }, ORG, 'i2');
    expect(scanned.verdict).toBe('clean');

    const completed = await completeArtifact({ id: 'art1', version: 2, note: 'done' }, ORG, 'i3');
    expect(completed.state).toBe('completed');
  });

  it('helper guards work', () => {
    expect(_test.asRecord(null)).toBeUndefined();
    expect(_test.asRecord({ a: 1 })).toEqual({ a: 1 });
    expect(_test.asString('x')).toBe('x');
    expect(_test.asString(1)).toBeUndefined();
    expect(_test.asNumber(2)).toBe(2);
    expect(_test.asNumber(NaN)).toBeUndefined();
    expect(_test.kindForStatus(401)).toBe('session-expired');
    expect(_test.kindForStatus(403)).toBe('forbidden');
    expect(_test.kindForStatus(404)).toBe('not-found');
    expect(_test.kindForStatus(409)).toBe('conflict');
    expect(_test.kindForStatus(412)).toBe('conflict');
    expect(_test.kindForStatus(422)).toBe('invalid');
    expect(_test.kindForStatus(428)).toBe('precondition-required');
    expect(_test.kindForStatus(429)).toBe('rate-limited');
    expect(_test.kindForStatus(503)).toBe('server');
    expect(_test.retryAfterSeconds(null)).toBeUndefined();
    expect(_test.retryAfterSeconds('9')).toBe(9);
    expect(_test.retryAfterSeconds('x')).toBeUndefined();
  });
});
