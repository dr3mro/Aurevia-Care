import { useEffect, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { MixedScriptText } from '../../components/MixedScriptText';
import {
  ConflictState,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateViews';
import { TransportError } from '../../api/transport';
import type { TransportErrorKind } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useBreakpoint } from '../../theme/useBreakpoint';
import {
  asDocumentError,
  fetchAssociationContent,
  getArtifact,
  getAssociation,
  linkAssociation,
  voidAssociation,
} from './api';
import {
  MAX_ORIGINAL_BYTES,
  acceptedFileTypes,
  canPreviewArtifact,
  canPreviewAssociation,
  isVoidReasonValid,
  normalizeRotation,
  readFileAsBase64,
  rotateClockwise,
  validateUploadFile,
} from './domain';
import type { RotationDegrees } from './domain';
import type {
  ArtifactView,
  DocumentAssociationView,
  DocumentMediaType,
  DocumentSubjectType,
} from './types';
import { DOCUMENT_SUBJECT_TYPES } from './types';

/** Props for the chart documents workspace. */
export interface DocumentsPanelProps {
  readonly organizationId: string;
  readonly initialAssociations?: readonly DocumentAssociationView[];
  readonly initialArtifacts?: readonly ArtifactView[];
}

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface Preview {
  readonly associationId: string;
  readonly objectUrl: string;
  readonly mediaType: DocumentMediaType;
}

const SUBJECT_OPTIONS = DOCUMENT_SUBJECT_TYPES;

function fileErrorMessage(error: 'unsupported-type' | 'too-large' | 'empty' | undefined): string | undefined {
  if (error === undefined) {
    return undefined;
  }
  if (error === 'unsupported-type') {
    return 'Only PDF, JPEG, or PNG files are supported.';
  }
  if (error === 'too-large') {
    return `File is too large. Maximum size is ${String(MAX_ORIGINAL_BYTES)} bytes.`;
  }
  return 'File is empty.';
}

function kindLabel(kind: TransportErrorKind): string {
  switch (kind) {
    case 'session-expired':
      return 'Session expired. Sign in again to continue.';
    case 'forbidden':
      return 'You do not have access to this document.';
    case 'not-found':
      return 'Document not found.';
    case 'conflict':
      return 'This document changed. Compare, reload, or copy your work before retrying.';
    case 'invalid':
      return 'The request was not valid. Check the file and fields.';
    case 'precondition-required':
      return 'A version precondition is required.';
    case 'rate-limited':
      return 'Too many requests. Try again later.';
    case 'server':
      return 'The document service is unavailable.';
    case 'offline':
      return 'You are offline. Reconnect and try again.';
    case 'timeout':
      return 'The request timed out. Try again.';
    case 'csrf-missing':
      return 'A security token is missing. Reload and try again.';
  }
}

/** Render a transport error with the matching WEB-09 state view. */
function TransportState({ error, onRetry }: { readonly error: TransportError; readonly onRetry: () => void }): ReactNode {
  const label = kindLabel(error.kind);
  if (error.kind === 'forbidden') {
    return <ForbiddenState />;
  }
  if (error.kind === 'conflict') {
    return <ConflictState onReload={onRetry} onCompare={onRetry} onCopy={onRetry} />;
  }
  if (error.kind === 'not-found') {
    return (
      <div role="alert" aria-live="assertive">
        <p>{label}</p>
        <p>The document may have been concealed or does not exist.</p>
      </div>
    );
  }
  return (
    <div role="alert" aria-live="assertive">
      <p>{label}</p>
      <ErrorState correlationId={error.correlationId} onRetry={onRetry} />
    </div>
  );
}

function isBlocking(kind: TransportErrorKind): boolean {
  return kind !== 'invalid';
}

interface LinkSectionProps {
  readonly subjectType: DocumentSubjectType;
  readonly subjectId: string;
  readonly fileError: string | undefined;
  readonly linkBusy: boolean;
  readonly linkNotice: string;
  readonly onSubjectType: (value: DocumentSubjectType) => void;
  readonly onSubjectId: (value: string) => void;
  readonly onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onLink: () => void;
}

function LinkSection(props: LinkSectionProps): ReactNode {
  const { tokens } = useTheme();
  return (
    <section aria-label="Link document" style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h3>Link a document</h3>
      <label htmlFor="doc-subject-type">Subject type</label>
      <select id="doc-subject-type" className="field" value={props.subjectType}
        onChange={(event) => props.onSubjectType(event.target.value as DocumentSubjectType)}
        style={{ padding: tokens.spacing.sm, border: `1px solid ${tokens.border}` }}>
        {SUBJECT_OPTIONS.map((option) => (<option key={option} value={option}>{option}</option>))}
      </select>
      <FormField id="doc-subject-id" label="Subject id (chart, order, or result)" value={props.subjectId} onChange={props.onSubjectId} />
      <div className="stack" style={{ gap: tokens.spacing.sm }}>
        <label htmlFor="doc-file">File (PDF, JPEG, or PNG)</label>
        <input id="doc-file" type="file" accept={acceptedFileTypes()} onChange={props.onFile}
          aria-describedby={props.fileError !== undefined ? 'doc-file-error' : undefined} />
        {props.fileError !== undefined ? <p id="doc-file-error" role="alert">{props.fileError}</p> : null}
      </div>
      <div><Button onClick={props.onLink} disabled={props.linkBusy}>{props.linkBusy ? 'Linking…' : 'Upload and link'}</Button></div>
      {props.linkNotice !== '' ? <p role="status">{props.linkNotice}</p> : null}
    </section>
  );
}

interface AssociationsSectionProps {
  readonly items: readonly DocumentAssociationView[];
  readonly reasons: Record<string, string>;
  readonly voidBusyId: string | undefined;
  readonly previewBusyId: string | undefined;
  readonly activePreviewId: string | undefined;
  readonly locale: 'en' | 'ar';
  readonly onReason: (id: string, reason: string) => void;
  readonly onPreview: (item: DocumentAssociationView) => void;
  readonly onRotate: (id: string) => void;
  readonly onVoid: (item: DocumentAssociationView) => void;
}

function AssociationItem(props: {
  readonly item: DocumentAssociationView;
  readonly reason: string;
  readonly busy: boolean;
  readonly previewBusy: boolean;
  readonly activePreview: boolean;
  readonly locale: 'en' | 'ar';
  readonly onReason: (value: string) => void;
  readonly onPreview: () => void;
  readonly onRotate: () => void;
  readonly onVoid: () => void;
}): ReactNode {
  const { tokens } = useTheme();
  const doc = props.item.association;
  return (
    <li style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md, display: 'grid', gap: tokens.spacing.sm }}>
      <p><strong><MixedScriptText text={doc.fileName !== '' ? doc.fileName : doc.id} lang={props.locale} /></strong></p>
      <p>Type: {doc.mediaType}</p>
      <p>Subject: {doc.subjectType} / {doc.subjectId}</p>
      <p>Status: {doc.status === 'voided' ? 'Voided' : 'Active'}</p>
      <p>Version: {doc.version}</p>
      <p>Rotation (stored): {String(doc.rotationDegrees)}°</p>
      <p>Checksum: <span dir="ltr">{doc.sha256}</span></p>
      {doc.voidReason !== null && doc.voidReason !== '' ? <p>Void reason: <MixedScriptText text={doc.voidReason} lang={props.locale} /></p> : null}
      <div className="cluster" style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <Button variant="secondary" onClick={props.onPreview} disabled={props.busy || !canPreviewAssociation(doc)}>{props.previewBusy ? 'Loading preview…' : 'Preview'}</Button>
        <Button variant="secondary" onClick={props.onRotate} disabled={!props.activePreview}>Rotate 90°</Button>
      </div>
      <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <FormField id={`void-reason-${doc.id}`} label="Void reason" value={props.reason} onChange={props.onReason} />
        <div><Button variant="secondary" onClick={props.onVoid} disabled={props.busy || doc.status === 'voided'}>{props.busy && !props.previewBusy ? 'Voiding…' : 'Void document'}</Button></div>
      </div>
      <details>
        <summary>History ({props.item.history.length})</summary>
        {props.item.history.length === 0 ? <p>No history recorded.</p> : (
          <ul aria-label={`History for ${doc.id}`}>
            {props.item.history.map((event) => (
              <li key={event.id}>{event.action} by {event.actor} at {event.occurredAt}{event.reason !== null && event.reason !== '' ? ` — ${event.reason}` : ''}</li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

function AssociationsSection(props: AssociationsSectionProps): ReactNode {
  const { tokens } = useTheme();
  return (
    <section aria-label="Linked documents" style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h3>Linked documents</h3>
      {props.items.length === 0 ? <EmptyState /> : null}
      <ul aria-label="Document associations" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: tokens.spacing.md }}>
        {props.items.map((item) => (
          <AssociationItem key={item.association.id} item={item} reason={props.reasons[item.association.id] ?? ''}
            busy={props.voidBusyId === item.association.id || props.previewBusyId === item.association.id}
            previewBusy={props.previewBusyId === item.association.id}
            activePreview={props.activePreviewId === item.association.id}
            locale={props.locale}
            onReason={(value) => props.onReason(item.association.id, value)}
            onPreview={() => props.onPreview(item)} onRotate={() => props.onRotate(item.association.id)}
            onVoid={() => props.onVoid(item)} />
        ))}
      </ul>
    </section>
  );
}

function PreviewSection(props: { readonly preview: Preview; readonly rotation: RotationDegrees; readonly error: TransportError | undefined; readonly onRetry: () => void }): ReactNode {
  const { tokens } = useTheme();
  return (
    <section aria-label="Document preview" style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h3>Preview</h3>
      <p>Rotation is display-only; the stored original and checksum are unchanged.</p>
      <p>Rotation: {String(props.rotation)}°</p>
      {props.error !== undefined ? <TransportState error={props.error} onRetry={props.onRetry} /> : null}
      <div style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.sm, overflow: 'auto', maxInlineSize: '100%' }}>
        {props.preview.mediaType === 'application/pdf' ? (
          <iframe title="Document preview" src={props.preview.objectUrl} style={{ width: '100%', minHeight: '480px', transform: `rotate(${String(props.rotation)}deg)`, transformOrigin: 'center center' }} />
        ) : (
          <img src={props.preview.objectUrl} alt="Document preview" style={{ maxInlineSize: '100%', transform: `rotate(${String(props.rotation)}deg)`, transformOrigin: 'center center' }} />
        )}
      </div>
    </section>
  );
}

function ArtifactsSection(props: {
  readonly artifacts: readonly ArtifactView[];
  readonly artifactId: string;
  readonly busy: boolean;
  readonly locale: 'en' | 'ar';
  readonly onChange: (value: string) => void;
  readonly onLoad: () => void;
}): ReactNode {
  const { tokens } = useTheme();
  return (
    <section aria-label="Quarantined artifacts" style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h3>Quarantined artifacts</h3>
      <p>Artifacts are private until scanned. A file without a clean verdict is never previewed.</p>
      <FormField id="artifact-id" label="Artifact id" value={props.artifactId} onChange={props.onChange} />
      <div><Button variant="secondary" onClick={props.onLoad} disabled={props.busy}>{props.busy ? 'Loading artifact…' : 'Load artifact'}</Button></div>
      {props.artifacts.length === 0 ? <EmptyState /> : null}
      <ul aria-label="Artifacts" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: tokens.spacing.md }}>
        {props.artifacts.map((item) => {
          const artifact = item.artifact;
          const previewable = canPreviewArtifact(artifact);
          return (
            <li key={artifact.id} style={{ border: `1px solid ${tokens.border}`, padding: tokens.spacing.md, display: 'grid', gap: tokens.spacing.sm }}>
              <p><strong><MixedScriptText text={artifact.fileName !== '' ? artifact.fileName : artifact.id} lang={props.locale} /></strong></p>
              <p>State: {artifact.state}</p>
              <p>Scan verdict: {artifact.verdict}</p>
              <p>Type: {artifact.fileType}</p>
              <p>Version: {artifact.version}</p>
              <p>Checksum: <span dir="ltr">{artifact.checksum}</span></p>
              <p>Preview: {previewable ? 'Available (clean and completed)' : 'Blocked until scan is clean and artifact is completed'}</p>
              {!previewable ? <p role="status">Unscanned, failed, quarantined, or removed files cannot be previewed.</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PanelStatus(props: { readonly status: LoadStatus; readonly error: TransportError | undefined; readonly onRetry: () => void }): ReactNode {
  const { error } = props;
  return (
    <>
      {props.status === 'loading' ? <LoadingState /> : null}
      {error !== undefined && isBlocking(error.kind) ? <TransportState error={error} onRetry={props.onRetry} /> : null}
      {error?.kind === 'invalid' ? <div role="alert"><p>{kindLabel('invalid')}</p>{error.code !== undefined && error.code !== '' ? <p>Code: {error.code}</p> : null}</div> : null}
    </>
  );
}

/**
 * Chart documents workspace for upload/link, list, preview, rotation and void
 * (CLN-07, ARC-06, WEB-09). Keeps typed work on conflict and never previews an
 * artifact without a clean verdict.
 */
export function DocumentsPanel({ organizationId, initialAssociations = [], initialArtifacts = [] }: DocumentsPanelProps): ReactNode {
  const { tokens } = useTheme();
  const { locale } = useI18n();
  const breakpoint = useBreakpoint();
  const [associations, setAssociations] = useState<readonly DocumentAssociationView[]>(initialAssociations);
  const [artifacts, setArtifacts] = useState<readonly ArtifactView[]>(initialArtifacts);
  const [status, setStatus] = useState<LoadStatus>('ready');
  const [error, setError] = useState<TransportError | undefined>(undefined);
  const [subjectType, setSubjectType] = useState<DocumentSubjectType>('chart');
  const [subjectId, setSubjectId] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | undefined>(undefined);
  const [fileError, setFileError] = useState<string | undefined>(undefined);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkNotice, setLinkNotice] = useState('');
  const [voidReasons, setVoidReasons] = useState<Record<string, string>>({});
  const [voidBusyId, setVoidBusyId] = useState<string | undefined>(undefined);
  const [preview, setPreview] = useState<Preview | undefined>(undefined);
  const [previewBusyId, setPreviewBusyId] = useState<string | undefined>(undefined);
  const [previewError, setPreviewError] = useState<TransportError | undefined>(undefined);
  const [rotation, setRotation] = useState<RotationDegrees>(0);
  const [artifactIdInput, setArtifactIdInput] = useState('');
  const [artifactBusy, setArtifactBusy] = useState(false);

  useEffect(() => () => { if (preview !== undefined) { URL.revokeObjectURL(preview.objectUrl); } }, [preview]);

  function setReason(id: string, reason: string): void { setVoidReasons((current) => ({ ...current, [id]: reason })); }
  function replaceAssociation(next: DocumentAssociationView): void {
    setAssociations((current) => current.some((item) => item.association.id === next.association.id)
      ? current.map((item) => (item.association.id === next.association.id ? next : item))
      : [...current, next]);
  }
  function upsertArtifact(next: ArtifactView): void {
    setArtifacts((current) => current.some((item) => item.artifact.id === next.artifact.id)
      ? current.map((item) => (item.artifact.id === next.artifact.id ? next : item))
      : [...current, next]);
  }

  async function handleLink(): Promise<void> {
    setLinkNotice('');
    setError(undefined);
    if (subjectId.trim() === '') { setFileError('Subject id is required.'); return; }
    if (selectedFile === undefined) { setFileError('Select a PDF, JPEG, or PNG file.'); return; }
    const validation = validateUploadFile(selectedFile);
    if (validation !== undefined) { setFileError(fileErrorMessage(validation)); return; }
    setFileError(undefined);
    setLinkBusy(true);
    setStatus('loading');
    try {
      const contentBase64 = await readFileAsBase64(selectedFile);
      const linked = await linkAssociation({ subjectType, subjectId: subjectId.trim(), fileName: selectedFile.name, mediaType: selectedFile.type as DocumentMediaType, contentBase64, rotationDegrees: 0 }, organizationId, crypto.randomUUID());
      let notice = 'Document linked.';
      try {
        replaceAssociation(await getAssociation(linked.id, organizationId));
      } catch {
        // Keep the successful mutation result when the follow-up read fails.
        replaceAssociation({ association: linked, history: [] });
        notice = 'Document linked. History refresh failed; reload to confirm details.';
      }
      setSelectedFile(undefined);
      setLinkNotice(notice);
      setStatus('ready');
    } catch (failure) {
      setError(asDocumentError(failure));
      setStatus('error');
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleVoid(item: DocumentAssociationView): Promise<void> {
    const reason = voidReasons[item.association.id] ?? '';
    if (!isVoidReasonValid(reason)) {
      setError(new TransportError('invalid', { correlationId: undefined, code: 'REASON_REQUIRED', retryAfterSeconds: undefined }));
      setStatus('error');
      return;
    }
    setVoidBusyId(item.association.id);
    setError(undefined);
    setStatus('loading');
    try {
      const voided = await voidAssociation({ id: item.association.id, version: item.association.version, reason: reason.trim() }, organizationId, crypto.randomUUID());
      try {
        replaceAssociation(await getAssociation(item.association.id, organizationId));
      } catch {
        // Keep the successful void result when the follow-up read fails.
        replaceAssociation({ association: voided, history: item.history });
      }
      setStatus('ready');
    } catch (failure) {
      setError(asDocumentError(failure));
      setStatus('error');
    } finally {
      setVoidBusyId(undefined);
    }
  }

  async function handlePreview(item: DocumentAssociationView): Promise<void> {
    setPreviewError(undefined);
    setPreviewBusyId(item.association.id);
    try {
      const blob = await fetchAssociationContent(item.association.id, organizationId);
      if (preview !== undefined) { URL.revokeObjectURL(preview.objectUrl); }
      setPreview({ associationId: item.association.id, objectUrl: URL.createObjectURL(blob), mediaType: item.association.mediaType });
      setRotation(normalizeRotation(item.association.rotationDegrees));
    } catch (failure) {
      setPreviewError(asDocumentError(failure));
    } finally {
      setPreviewBusyId(undefined);
    }
  }

  async function handleLoadArtifact(): Promise<void> {
    const id = artifactIdInput.trim();
    if (id === '') {
      setError(new TransportError('invalid', { correlationId: undefined, code: 'INVALID_ID', retryAfterSeconds: undefined }));
      setStatus('error');
      return;
    }
    setArtifactBusy(true);
    setError(undefined);
    setStatus('loading');
    try {
      upsertArtifact(await getArtifact(id, organizationId));
      setStatus('ready');
    } catch (failure) {
      setError(asDocumentError(failure));
      setStatus('error');
    } finally {
      setArtifactBusy(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    setSelectedFile(file);
    setLinkNotice('');
    setFileError(file === undefined ? undefined : fileErrorMessage(validateUploadFile(file)));
  }

  function retry(): void { setError(undefined); setPreviewError(undefined); setStatus('ready'); }
  return (
    <section aria-label="Chart documents" className="page" data-breakpoint={breakpoint}
      style={{ display: 'grid', gap: tokens.spacing.lg, minInlineSize: 0, overflowWrap: 'anywhere' }}>
      <h2>Documents</h2>
      <p>Upload, link, preview, rotate (display-only), and void chart documents. Originals are preserved.</p>
      <PanelStatus status={status} error={error} onRetry={retry} />
      <LinkSection subjectType={subjectType} subjectId={subjectId} fileError={fileError} linkBusy={linkBusy} linkNotice={linkNotice}
        onSubjectType={setSubjectType} onSubjectId={setSubjectId} onFile={handleFileChange} onLink={() => void handleLink()} />
      <AssociationsSection items={associations} reasons={voidReasons} voidBusyId={voidBusyId} previewBusyId={previewBusyId}
        activePreviewId={preview?.associationId} locale={locale} onReason={setReason}
        onPreview={(item) => void handlePreview(item)} onRotate={() => setRotation((current) => rotateClockwise(current))}
        onVoid={(item) => void handleVoid(item)} />
      {previewError !== undefined && preview === undefined ? <TransportState error={previewError} onRetry={retry} /> : null}
      {preview !== undefined ? <PreviewSection preview={preview} rotation={rotation} error={previewError} onRetry={retry} /> : null}
      <ArtifactsSection artifacts={artifacts} artifactId={artifactIdInput} busy={artifactBusy} locale={locale}
        onChange={setArtifactIdInput} onLoad={() => void handleLoadArtifact()} />
    </section>
  );
}
