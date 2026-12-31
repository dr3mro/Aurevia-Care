/**
 * Real-API client for chart document associations and quarantine artifacts
 * (CLN-07, ARC-06, ARC-03).
 *
 * Every descriptor carries the active organization through the shared request
 * builder. Mutations carry an idempotency key and, where required, the version
 * precondition. Response bodies are normalized defensively because the generated
 * OpenAPI schemas for these routes are synthetic. Response text is never copied
 * into errors or logs.
 */

import { buildRequestDescriptor } from '../../api/client';
import type { RequestMeta } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type {
  ArtifactView,
  DocumentAssociation,
  DocumentAssociationView,
  LinkDocumentCommand,
  VoidAssociationCommand,
} from './types';
import { toArtifact, toArtifactView, toDocumentAssociation, toDocumentAssociationView } from './domain';

/** Bounded timeout for a binary content fetch (milliseconds). */
const CONTENT_TIMEOUT_MS = 15_000;

/** Build a descriptor for a concrete versioned path. */
function descriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
) {
  return { ...buildRequestDescriptor(method, '/api/v1/documents/associations', meta, body), url: path };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Read a machine-readable error code without exposing response body text. */
async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const body = asRecord(await response.json());
    const code = body?.code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

function kindForStatus(status: number): TransportError['kind'] {
  switch (status) {
    case 401:
      return 'session-expired';
    case 403:
      return 'forbidden';
    case 404:
      return 'not-found';
    case 409:
    case 412:
      return 'conflict';
    case 422:
      return 'invalid';
    case 428:
      return 'precondition-required';
    case 429:
      return 'rate-limited';
    default:
      return 'server';
  }
}

function retryAfterSeconds(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : undefined;
}

/**
 * Map a non-ok response to a typed TransportError, preserving only diagnostic
 * metadata (correlation id, code, retry hint). Response body text is never used.
 */
export async function toContentError(
  response: Response,
  correlationId: string,
): Promise<TransportError> {
  const responseCorrelationId = response.headers.get('X-Correlation-Id') ?? correlationId;
  const code = await readErrorCode(response);
  const retryAfter =
    response.status === 429 ? retryAfterSeconds(response.headers.get('Retry-After')) : undefined;
  return new TransportError(kindForStatus(response.status), {
    correlationId: responseCorrelationId,
    code,
    retryAfterSeconds: retryAfter,
  });
}

/** Link/upload an original document to a clinical subject (CLN-07). */
export async function linkAssociation(
  command: LinkDocumentCommand,
  organizationId: string,
  idempotencyKey: string,
): Promise<DocumentAssociation> {
  const raw = await send(
    descriptor(
      'POST',
      '/api/v1/documents/associations',
      { activeOrganization: organizationId, idempotencyKey },
      {
        subjectType: command.subjectType,
        subjectId: command.subjectId,
        fileName: command.fileName,
        mediaType: command.mediaType,
        contentBase64: command.contentBase64,
        rotationDegrees: command.rotationDegrees,
      },
    ),
  );
  return toDocumentAssociation(raw);
}

/** Read one association and its append-only history. */
export async function getAssociation(
  id: string,
  organizationId: string,
): Promise<DocumentAssociationView> {
  const raw = await send(
    descriptor('GET', `/api/v1/documents/associations/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
  return toDocumentAssociationView(raw);
}

/** Void an association with a reason and version precondition (CLN-07). */
export async function voidAssociation(
  command: VoidAssociationCommand,
  organizationId: string,
  idempotencyKey: string,
): Promise<DocumentAssociation> {
  const raw = await send(
    descriptor(
      'POST',
      `/api/v1/documents/associations/${encodeURIComponent(command.id)}/void`,
      { activeOrganization: organizationId, idempotencyKey, ifMatch: command.version },
      { reason: command.reason },
    ),
  );
  return toDocumentAssociation(raw);
}

/**
 * Fetch an association's original bytes as a Blob. Uses credentialed fetch
 * directly because the transport JSON-parses responses; the content endpoint
 * returns application/octet-stream. No response body text is surfaced on error.
 */
function timeoutError(correlationId: string): TransportError {
  return new TransportError('timeout', { correlationId, code: undefined, retryAfterSeconds: undefined });
}

function offlineError(correlationId: string): TransportError {
  return new TransportError('offline', { correlationId, code: undefined, retryAfterSeconds: undefined });
}

/**
 * Fetch an association's original bytes as a Blob. Uses credentialed fetch
 * directly because the transport JSON-parses responses; the content endpoint
 * returns application/octet-stream. No response body text is surfaced on error.
 */
export async function fetchAssociationContent(
  id: string,
  organizationId: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<Blob> {
  const timeoutMs = options?.timeoutMs ?? CONTENT_TIMEOUT_MS;
  const correlationId = crypto.randomUUID();
  const controller = new AbortController();
  const relay = (): void => {
    controller.abort();
  };
  const signal = options?.signal;
  signal?.addEventListener('abort', relay, { once: true });
  if (signal?.aborted === true) {
    throw timeoutError(correlationId);
  }
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(`/api/v1/documents/associations/${encodeURIComponent(id)}/content`, {
      method: 'GET',
      credentials: 'include',
      headers: { 'X-Active-Organization': organizationId, 'X-Correlation-Id': correlationId },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw await toContentError(response, correlationId);
    }
    return await response.blob();
  } catch (error) {
    if (controller.signal.aborted) {
      throw timeoutError(correlationId);
    }
    if (error instanceof TransportError) {
      throw error;
    }
    throw offlineError(correlationId);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}

/** Upload a payload into private quarantine (ARC-06). */
export async function uploadArtifact(
  command: {
    contextId: string;
    fileName: string;
    contentType: string;
    magicHex: string;
    sizeBytes: number;
    checksum: string;
  },
  organizationId: string,
  idempotencyKey: string,
): Promise<ArtifactView['artifact']> {
  const raw = await send(
    descriptor(
      'POST',
      '/api/v1/documents/artifacts',
      { activeOrganization: organizationId, idempotencyKey },
      { ...command },
    ),
  );
  // The upload response is an Artifact projection.
  return toArtifact(raw);
}

/** Read one artifact and its fact trail. */
export async function getArtifact(id: string, organizationId: string): Promise<ArtifactView> {
  const raw = await send(
    descriptor('GET', `/api/v1/documents/artifacts/${encodeURIComponent(id)}`, {
      activeOrganization: organizationId,
    }),
  );
  return toArtifactView(raw);
}

/** Record an independent scan verdict for a quarantined artifact. */
export async function scanArtifact(
  command: { id: string; version: number; verdict: 'clean' | 'failed'; detail: string },
  organizationId: string,
  idempotencyKey: string,
): Promise<ArtifactView['artifact']> {
  const raw = await send(
    descriptor(
      'POST',
      `/api/v1/documents/artifacts/${encodeURIComponent(command.id)}/scan`,
      { activeOrganization: organizationId, idempotencyKey, ifMatch: command.version },
      { verdict: command.verdict, detail: command.detail },
    ),
  );
  return toArtifact(raw);
}

/** Complete a clean, object-verified artifact. */
export async function completeArtifact(
  command: { id: string; version: number; note: string },
  organizationId: string,
  idempotencyKey: string,
): Promise<ArtifactView['artifact']> {
  const raw = await send(
    descriptor(
      'POST',
      `/api/v1/documents/artifacts/${encodeURIComponent(command.id)}/complete`,
      { activeOrganization: organizationId, idempotencyKey, ifMatch: command.version },
      { note: command.note },
    ),
  );
  return toArtifact(raw);
}

/** Normalize an unknown rejection to a TransportError for the panel. */
export function asDocumentError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

/** Expose record/string/number readers for focused tests. */
export const _test = {
  asRecord,
  asString,
  asNumber,
  readErrorCode,
  kindForStatus,
  retryAfterSeconds,
};
