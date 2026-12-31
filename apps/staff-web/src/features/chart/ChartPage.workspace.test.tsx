import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { E2E_ROLE_GLOBAL } from '../../app/useRole';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ChartPage } from './ChartPage';
import type { ChartEntryResponse, ChartViewResponse, PatientViewResponse } from './api';
import { chartText } from './messages';
import {
  syntheticOpenThreadView,
  syntheticPendingProposalView,
} from '../prescriberstatus/fixtures';
import { alphaOrganizationId } from '../radreferrer/fixtures';
import { entryAlphaOrganizationId } from '../orderentry/entry/fixtures';
import { chartPrintText } from '../print/chart/labels';
import { entryText } from '../orderentry/entry/messages';
import { deliveryText } from '../orderentry/delivery/labels';
import { prescriberText } from '../prescriberstatus/labels';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function entry(overrides: Partial<ChartEntryResponse> = {}): ChartEntryResponse {
  return {
    id: 'entry-1',
    patientId: 'patient-1',
    encounterId: null,
    type: 'PROBLEM',
    originalText: 'Hypertension',
    originalCode: 'HTN',
    codeSystem: 'local',
    mappedCode: null,
    mappedText: null,
    catalogVersion: null,
    source: 'CLINICIAN_OBSERVED',
    presence: 'PRESENT',
    unknownReason: null,
    verification: 'VERIFIED',
    verifiedBy: 'dr-1',
    verifiedAt: null,
    effectiveFrom: '2026-03-09',
    effectiveTo: null,
    measuredAt: null,
    value: null,
    unit: null,
    clinicalAuthor: 'dr-1',
    dataEntryActor: 'reception-1',
    version: 1,
    recordedAt: '2026-03-09T09:00:00Z',
    ...overrides,
  };
}

function chartView(overrides: Partial<ChartViewResponse> = {}): ChartViewResponse {
  return { entries: [entry()], ...overrides };
}

function patientView(): PatientViewResponse {
  return {
    patient: {
      id: 'patient-1',
      displayName: 'Layla Haddad',
      mrn: 'MRN-1',
      mrnIssuer: 'CLINIC',
      dob: '1990-05-20',
      dobUnknownReason: null,
      language: 'en',
    },
    duplicates: [],
  };
}

const chartPatterns = ['/patients/:id/chart'];

function element(ui: ReactElement, organizationId: string, locale: 'en' | 'ar' = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={chartPatterns} initialPath="/patients/patient-1/chart">
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function resolveByUrl(chart: ChartViewResponse = chartView()): void {
  sendMock.mockImplementation((request) => {
    const url = (request as { url: string }).url;
    if (url.startsWith('/api/v1/patients/')) {
      return Promise.resolve(patientView());
    }
    if (url.startsWith('/api/v1/chart/records/patients/')) {
      return Promise.resolve(chart);
    }
    if (url.startsWith('/api/v1/orders')) {
      return Promise.resolve({ items: [], nextCursor: null });
    }
    if (url.includes('/pharmacy/clarifications/') && url.endsWith('/answer')) {
      return Promise.resolve({
        ...syntheticOpenThreadView,
        thread: {
          ...syntheticOpenThreadView.thread,
          state: 'answered',
          answerBody: 'Dispense 500 mg as written.',
          answeredAt: '2026-03-09T10:00:00Z',
          answeredBy: 'synthetic.prescriber',
          version: syntheticOpenThreadView.thread.version + 1,
        },
      });
    }
    if (url.includes('/pharmacy/clarifications/')) {
      return Promise.resolve(syntheticOpenThreadView);
    }
    if (url.includes('/pharmacy/substitutions/')) {
      return Promise.resolve(syntheticPendingProposalView);
    }
    return Promise.resolve({});
  });
}

beforeEach(() => {
  sendMock.mockReset();
  vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
});

describe('ChartPage workspace mounts', () => {
  it('places a lab and an imaging order from the routed chart', async () => {
    resolveByUrl();
    render(element(<ChartPage />, entryAlphaOrganizationId));

    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'orders') }));

    // Add lab and imaging items (names from synthetic catalog).
    await screen.findByRole('textbox', { name: entryText('en', 'catalogSearch') });
    fireEvent.click(
      await screen.findByRole('button', {
        name: `${entryText('en', 'add')}: Complete blood count`,
      }),
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: `${entryText('en', 'add')}: CT abdomen with contrast`,
      }),
    );

    // Imaging requires a clinical question.
    fireEvent.change(screen.getByRole('textbox', { name: /clinical question/i }), {
      target: { value: 'Evaluate abdominal pain' },
    });
    fireEvent.click(screen.getByRole('button', { name: entryText('en', 'saveDraft') }));
    await screen.findByTestId('entry-status');

    // Confirm delivery to place the order.
    fireEvent.click(screen.getByRole('button', { name: deliveryText('en', 'confirmBoth') }));
    expect(await screen.findByText(deliveryText('en', 'timelineTitle'))).toBeTruthy();
  });

  it('answers a pharmacy clarification from the routed chart', async () => {
    resolveByUrl();
    render(element(<ChartPage />, 'org-a'));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'prescriptions') }));
    await screen.findByRole('heading', { name: prescriberText('en', 'timelineTitle') });
    await screen.findByRole('heading', { name: prescriberText('en', 'clarificationTitle') });

    fireEvent.change(screen.getByLabelText(prescriberText('en', 'answerLabel')), {
      target: { value: 'Dispense 500 mg as written.' },
    });
    fireEvent.click(screen.getByRole('button', { name: prescriberText('en', 'sendAnswer') }));

    await waitFor(() => {
      const post = sendMock.mock.calls.find(([request]) => {
        const r = request as { url: string; method?: string };
        return r.url.includes('/pharmacy/clarifications/') && r.url.endsWith('/answer');
      });
      expect(post).toBeDefined();
    });
  });

  it('acknowledges an imaging addendum from the routed chart', async () => {
    resolveByUrl();
    render(element(<ChartPage />, alphaOrganizationId));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'results') }));
    await screen.findByTestId('imaging-report-card');
    const banner = await screen.findByTestId('addendum-banner');
    const ack = within(banner).getByRole('button', { name: /acknowledge/i });
    fireEvent.click(ack);

    await waitFor(() => {
      expect(screen.queryByTestId('addendum-banner')).toBeNull();
    });
  });

  it('prints from the routed chart in Arabic', async () => {
    resolveByUrl();
    render(element(<ChartPage />, 'org-a', 'ar'));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);
    expect(document.documentElement.dir).toBe('rtl');

    fireEvent.click(screen.getByRole('button', { name: chartText('ar', 'documents') }));

    // Open chart print dialog and print with a reason.
    const printButton = await screen.findByRole('button', {
      name: chartPrintText('ar', 'chartPrint'),
    });
    fireEvent.click(printButton);
    const dialog = await screen.findByRole('region', { name: chartPrintText('ar', 'preview') });
    // select reason and confirm print (reason radios follow scope radios)
    const radios = within(dialog).getAllByRole('radio');
    const reason = radios[radios.length - 1];
    if (!reason) {
      throw new Error('expected a print reason option');
    }
    fireEvent.click(reason);
    const confirm = within(dialog).getByRole('button', { name: chartPrintText('ar', 'print') });
    fireEvent.click(confirm);

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: chartPrintText('ar', 'preview') })).toBeNull();
    });
  });

  it('hides role-gated actions for non-clinician roles', async () => {
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'reception');
    resolveByUrl();
    render(element(<ChartPage />, alphaOrganizationId));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'orders') }));
    await screen.findByRole('heading', { name: chartText('en', 'orders') });
    expect(screen.queryByRole('textbox', { name: entryText('en', 'catalogSearch') })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'prescriptions') }));
    await screen.findByRole('heading', { name: prescriberText('en', 'timelineTitle') });
    expect(
      screen.queryByRole('heading', { name: prescriberText('en', 'clarificationTitle') }),
    ).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'results') }));
    await screen.findByTestId('imaging-report-card');
    expect(screen.queryByTestId('addendum-banner')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'documents') }));
    await screen.findByRole('heading', { name: chartText('en', 'documents') });
    expect(screen.queryByRole('button', { name: chartPrintText('en', 'chartPrint') })).toBeNull();
  });

  it('shows notes tab', async () => {
    resolveByUrl();
    render(element(<ChartPage />, alphaOrganizationId));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'notes') }));
    expect(await screen.findByRole('heading', { name: chartText('en', 'notes') })).toBeTruthy();
  });
});

describe('ChartPage workspace mounts - order actions', () => {
  it('covers order delivery modes, cancel and amend actions', async () => {
    sendMock.mockImplementation((request) => {
      const url = (request as { url: string }).url;
      if (url.startsWith('/api/v1/patients/')) {
        return Promise.resolve(patientView());
      }
      if (url.startsWith('/api/v1/chart/records/patients/')) {
        return Promise.resolve(chartView());
      }
      if (url.startsWith('/api/v1/orders')) {
        return Promise.resolve({ items: [], nextCursor: null });
      }
      return Promise.resolve({});
    });
    render(element(<ChartPage />, entryAlphaOrganizationId));
    expect((await screen.findAllByText('Layla Haddad')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: chartText('en', 'orders') }));
    await screen.findByRole('textbox', { name: entryText('en', 'catalogSearch') });

    fireEvent.click(
      await screen.findByRole('button', {
        name: `${entryText('en', 'add')}: Complete blood count`,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: entryText('en', 'saveDraft') }));
    await screen.findByTestId('entry-status');
    fireEvent.click(screen.getByDisplayValue('electronic'));
    fireEvent.click(screen.getByRole('button', { name: deliveryText('en', 'confirmElectronic') }));
    await screen.findByText(deliveryText('en', 'timelineTitle'));

    fireEvent.click(screen.getByRole('button', { name: entryText('en', 'saveDraft') }));
    await screen.findByTestId('entry-status');
    fireEvent.click(screen.getByDisplayValue('print'));
    fireEvent.click(screen.getByRole('button', { name: deliveryText('en', 'confirmPrint') }));
    await screen.findAllByText(deliveryText('en', 'timelineTitle'));

    fireEvent.click(screen.getByRole('button', { name: entryText('en', 'saveDraft') }));
    await screen.findByTestId('entry-status');
    fireEvent.click(screen.getByDisplayValue('both'));
    fireEvent.click(screen.getByRole('button', { name: deliveryText('en', 'confirmBoth') }));

    const cancelButtons = await screen.findAllByRole('button', { name: /Cancel:/i });
    const cancel = cancelButtons[0];
    if (!cancel) {
      throw new Error('expected cancel button');
    }
    fireEvent.click(cancel);
    const amendButtons = screen.getAllByRole('button', { name: /Amend:/i });
    const amend = amendButtons[0];
    if (!amend) {
      throw new Error('expected amend button');
    }
    fireEvent.click(amend);
  });
});
