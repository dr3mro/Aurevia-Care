/**
 * View and command types for chart document associations and quarantine
 * artifacts (CLN-07, ARC-06, WEB-09).
 *
 * Association types mirror the real backend model (DocumentAssoc/View). Artifact
 * types mirror the ARC-06 quarantine contract. The OpenAPI schemas for these
 * routes are synthetic (unknown-keyed), so normalizers in domain.ts accept
 * unknown values and produce these typed shapes defensively.
 */

/** Supported clinical subjects a document may be linked to (CLN-07). */
export const DOCUMENT_SUBJECT_TYPES = ['chart', 'order', 'result'] as const;

/** One linkable clinical subject kind. */
export type DocumentSubjectType = (typeof DOCUMENT_SUBJECT_TYPES)[number];

/** Supported original media types accepted by the document boundary. */
export const DOCUMENT_MEDIA_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

/** One accepted original media type. */
export type DocumentMediaType = (typeof DOCUMENT_MEDIA_TYPES)[number];

/** Lifecycle status of a linked document association. */
export type AssociationStatus = 'active' | 'voided';

/** One append-only association history event. */
export interface AssociationEvent {
  readonly id: string;
  readonly associationId: string;
  readonly action: string;
  readonly reason: string | null;
  readonly actor: string;
  readonly occurredAt: string;
}

/** One linked document association (original bytes metadata). */
export interface DocumentAssociation {
  readonly id: string;
  readonly version: number;
  readonly subjectType: DocumentSubjectType;
  readonly subjectId: string;
  readonly fileName: string;
  readonly mediaType: DocumentMediaType;
  readonly byteSize: number;
  readonly sha256: string;
  readonly rotationDegrees: number;
  readonly status: AssociationStatus;
  readonly voidReason: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly voidedAt: string | null;
}

/** An association together with its append-only history. */
export interface DocumentAssociationView {
  readonly association: DocumentAssociation;
  readonly history: readonly AssociationEvent[];
}

/** Independent scanner verdict for a quarantined artifact (ARC-06). */
export const SCAN_VERDICTS = ['pending', 'clean', 'failed'] as const;

/** One scan verdict. */
export type ScanVerdict = (typeof SCAN_VERDICTS)[number];

/** Quarantine lifecycle state for an artifact (ARC-06). */
export const ARTIFACT_STATES = [
  'quarantined',
  'clean',
  'failed',
  'completed',
  'removed',
] as const;

/** One artifact lifecycle state. */
export type ArtifactState = (typeof ARTIFACT_STATES)[number];

/** Current projection of one quarantined artifact. */
export interface Artifact {
  readonly organizationId: string;
  readonly id: string;
  readonly version: number;
  readonly uploaderSubject: string;
  readonly contextId: string;
  readonly patientId: string;
  readonly fileName: string;
  readonly fileType: DocumentMediaType;
  readonly sizeBytes: number;
  readonly checksum: string;
  readonly objectKey: string;
  readonly objectVersion: number;
  readonly verdict: ScanVerdict;
  readonly state: ArtifactState;
  readonly createdAt: string;
}

/** One append-only artifact fact. */
export interface ArtifactEvent {
  readonly id: string;
  readonly organizationId: string;
  readonly resourceId: string;
  readonly eventType: string;
  readonly actorSubject: string | null;
  readonly outcome: string;
  readonly detail: string;
  readonly occurredAt: string;
}

/** An artifact together with its fact trail. */
export interface ArtifactView {
  readonly artifact: Artifact;
  readonly events: readonly ArtifactEvent[];
}

/** Command to link/upload an original to a clinical subject. */
export interface LinkDocumentCommand {
  readonly subjectType: DocumentSubjectType;
  readonly subjectId: string;
  readonly fileName: string;
  readonly mediaType: DocumentMediaType;
  readonly contentBase64: string;
  readonly rotationDegrees: number;
}

/** Command to void an association with a reason and version precondition. */
export interface VoidAssociationCommand {
  readonly id: string;
  readonly version: number;
  readonly reason: string;
}

/** Local preview state for a fetched original (object URL owned by the panel). */
export interface PreviewState {
  readonly associationId: string;
  readonly objectUrl: string;
  readonly mediaType: DocumentMediaType;
}
