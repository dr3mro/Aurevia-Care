import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { E2E_ROLE_GLOBAL } from '../../app/useRole';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import PrescriptionsWorkspacePanel from './PrescriptionsWorkspacePanel';
import ResultsWorkspacePanel from './ResultsWorkspacePanel';
import { prescriberText } from '../prescriberstatus/labels';
import {
  syntheticOpenThreadView,
  syntheticPendingProposalView,
} from '../prescriberstatus/fixtures';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function wrap(ui: ReactElement, organizationId = 'org-a') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  sendMock.mockReset();
  vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
});

describe('PrescriptionsWorkspacePanel coverage', () => {
  it('approves and declines substitution and handles errors', async () => {
    sendMock.mockImplementation((request) => {
      const url = (request as { url: string }).url;
      if (url.includes('/pharmacy/substitutions/') && url.endsWith('/approve')) {
        return Promise.resolve(syntheticPendingProposalView);
      }
      if (url.includes('/pharmacy/substitutions/') && url.endsWith('/decline')) {
        return Promise.reject(new Error('boom'));
      }
      if (url.includes('/pharmacy/clarifications/')) {
        return Promise.resolve(syntheticOpenThreadView);
      }
      if (url.includes('/pharmacy/substitutions/')) {
        return Promise.resolve(syntheticPendingProposalView);
      }
      return Promise.resolve({});
    });

    wrap(<PrescriptionsWorkspacePanel />);
    await screen.findByRole('heading', { name: prescriberText('en', 'substitutionTitle') });

    fireEvent.change(screen.getByLabelText(prescriberText('en', 'attestation')), {
      target: { value: 'I attest' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'approve') }));
    await waitFor(() =>
      expect(
        sendMock.mock.calls.some(([r]) => (r as { url: string }).url.endsWith('/approve')),
      ).toBe(true),
    );

    fireEvent.change(screen.getByLabelText(prescriberText('en', 'attestation')), {
      target: { value: 'I attest' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'decline') }));
    await waitFor(() =>
      expect(
        sendMock.mock.calls.some(([r]) => (r as { url: string }).url.endsWith('/decline')),
      ).toBe(true),
    );
  });

  it('handles answer error, approve error and decline success', async () => {
    sendMock.mockImplementation((request) => {
      const r = request as { url: string };
      if (r.url.includes('/pharmacy/clarifications/') && r.url.endsWith('/answer')) {
        return Promise.reject(new Error('answer failed'));
      }
      if (r.url.includes('/pharmacy/substitutions/') && r.url.endsWith('/approve')) {
        return Promise.reject(new Error('approve failed'));
      }
      if (r.url.includes('/pharmacy/substitutions/') && r.url.endsWith('/decline')) {
        return Promise.resolve(syntheticPendingProposalView);
      }
      if (r.url.includes('/pharmacy/clarifications/')) {
        return Promise.resolve(syntheticOpenThreadView);
      }
      if (r.url.includes('/pharmacy/substitutions/')) {
        return Promise.resolve(syntheticPendingProposalView);
      }
      return Promise.resolve({});
    });

    wrap(<PrescriptionsWorkspacePanel />);
    await screen.findByRole('heading', { name: prescriberText('en', 'substitutionTitle') });
    fireEvent.change(screen.getByLabelText(prescriberText('en', 'answerLabel')), {
      target: { value: 'No' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'sendAnswer') }));
    await waitFor(() =>
      expect(sendMock.mock.calls.some(([req]) => (req as { url: string }).url.endsWith('/answer'))).toBe(true),
    );

    fireEvent.change(screen.getByLabelText(prescriberText('en', 'attestation')), {
      target: { value: 'I attest' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'approve') }));
    await waitFor(() =>
      expect(sendMock.mock.calls.some(([req]) => (req as { url: string }).url.endsWith('/approve'))).toBe(true),
    );

    fireEvent.change(screen.getByLabelText(prescriberText('en', 'attestation')), {
      target: { value: 'I attest' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'decline') }));
    await waitFor(() =>
      expect(sendMock.mock.calls.some(([req]) => (req as { url: string }).url.endsWith('/decline'))).toBe(true),
    );
  });
});

describe('ResultsWorkspacePanel coverage', () => {
  it('renders for a non-clinician without banner', async () => {
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'reception');
    wrap(<ResultsWorkspacePanel />, 'org-a');
    await screen.findByTestId('imaging-report-card');
    expect(screen.queryByRole('button', { name: /acknowledge/i })).toBeNull();
  });
});
