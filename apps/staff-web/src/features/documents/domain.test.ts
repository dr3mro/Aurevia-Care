import { describe, expect, it } from 'vitest';
import {
  acceptedFileTypes,
  canPreviewArtifact,
  canPreviewAssociation,
  isArtifactState,
  isDocumentMediaType,
  isDocumentSubjectType,
  isScanVerdict,
  isVoidReasonValid,
  normalizeRotation,
  readFileAsBase64,
  rotateClockwise,
  toArtifact,
  toArtifactEvent,
  toArtifactView,
  toAssociationEvent,
  toDocumentAssociation,
  toDocumentAssociationView,
  validateUploadFile,
} from './domain';

describe('document domain', () => {
  it('recognizes supported subject types', () => {
    expect(isDocumentSubjectType('chart')).toBe(true);
    expect(isDocumentSubjectType('order')).toBe(true);
    expect(isDocumentSubjectType('result')).toBe(true);
    expect(isDocumentSubjectType('other')).toBe(false);
    expect(isDocumentSubjectType(null)).toBe(false);
  });

  it('recognizes supported media types', () => {
    expect(isDocumentMediaType('application/pdf')).toBe(true);
    expect(isDocumentMediaType('image/jpeg')).toBe(true);
    expect(isDocumentMediaType('image/png')).toBe(true);
    expect(isDocumentMediaType('image/gif')).toBe(false);
    expect(isDocumentMediaType(1)).toBe(false);
  });

  it('recognizes scan verdicts and artifact states', () => {
    expect(isScanVerdict('pending')).toBe(true);
    expect(isScanVerdict('clean')).toBe(true);
    expect(isScanVerdict('failed')).toBe(true);
    expect(isScanVerdict('nope')).toBe(false);
    expect(isArtifactState('quarantined')).toBe(true);
    expect(isArtifactState('clean')).toBe(true);
    expect(isArtifactState('failed')).toBe(true);
    expect(isArtifactState('completed')).toBe(true);
    expect(isArtifactState('removed')).toBe(true);
    expect(isArtifactState('other')).toBe(false);
  });

  it('normalizes rotation to allowed quarter turns', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(180)).toBe(180);
    expect(normalizeRotation(270)).toBe(270);
    expect(normalizeRotation(45)).toBe(0);
    expect(normalizeRotation(undefined)).toBe(0);
  });

  it('rotates clockwise as display-only metadata', () => {
    expect(rotateClockwise(0)).toBe(90);
    expect(rotateClockwise(90)).toBe(180);
    expect(rotateClockwise(180)).toBe(270);
    expect(rotateClockwise(270)).toBe(0);
  });

  it('validates void reason', () => {
    expect(isVoidReasonValid('entered in error')).toBe(true);
    expect(isVoidReasonValid('   ')).toBe(false);
    expect(isVoidReasonValid('')).toBe(false);
    expect(isVoidReasonValid('a'.repeat(201))).toBe(false);
    expect(isVoidReasonValid('a'.repeat(200))).toBe(true);
  });

  it('allows artifact preview only when completed and clean', () => {
    expect(canPreviewArtifact({ state: 'completed', verdict: 'clean' })).toBe(true);
    expect(canPreviewArtifact({ state: 'completed', verdict: 'pending' })).toBe(false);
    expect(canPreviewArtifact({ state: 'completed', verdict: 'failed' })).toBe(false);
    expect(canPreviewArtifact({ state: 'quarantined', verdict: 'clean' })).toBe(false);
    expect(canPreviewArtifact({ state: 'quarantined', verdict: 'pending' })).toBe(false);
    expect(canPreviewArtifact({ state: 'clean', verdict: 'clean' })).toBe(false);
    expect(canPreviewArtifact({ state: 'failed', verdict: 'failed' })).toBe(false);
    expect(canPreviewArtifact({ state: 'removed', verdict: 'clean' })).toBe(false);
  });

  it('blocks preview for voided associations but allows active ones', () => {
    expect(canPreviewAssociation({ status: 'active' })).toBe(true);
    expect(canPreviewAssociation({ status: 'voided' })).toBe(false);
  });

  it('validates upload files by type and size', () => {
    expect(validateUploadFile({ type: 'application/pdf', size: 10 })).toBeUndefined();
    expect(validateUploadFile({ type: 'image/jpeg', size: 10 })).toBeUndefined();
    expect(validateUploadFile({ type: 'image/png', size: 10 })).toBeUndefined();
    expect(validateUploadFile({ type: 'image/gif', size: 10 })).toBe('unsupported-type');
    expect(validateUploadFile({ type: 'application/pdf', size: 0 })).toBe('empty');
    expect(validateUploadFile({ type: 'application/pdf', size: 1024 * 1024 + 1 })).toBe('too-large');
    expect(validateUploadFile({ type: 'application/pdf', size: 1024 * 1024 })).toBeUndefined();
  });

  it('reads a file as base64 payload', async () => {
    const file = new Blob(['hello'], { type: 'application/pdf' });
    const encoded = await readFileAsBase64(file);
    expect(encoded).toBe('aGVsbG8=');
  });

  it('rejects when file reader fails', async () => {
    const original = FileReader;
    class BrokenReader {
      onerror: null | (() => void) = null;
      onload: null | (() => void) = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.onerror?.();
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = BrokenReader;
    await expect(readFileAsBase64(new Blob(['x']))).rejects.toThrow('file-read-failed');
    (globalThis as unknown as { FileReader: unknown }).FileReader = original;
  });


  it('handles data url without comma', async () => {
    const original = FileReader;
    class PlainReader {
      onerror: null | (() => void) = null;
      onload: null | (() => void) = null;
      result: string | ArrayBuffer | null = 'abc';
      readAsDataURL() {
        this.onload?.();
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = PlainReader;
    await expect(readFileAsBase64(new Blob(['x']))).resolves.toBe('abc');
    (globalThis as unknown as { FileReader: unknown }).FileReader = original;
  });

  it('returns accepted file types string', () => {
    expect(acceptedFileTypes()).toContain('application/pdf');
    expect(acceptedFileTypes()).toContain('image/png');
  });
  it('rejects when file reader returns non-string result', async () => {
    const original = FileReader;
    class BufferReader {
      onerror: null | (() => void) = null;
      onload: null | (() => void) = null;
      result: string | ArrayBuffer | null = new ArrayBuffer(2);
      readAsDataURL() {
        this.onload?.();
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = BufferReader;
    await expect(readFileAsBase64(new Blob(['x']))).rejects.toThrow('file-read-failed');
    (globalThis as unknown as { FileReader: unknown }).FileReader = original;
  });

});

describe('document domain normalizers', () => {
  it('normalizes association events defensively', () => {
    expect(toAssociationEvent(null)).toBeUndefined();
    expect(toAssociationEvent({})).toBeUndefined();
    expect(
      toAssociationEvent({
        id: 'e1',
        associationId: 'a1',
        action: 'VOIDED',
        reason: null,
        actor: 'u1',
        occurredAt: '2026-01-01T00:00:00Z',
      }),
    ).toEqual({
      id: 'e1',
      associationId: 'a1',
      action: 'VOIDED',
      reason: null,
      actor: 'u1',
      occurredAt: '2026-01-01T00:00:00Z',
    });
    expect(
      toAssociationEvent({
        id: 'e2',
        associationId: 'a1',
        action: 'LINKED',
        reason: 'x',
        actor: 'u1',
        occurredAt: '2026-01-01T00:00:00Z',
      })?.reason,
    ).toBe('x');
  });

  it('normalizes document associations and views', () => {
    const assoc = toDocumentAssociation({
      id: 'a1',
      version: 2,
      subjectType: 'order',
      subjectId: 'o1',
      fileName: 'report.pdf',
      mediaType: 'application/pdf',
      byteSize: 10,
      sha256: 'abc',
      rotationDegrees: 90,
      status: 'voided',
      voidReason: 'mistake',
      createdBy: 'u1',
      createdAt: '2026-01-01T00:00:00Z',
      voidedAt: '2026-01-02T00:00:00Z',
    });
    expect(assoc.status).toBe('voided');
    expect(assoc.rotationDegrees).toBe(90);

    const view = toDocumentAssociationView({
      association: { id: 'a2' },
      history: [
        { id: 'e1', associationId: 'a2', action: 'LINKED', reason: null, actor: 'u1', occurredAt: 't' },
        { bad: true },
      ],
    });
    expect(view.association.id).toBe('a2');
    expect(view.association.status).toBe('active');
    expect(view.history).toHaveLength(1);

    const empty = toDocumentAssociationView(null);
    expect(empty.history).toEqual([]);
    expect(empty.association.id).toBe('');
  });

  it('normalizes artifacts and views defensively', () => {
    expect(toArtifactEvent(undefined)).toBeUndefined();
    expect(toArtifactEvent({ id: 'ev1' })).toBeUndefined();
    expect(
      toArtifactEvent({
        id: 'ev1',
        organizationId: 'org1',
        resourceId: 'art1',
        eventType: 'uploaded',
        actorSubject: null,
        outcome: 'success',
        detail: 'ok',
        occurredAt: 't',
      })?.actorSubject,
    ).toBeNull();
    expect(
      toArtifactEvent({
        id: 'ev2',
        organizationId: 'org1',
        resourceId: 'art1',
        eventType: 'scan',
        actorSubject: 'staff-1',
        outcome: 'success',
        detail: 'ok',
        occurredAt: 't',
      })?.actorSubject,
    ).toBe('staff-1');

    const artifact = toArtifact({
      id: 'art1',
      version: 3,
      state: 'completed',
      verdict: 'clean',
      fileType: 'image/png',
      fileName: 'x.png',
      sizeBytes: 5,
      checksum: 'c',
      organizationId: 'org',
      uploaderSubject: 'u',
      contextId: 'ctx',
      patientId: 'p',
      objectKey: 'k',
      objectVersion: 1,
      createdAt: 't',
    });
    expect(artifact.state).toBe('completed');
    expect(artifact.verdict).toBe('clean');

    const view = toArtifactView({
      artifact: { id: 'art2', state: 'quarantined', verdict: 'pending', fileType: 'image/jpeg' },
      events: [null, { id: 'e', organizationId: 'o', resourceId: 'r', eventType: 't', actorSubject: 'u', outcome: 'ok', detail: 'd', occurredAt: 'now' }],
    });
    expect(view.artifact.id).toBe('art2');
    expect(view.artifact.state).toBe('quarantined');
    expect(view.events).toHaveLength(1);

    const fallback = toArtifactView({});
    expect(fallback.artifact.state).toBe('quarantined');
    expect(fallback.artifact.verdict).toBe('pending');
    expect(fallback.artifact.fileType).toBe('application/pdf');

    const missing = toArtifactView(null);
    expect(missing.artifact.id).toBe('');
    expect(missing.events).toEqual([]);
  });
});
