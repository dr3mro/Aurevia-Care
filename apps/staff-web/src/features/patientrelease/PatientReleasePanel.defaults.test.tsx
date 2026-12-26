import type { ReactElement } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { PatientReleasePanel } from './PatientReleasePanel';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function wrap(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

const release = {
  id: 'rel-1',
  organizationId: 'org-1',
  patientId: 'pat-1',
  revisionId: 'rev-1',
  revisionVersion: 2,
  issuingOrganizationId: 'org-issuer',
  policyVersion: 3,
  kind: 'IMMEDIATE',
  state: 'AUTHORIZED',
  effectiveFrom: '2026-01-01T00:00:00Z',
  holdReason: null,
  holdExpiresAt: null,
  reviewedBy: null,
  reviewedAt: null,
  supersedesId: null,
  version: 1,
  createdBy: 'user-1',
  createdAt: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  sendMock.mockReset();
});

describe('PatientReleasePanel default wiring', () => {
  it('uses default api when releaseApi is not provided', async () => {
    sendMock.mockResolvedValueOnce(release).mockResolvedValueOnce([]);
    wrap(
      <PatientReleasePanel
        organizationId="org-1"
        patientId="pat-1"
        revisionId="rev-1"
        revisionVersion={2}
        policyVersion={3}
        issuingOrganizationId="org-issuer"
        releaseId="rel-1"
      />,
    );
    expect(await screen.findByTestId('current-release')).toBeTruthy();
    expect(sendMock).toHaveBeenCalled();
  });
});
