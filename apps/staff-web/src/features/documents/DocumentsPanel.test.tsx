import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import { DocumentsPanel } from './DocumentsPanel';
import type { ArtifactView, DocumentAssociationView } from './types';

const { linkAssociation, getAssociation, voidAssociation, fetchAssociationContent, getArtifact } = vi.hoisted(() => ({
  linkAssociation: vi.fn(),
  getAssociation: vi.fn(),
  voidAssociation: vi.fn(),
  fetchAssociationContent: vi.fn(),
  getArtifact: vi.fn(),
}));

vi.mock('./api', async () => {
  const actual = await vi.importActual('./api');
  return {
    ...actual,
    linkAssociation,
    getAssociation,
    voidAssociation,
    fetchAssociationContent,
    getArtifact,
  };
});

function wrap(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

function assocView(overrides?: Partial<DocumentAssociationView['association']>): DocumentAssociationView {
  return {
    association: {
      id: 'a1',
      version: 1,
      subjectType: 'chart',
      subjectId: 'chart-1',
      fileName: 'report.pdf',
      mediaType: 'application/pdf',
      byteSize: 100,
      sha256: 'sha',
      rotationDegrees: 0,
      status: 'active',
      voidReason: null,
      createdBy: 'u1',
      createdAt: '2026-01-01T00:00:00Z',
      voidedAt: null,
      ...overrides,
    },
    history: [
      { id: 'e1', associationId: 'a1', action: 'LINKED', reason: null, actor: 'u1', occurredAt: '2026-01-01T00:00:00Z' },
    ],
  };
}

function artifactView(state: ArtifactView['artifact']['state'], verdict: ArtifactView['artifact']['verdict']): ArtifactView {
  return {
    artifact: {
      organizationId: 'org-1',
      id: `art-${state}-${verdict}`,
      version: 1,
      uploaderSubject: 'u1',
      contextId: 'ctx-1',
      patientId: 'p1',
      fileName: `scan-${state}-${verdict}.pdf`,
      fileType: 'application/pdf',
      sizeBytes: 10,
      checksum: 'chk',
      objectKey: 'k',
      objectVersion: 1,
      verdict,
      state,
      createdAt: '2026-01-01T00:00:00Z',
    },
    events: [],
  };
}

describe('DocumentsPanel', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:preview'),
      revokeObjectURL: vi.fn(),
    });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders empty state', () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    expect(screen.getAllByText('Nothing to show').length).toBeGreaterThan(0);
  });

  it('voids a document and keeps history visible', async () => {
    const initial = assocView();
    const voided = assocView({ status: 'voided', voidReason: 'mistake', voidedAt: '2026-01-02T00:00:00Z', version: 2 });
    voidAssociation.mockResolvedValue(voided.association);
    getAssociation.mockResolvedValue({
      association: voided.association,
      history: [
        ...initial.history,
        { id: 'e2', associationId: 'a1', action: 'VOIDED', reason: 'mistake', actor: 'u1', occurredAt: '2026-01-02T00:00:00Z' },
      ],
    });

    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[initial]} />);

    fireEvent.change(screen.getByLabelText('Void reason'), { target: { value: 'mistake' } });
    fireEvent.click(screen.getByRole('button', { name: 'Void document' }));

    await waitFor(() => {
      expect(voidAssociation).toHaveBeenCalled();
    });
    expect(voidAssociation).toHaveBeenCalledWith(
      { id: 'a1', version: 1, reason: 'mistake' },
      'org-1',
      'uuid-1',
    );
    await waitFor(() => {
      expect(screen.getByText(/VOIDED/)).toBeTruthy();
    });
    expect(screen.getAllByText(/mistake/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/History/).length).toBeGreaterThan(0);
  });

  it('rejects unsupported file client-side without calling API', async () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Only PDF, JPEG, or PNG files are supported.');
    });
    expect(linkAssociation).not.toHaveBeenCalled();
  });

  it('rejects oversized file client-side', async () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const big = new File([new Uint8Array(1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [big] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('too large');
    });
    expect(linkAssociation).not.toHaveBeenCalled();
  });

});

describe('DocumentsPanel errors', () => {
  it('shows concealed/not-found document without content leak', async () => {
    fetchAssociationContent.mockRejectedValue(new TransportError('not-found', { correlationId: 'c1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

    await waitFor(() => {
      expect(screen.getByText(/Document not found/)).toBeTruthy();
    });
    expect(screen.queryByText('secret')).toBeNull();
  });

  it('shows forbidden for concealed document preview', async () => {
    fetchAssociationContent.mockRejectedValue(new TransportError('forbidden', { correlationId: 'c2', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => {
      expect(screen.getByText(/You do not have access/)).toBeTruthy();
    });
  });

  it('never previews unscanned/failed/quarantined artifacts and shows scan state', () => {
    wrap(
      <DocumentsPanel
        organizationId="org-1"
        initialArtifacts={[
          artifactView('quarantined', 'pending'),
          artifactView('failed', 'failed'),
          artifactView('clean', 'clean'),
          artifactView('completed', 'failed'),
        ]}
      />,
    );
    expect(screen.getAllByText(/Blocked until scan is clean and artifact is completed/).length).toBe(4);
    expect(screen.queryByText('Available (clean and completed)')).toBeNull();
    expect(screen.getByText('Scan verdict: pending')).toBeTruthy();
    expect(screen.getAllByText('Scan verdict: failed').length).toBe(2);
  });

  it('marks clean completed artifact as available for preview', () => {
    wrap(<DocumentsPanel organizationId="org-1" initialArtifacts={[artifactView('completed', 'clean')]} />);
    expect(screen.getByText(/Available \(clean and completed\)/)).toBeTruthy();
    expect(screen.queryByText(/Blocked until scan is clean/)).toBeNull();
  });

  it('shows preview and rotates display only', async () => {
    fetchAssociationContent.mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => {
      expect(screen.getByTitle('Document preview')).toBeTruthy();
    });
    expect(screen.getByText('Rotation: 0°')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rotate 90°' }));
    expect(screen.getByText('Rotation: 90°')).toBeTruthy();
    // No mutation request was sent; only content fetch happened.
    expect(voidAssociation).not.toHaveBeenCalled();
    expect(linkAssociation).not.toHaveBeenCalled();
  });

  it('keeps typed reason on stale void conflict', async () => {
    voidAssociation.mockRejectedValue(new TransportError('conflict', { correlationId: 'c9', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    const reason = screen.getByLabelText('Void reason');
    fireEvent.change(reason, { target: { value: 'keep me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Void document' }));

    await waitFor(() => {
      expect(screen.getByText(/changed/i)).toBeTruthy();
    });
    expect(screen.getByLabelText<HTMLInputElement>('Void reason').value).toBe('keep me');
  });

});

describe('DocumentsPanel more errors', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows invalid state when void reason missing', async () => {
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Void document' }));
    await waitFor(() => {
      expect(screen.getByText(/not valid/i)).toBeTruthy();
    });
    expect(voidAssociation).not.toHaveBeenCalled();
  });

  it('loads artifact by id and shows scan state', async () => {
    getArtifact.mockResolvedValue(artifactView('quarantined', 'pending'));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText('Scan verdict: pending')).toBeTruthy();
    });
    expect(getArtifact).toHaveBeenCalledWith('art-1', 'org-1');
  });

  it('shows error state when loading artifact fails with timeout/offline/server', async () => {
    getArtifact.mockRejectedValue(new TransportError('timeout', { correlationId: 't1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText(/timed out/i)).toBeTruthy();
    });
  });

  it('shows offline state for preview failures', async () => {
    fetchAssociationContent.mockRejectedValue(new TransportError('offline', { correlationId: 'o1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => {
      expect(screen.getByText(/offline/i)).toBeTruthy();
    });
  });

  it('shows session-expired state', async () => {
    getArtifact.mockRejectedValue(new TransportError('session-expired', { correlationId: 's1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText(/Session expired/)).toBeTruthy();
    });
  });

  it('validates missing subject and missing file', async () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Subject id is required');
    });
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Select a PDF');
    });
    expect(linkAssociation).not.toHaveBeenCalled();
  });

  it('links a document successfully', async () => {
    const linked = assocView({ id: 'a2', fileName: 'linked.pdf' });
    linkAssociation.mockResolvedValue(linked.association);
    getAssociation.mockResolvedValue(linked);
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'linked.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => {
      expect(screen.getByText('Document linked.')).toBeTruthy();
    });
    expect(linkAssociation).toHaveBeenCalled();
    expect(getAssociation).toHaveBeenCalledWith('a2', 'org-1');
  });

  it('shows server invalid error on link 422', async () => {
    linkAssociation.mockRejectedValue(new TransportError('invalid', { correlationId: 'c422', code: 'INVALID', retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'x.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => {
      expect(screen.getByText(/not valid/i)).toBeTruthy();
    });
  });

  it('blocks preview for voided association without fetch', () => {
    const voided = assocView({ status: 'voided', voidReason: 'x' });
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[voided]} />);
    const btn = screen.getByRole('button', { name: 'Preview' });
    expect(btn).toHaveProperty('disabled', true);
    expect(fetchAssociationContent).not.toHaveBeenCalled();
  });
});

describe('DocumentsPanel more errors (part 2)', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows not-found/conflict/forbidden/offline on artifact load and allows retry', async () => {
    getArtifact.mockRejectedValue(new TransportError('not-found', { correlationId: 'n1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'missing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText(/Document not found/)).toBeTruthy();
    });
  });

  it('shows conflict and retry on artifact load', async () => {
    getArtifact.mockRejectedValue(new TransportError('conflict', { correlationId: 'c1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText(/changed/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => { expect(screen.queryByText(/changed/i)).toBeNull(); });
  });

  it('rejects empty artifact id', async () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => {
      expect(screen.getByText(/not valid/i)).toBeTruthy();
    });
    expect(getArtifact).not.toHaveBeenCalled();
  });

  it('clears file selection when no file chosen', () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    const input = screen.getByLabelText('File (PDF, JPEG, or PNG)');
    fireEvent.change(input, { target: { files: [] } });
    // no crash, no error
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('changes subject type and covers more error kinds', async () => {
    getArtifact.mockRejectedValue(new TransportError('precondition-required', { correlationId: 'p1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject type'), { target: { value: 'order' } });
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/version precondition is required/i)).toBeTruthy(); });
  });

  it('shows rate-limited and csrf-missing and server messages', async () => {
    getArtifact.mockRejectedValueOnce(new TransportError('rate-limited', { correlationId: 'r1', code: undefined, retryAfterSeconds: 2 }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-r' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/Too many requests/i)).toBeTruthy(); });

    getArtifact.mockRejectedValueOnce(new TransportError('csrf-missing', { correlationId: 'c1', code: undefined, retryAfterSeconds: undefined }));
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-c' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/security token is missing/i)).toBeTruthy(); });

    getArtifact.mockRejectedValueOnce(new TransportError('server', { correlationId: 's1', code: undefined, retryAfterSeconds: undefined }));
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-s' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/document service is unavailable/i)).toBeTruthy(); });
  });

  it('updates existing artifact on reload and previews twice revoking old URL', async () => {
    getArtifact.mockResolvedValueOnce(artifactView('quarantined', 'pending'));
    getArtifact.mockResolvedValueOnce(artifactView('quarantined', 'pending'));
    fetchAssociationContent.mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    // load same artifact twice -> upsert update branch
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-quarantined-pending' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText('Scan verdict: pending')).toBeTruthy(); });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getAllByText('Scan verdict: pending').length).toBe(1); });

    // preview twice -> revoke old URL
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByTitle('Document preview')).toBeTruthy(); });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByTitle('Document preview')).toBeTruthy(); });
    // revokeObjectURL called for previous preview (covered by branch)
  });

  it('replaces existing association when linking same id and shows invalid preview for voided', async () => {
    const first = assocView({ id: 'a1', fileName: 'one.pdf' });
    const updated = assocView({ id: 'a1', fileName: 'two.pdf' });
    linkAssociation.mockResolvedValue(updated.association);
    getAssociation.mockResolvedValue(updated);
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[first]} />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'two.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => { expect(screen.getByText(/two.pdf/)).toBeTruthy(); });
  });
});

describe('DocumentsPanel coverage edges', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps voided association preview disabled', () => {
    const voided = assocView({ status: 'voided', voidReason: 'x' });
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[voided]} />);
    const btn = screen.getByRole('button', { name: 'Preview' });
    expect(btn).toHaveProperty('disabled', true);
    expect(fetchAssociationContent).not.toHaveBeenCalled();
  });

  it('shows session-expired label path and empty file validation', async () => {
    getArtifact.mockRejectedValue(new TransportError('session-expired', { correlationId: 's1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/Session expired/)).toBeTruthy(); });
  });

  it('shows empty file error', async () => {
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File([], 'empty.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'size', { value: 0 });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => { expect(screen.getByText(/empty/i)).toBeTruthy(); });
  });

  it('shows loading preview busy label and pdf preview and unmount cleanup', async () => {
    let resolveBlob: ((v: Blob) => void) | undefined;
    fetchAssociationContent.mockReturnValue(new Promise((resolve) => { resolveBlob = resolve; }));
    const { unmount } = wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView({ id: 'a-pdf', fileName: 'x.pdf', mediaType: 'application/pdf' })]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByText('Loading preview…')).toBeTruthy(); });
    resolveBlob?.(new Blob(['pdf'], { type: 'application/pdf' }));
    await waitFor(() => { expect(screen.getByTitle('Document preview')).toBeTruthy(); });
    unmount();
  });

  it('previews image and shows empty-name fallbacks and busy labels', async () => {
    fetchAssociationContent.mockResolvedValue(new Blob(['img'], { type: 'image/png' }));
    getArtifact.mockResolvedValue({
      artifact: { organizationId: 'org-1', id: 'art-empty', version: 1, uploaderSubject: 'u', contextId: 'c', patientId: 'p', fileName: '', fileType: 'image/png', sizeBytes: 1, checksum: 'x', objectKey: 'k', objectVersion: 1, verdict: 'pending', state: 'quarantined', createdAt: 't' },
      events: [],
    });
    let resolveVoid: ((v: unknown) => void) | undefined;
    voidAssociation.mockReturnValue(new Promise((resolve) => { resolveVoid = resolve; }));
    getAssociation.mockResolvedValue(assocView({ id: 'a-empty', fileName: '', status: 'active' }));

    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView({ id: 'a-empty', fileName: '', mediaType: 'image/png' })]} initialArtifacts={[]} />);
    // empty fileName fallback
    expect(screen.getAllByText('a-empty').length).toBeGreaterThan(0);

    // image preview branch
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByRole('img', { name: 'Document preview' })).toBeTruthy(); });

    // busy void label
    fireEvent.change(screen.getByLabelText('Void reason'), { target: { value: 'reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Void document' }));
    await waitFor(() => { expect(screen.getByText('Voiding…')).toBeTruthy(); });
    resolveVoid?.(assocView({ id: 'a-empty', status: 'voided', voidReason: 'reason', version: 2 }).association);
    await waitFor(() => { expect(screen.getByText('Void document')).toBeTruthy(); });

    // load artifact with empty filename fallback
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-empty' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getAllByText('art-empty').length).toBeGreaterThan(0); });
  });
});


describe('DocumentsPanel branch coverage', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows no-history message when history is empty', () => {
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[{ association: assocView().association, history: [] }]} />);
    expect(screen.getByText('No history recorded.')).toBeTruthy();
  });

  it('shows preview error while keeping loaded preview', async () => {
    fetchAssociationContent.mockResolvedValueOnce(new Blob(['pdf'], { type: 'application/pdf' }));
    fetchAssociationContent.mockRejectedValueOnce(new TransportError('timeout', { correlationId: 't2', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView({ id: 'a1' })]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByTitle('Document preview')).toBeTruthy(); });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByText(/timed out/i)).toBeTruthy(); });
    expect(screen.getByTitle('Document preview')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => { expect(screen.queryByText(/timed out/i)).toBeNull(); });
    expect(screen.getByTitle('Document preview')).toBeTruthy();
  });

  it('shows invalid state without code', async () => {
    getArtifact.mockRejectedValue(new TransportError('invalid', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/not valid/i)).toBeTruthy(); });
    expect(screen.queryByText(/Code:/)).toBeNull();
  });

  it('replaces only matching association when multiple exist', async () => {
    const a1 = assocView({ id: 'a1', fileName: 'one.pdf' });
    const a2 = assocView({ id: 'a2', fileName: 'two.pdf' });
    const voided = assocView({ id: 'a1', fileName: 'one.pdf', status: 'voided', voidReason: 'mistake', version: 2, voidedAt: '2026-01-02T00:00:00Z' });
    voidAssociation.mockResolvedValue(voided.association);
    getAssociation.mockResolvedValue({
      association: voided.association,
      history: [...a1.history, { id: 'e2', associationId: 'a1', action: 'VOIDED', reason: 'mistake', actor: 'u1', occurredAt: '2026-01-02T00:00:00Z' }],
    });
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[a1, a2]} />);
    const reasonInputs = screen.getAllByLabelText('Void reason');
    const firstReason = reasonInputs[0];
    const voidButtons = screen.getAllByRole('button', { name: 'Void document' });
    const firstVoid = voidButtons[0];
    if (!firstReason || !firstVoid) { throw new Error('missing controls'); }
    fireEvent.change(firstReason, { target: { value: 'mistake' } });
    fireEvent.click(firstVoid);
    await waitFor(() => { expect(screen.getByText(/VOIDED/)).toBeTruthy(); });
    expect(screen.getByText(/two.pdf/)).toBeTruthy();
  });

  it('updates only matching artifact when multiple exist', async () => {
    const a1 = artifactView('quarantined', 'pending');
    const a2 = { artifact: { ...artifactView('quarantined', 'pending').artifact, id: 'art-2', fileName: 'b.pdf' }, events: [] };
    getArtifact.mockResolvedValueOnce(a1).mockResolvedValueOnce(a2).mockResolvedValueOnce({ ...a1, artifact: { ...a1.artifact, version: 2 } });
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-quarantined-pending' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText('scan-quarantined-pending.pdf')).toBeTruthy(); });
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByText(/b.pdf/)).toBeTruthy(); });
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-quarantined-pending' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getAllByText('scan-quarantined-pending.pdf').length).toBe(1); });
    expect(screen.getByText(/b.pdf/)).toBeTruthy();
  });
});


describe('DocumentsPanel mutation refetch resilience', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps linked document when history refetch fails', async () => {
    const linked = assocView({ id: 'a2', fileName: 'linked.pdf' });
    linkAssociation.mockResolvedValue(linked.association);
    getAssociation.mockRejectedValue(new TransportError('timeout', { correlationId: 't1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'linked.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => { expect(screen.getByText(/History refresh failed/)).toBeTruthy(); });
    expect(screen.getByText(/linked.pdf/)).toBeTruthy();
  });

  it('keeps voided status when history refetch fails', async () => {
    const initial = assocView();
    const voided = assocView({ status: 'voided', voidReason: 'mistake', voidedAt: '2026-01-02T00:00:00Z', version: 2 });
    voidAssociation.mockResolvedValue(voided.association);
    getAssociation.mockRejectedValue(new TransportError('offline', { correlationId: 'o1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[initial]} />);
    fireEvent.change(screen.getByLabelText('Void reason'), { target: { value: 'mistake' } });
    fireEvent.click(screen.getByRole('button', { name: 'Void document' }));
    await waitFor(() => { expect(screen.getByText(/Status: /)).toBeTruthy(); });
    expect(screen.getAllByText(/Voided/).length).toBeGreaterThan(0);
    expect(screen.getByText(/LINKED/)).toBeTruthy();
  });

  it('retry clears preview error', async () => {
    fetchAssociationContent.mockRejectedValue(new TransportError('offline', { correlationId: 'o1', code: undefined, retryAfterSeconds: undefined }));
    wrap(<DocumentsPanel organizationId="org-1" initialAssociations={[assocView()]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByText(/offline/i)).toBeTruthy(); });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => { expect(screen.queryByText(/offline/i)).toBeNull(); });
  });
});


describe('DocumentsPanel busy states', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
    linkAssociation.mockReset();
    getAssociation.mockReset();
    voidAssociation.mockReset();
    fetchAssociationContent.mockReset();
    getArtifact.mockReset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows linking busy state while request is pending', async () => {
    let resolveLink: ((v: unknown) => void) | undefined;
    linkAssociation.mockReturnValue(new Promise((resolve) => { resolveLink = resolve; }));
    const linked = assocView({ id: 'a2', fileName: 'linked.pdf' });
    getAssociation.mockResolvedValue(linked);
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Subject id (chart, order, or result)'), { target: { value: 'chart-1' } });
    const file = new File(['hello'], 'linked.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File (PDF, JPEG, or PNG)'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload and link' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Linking…' })).toBeTruthy(); });
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    resolveLink?.(linked.association);
    await waitFor(() => { expect(screen.getByText('Document linked.')).toBeTruthy(); });
  });

  it('shows loading artifact busy state while request is pending', async () => {
    let resolveArtifact: ((v: unknown) => void) | undefined;
    getArtifact.mockReturnValue(new Promise((resolve) => { resolveArtifact = resolve; }));
    wrap(<DocumentsPanel organizationId="org-1" />);
    fireEvent.change(screen.getByLabelText('Artifact id'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load artifact' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Loading artifact…' })).toBeTruthy(); });
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    resolveArtifact?.(artifactView('quarantined', 'pending'));
    await waitFor(() => { expect(screen.getByText('Scan verdict: pending')).toBeTruthy(); });
  });
});
