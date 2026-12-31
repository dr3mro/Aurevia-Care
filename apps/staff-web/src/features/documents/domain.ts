/**
 * Pure document rules and defensive normalizers (CLN-07, ARC-06).
 *
 * The backend OpenAPI schemas for documents are synthetic (unknown-keyed), so
 * every wire value is normalized here into typed shapes. Scan/quarantine gating
 * is decided here (never by presentation): an artifact may be previewed only
 * when it is completed with a clean verdict, and an unscanned/failed/quarantined
 * artifact is never previewed.
 */

import type {
  Artifact,
  ArtifactEvent,
  ArtifactState,
  ArtifactView,
  AssociationEvent,
  AssociationStatus,
  DocumentAssociation,
  DocumentAssociationView,
  DocumentMediaType,
  DocumentSubjectType,
  ScanVerdict,
} from './types';
import {
  ARTIFACT_STATES,
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_SUBJECT_TYPES,
  SCAN_VERDICTS,
} from './types';

/** Maximum original size accepted by the backend boundary (1 MiB). */
export const MAX_ORIGINAL_BYTES = 1024 * 1024;

/** Allowed rotation values; rotation is presentation metadata only (CLN-07). */
export const ALLOWED_ROTATIONS = [0, 90, 180, 270] as const;

/** A normalized quarter-turn rotation. */
export type RotationDegrees = (typeof ALLOWED_ROTATIONS)[number];

/** File validation failure reasons shown by the panel. */
export type FileValidationError = 'unsupported-type' | 'too-large' | 'empty';

/** True when the value is a supported document subject type. */
export function isDocumentSubjectType(value: unknown): value is DocumentSubjectType {
  return typeof value === 'string' && (DOCUMENT_SUBJECT_TYPES as readonly string[]).includes(value);
}

/** True when the value is a supported original media type. */
export function isDocumentMediaType(value: unknown): value is DocumentMediaType {
  return typeof value === 'string' && (DOCUMENT_MEDIA_TYPES as readonly string[]).includes(value);
}

/** True when the value is a known scan verdict. */
export function isScanVerdict(value: unknown): value is ScanVerdict {
  return typeof value === 'string' && (SCAN_VERDICTS as readonly string[]).includes(value);
}

/** True when the value is a known artifact lifecycle state. */
export function isArtifactState(value: unknown): value is ArtifactState {
  return typeof value === 'string' && (ARTIFACT_STATES as readonly string[]).includes(value);
}

/**
 * Normalize a rotation to an allowed quarter turn. Unknown values fall back to 0
 * so display never applies an arbitrary transform.
 */
export function normalizeRotation(value: unknown): RotationDegrees {
  if (value === 0 || value === 90 || value === 180 || value === 270) {
    return value;
  }
  return 0;
}

/** Return the next clockwise quarter turn, wrapping at 360 (display-only). */
export function rotateClockwise(current: RotationDegrees): RotationDegrees {
  const next = (current + 90) % 360;
  return normalizeRotation(next);
}

/**
 * Validate a void reason. A reason is required (CLN-07) and bounded to 200
 * characters, matching the backend boundary.
 */
export function isVoidReasonValid(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200;
}

/**
 * True only when a quarantined artifact may be previewed/downloaded. A file
 * without a clean verdict is never previewed (ARC-06).
 */
export function canPreviewArtifact(artifact: Pick<Artifact, 'state' | 'verdict'>): boolean {
  return artifact.state === 'completed' && artifact.verdict === 'clean';
}

/**
 * True when a linked association may be previewed. Voided associations keep
 * history but are not active content.
 */
export function canPreviewAssociation(
  association: Pick<DocumentAssociation, 'status'>,
): boolean {
  return association.status === 'active';
}

/**
 * Validate a selected file before upload. Returns an error key, or undefined
 * when the file is acceptable.
 */
export function validateUploadFile(file: { type: string; size: number }): FileValidationError | undefined {
  if (!isDocumentMediaType(file.type)) {
    return 'unsupported-type';
  }
  if (file.size <= 0) {
    return 'empty';
  }
  if (file.size > MAX_ORIGINAL_BYTES) {
    return 'too-large';
  }
  return undefined;
}

/**
 * Read a browser File as a base64 payload (no data: prefix). Used for the
 * association link command which carries the original bytes as base64.
 */
export function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('file-read-failed'));
    };
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('file-read-failed'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/** Map a media type to the file-picker accept string. */
export function acceptedFileTypes(): string {
  return DOCUMENT_MEDIA_TYPES.join(',');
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

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return asString(value);
}

function readSubjectType(value: unknown): DocumentSubjectType {
  return isDocumentSubjectType(value) ? value : 'chart';
}

function readMediaType(value: unknown): DocumentMediaType {
  return isDocumentMediaType(value) ? value : 'application/pdf';
}

function readStatus(value: unknown): AssociationStatus {
  return value === 'voided' ? 'voided' : 'active';
}

function readVerdict(value: unknown): ScanVerdict {
  return isScanVerdict(value) ? value : 'pending';
}

function readArtifactState(value: unknown): ArtifactState {
  return isArtifactState(value) ? value : 'quarantined';
}

/** Normalize an unknown association history event. */
export function toAssociationEvent(value: unknown): AssociationEvent | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const id = asString(record.id);
  const associationId = asString(record.associationId);
  const action = asString(record.action);
  const actor = asString(record.actor);
  const occurredAt = asString(record.occurredAt);
  if (
    id === undefined ||
    associationId === undefined ||
    action === undefined ||
    actor === undefined ||
    occurredAt === undefined
  ) {
    return undefined;
  }
  return {
    id,
    associationId,
    action,
    reason: asNullableString(record.reason) ?? null,
    actor,
    occurredAt,
  };
}

/** Normalize an unknown association payload. */
export function toDocumentAssociation(value: unknown): DocumentAssociation {
  const record = asRecord(value) ?? {};
  return {
    id: asString(record.id) ?? '',
    version: asNumber(record.version) ?? 0,
    subjectType: readSubjectType(record.subjectType),
    subjectId: asString(record.subjectId) ?? '',
    fileName: asString(record.fileName) ?? '',
    mediaType: readMediaType(record.mediaType),
    byteSize: asNumber(record.byteSize) ?? 0,
    sha256: asString(record.sha256) ?? '',
    rotationDegrees: normalizeRotation(asNumber(record.rotationDegrees)),
    status: readStatus(record.status),
    voidReason: asNullableString(record.voidReason) ?? null,
    createdBy: asString(record.createdBy) ?? '',
    createdAt: asString(record.createdAt) ?? '',
    voidedAt: asNullableString(record.voidedAt) ?? null,
  };
}

/** Normalize an unknown association view (association + history). */
export function toDocumentAssociationView(value: unknown): DocumentAssociationView {
  const record = asRecord(value) ?? {};
  const rawHistory = record.history;
  const history: AssociationEvent[] = [];
  if (Array.isArray(rawHistory)) {
    for (const item of rawHistory) {
      const event = toAssociationEvent(item);
      if (event) {
        history.push(event);
      }
    }
  }
  return {
    association: toDocumentAssociation(record.association),
    history,
  };
}

/** Normalize an unknown artifact fact. */
export function toArtifactEvent(value: unknown): ArtifactEvent | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const id = asString(record.id);
  const organizationId = asString(record.organizationId);
  const resourceId = asString(record.resourceId);
  const eventType = asString(record.eventType);
  const outcome = asString(record.outcome);
  const detail = asString(record.detail);
  const occurredAt = asString(record.occurredAt);
  if (
    id === undefined ||
    organizationId === undefined ||
    resourceId === undefined ||
    eventType === undefined ||
    outcome === undefined ||
    detail === undefined ||
    occurredAt === undefined
  ) {
    return undefined;
  }
  const actorSubject = asNullableString(record.actorSubject);
  return {
    id,
    organizationId,
    resourceId,
    eventType,
    actorSubject: actorSubject ?? null,
    outcome,
    detail,
    occurredAt,
  };
}

/** Normalize an unknown artifact projection. */
function str(record: Record<string, unknown>, key: string): string {
  return asString(record[key]) ?? '';
}

function num(record: Record<string, unknown>, key: string): number {
  return asNumber(record[key]) ?? 0;
}

/** Normalize an unknown artifact projection. */
export function toArtifact(value: unknown): Artifact {
  const record = asRecord(value) ?? {};
  return {
    organizationId: str(record, 'organizationId'),
    id: str(record, 'id'),
    version: num(record, 'version'),
    uploaderSubject: str(record, 'uploaderSubject'),
    contextId: str(record, 'contextId'),
    patientId: str(record, 'patientId'),
    fileName: str(record, 'fileName'),
    fileType: readMediaType(record.fileType),
    sizeBytes: num(record, 'sizeBytes'),
    checksum: str(record, 'checksum'),
    objectKey: str(record, 'objectKey'),
    objectVersion: num(record, 'objectVersion'),
    verdict: readVerdict(record.verdict),
    state: readArtifactState(record.state),
    createdAt: str(record, 'createdAt'),
  };
}

/** Normalize an unknown artifact view (artifact + events). */
export function toArtifactView(value: unknown): ArtifactView {
  const record = asRecord(value) ?? {};
  const rawEvents = record.events;
  const events: ArtifactEvent[] = [];
  if (Array.isArray(rawEvents)) {
    for (const item of rawEvents) {
      const event = toArtifactEvent(item);
      if (event) {
        events.push(event);
      }
    }
  }
  return {
    artifact: toArtifact(record.artifact),
    events,
  };
}
