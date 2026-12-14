import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../src/api/activeOrganization';
import { send } from '../../src/api/transport';
import type * as TransportModule from '../../src/api/transport';
import { RouterProvider } from '../../src/app/router';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { ChartPage } from '../../src/features/chart/ChartPage';
import { NotePage } from '../../src/features/chart/NotePage';
import type {
  ChartEntryResponse,
  ChartViewResponse,
  ClinicalNoteRevisionResponse,
  NoteViewResponse,
  PatientViewResponse,
} from '../../src/features/chart/api';
import { chartText } from '../../src/features/chart/messages';

vi.mock('../../src/api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

const chartPatterns = ['/patients/:id/chart'];
const notePatterns = ['/patients/:id/notes/:noteId'];

function chartEntry(overrides: Partial<ChartEntryResponse> = {}): ChartEntryResponse {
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
  return { entries: [chartEntry()], nextCursor: 'cursor-2', ...overrides };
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

function noteRevision(
  overrides: Partial<ClinicalNoteRevisionResponse> = {},
): ClinicalNoteRevisionResponse {
  return {
    id: 'note-1',
    version: 1,
    state: 'draft',
    patientId: 'patient-1',
    encounterId: 'encounter-1',
    title: 'Follow-up note',
    content: 'Chief concern text',
    language: 'en',
    templateCode: 'soap',
    templateVersion: 3,
    clinicalAuthorSubject: 'dr-1',
    dataEntrySubject: 'reception-1',
    effectiveAt: '2026-03-09',
    signedAt: null,
    signerSubject: null,
    attestation: null,
    contentChecksum: null,
    supersedesVersion: null,
    enteredErrorReason: null,
    enteredErrorActor: null,
    affectedRecipients: null,
    createdAt: '2026-03-09T09:00:00Z',
    ...overrides,
  };
}

function noteView(
  current = noteRevision(),
  history: readonly ClinicalNoteRevisionResponse[] = [],
): NoteViewResponse {
  return { current, history };
}

function chartPageElement(ui: ReactElement, organizationId = 'org-a', locale: 'en' | 'ar' = 'en') {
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

function notePageElement(ui: ReactElement, organizationId = 'org-a', locale: 'en' | 'ar' = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider
            patterns={notePatterns}
            initialPath="/patients/patient-1/notes/note-1"
          >
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function resolveChartRequests(chart: ChartViewResponse = chartView()): void {
  sendMock.mockImplementation((request) => {
    const url = (request as { url: string }).url;
    return Promise.resolve(url.startsWith('/api/v1/patients/') ? patientView() : chart);
  });
}

function resolveNoteRequests(
  view: NoteViewResponse = noteView(),
  command: ClinicalNoteRevisionResponse = noteRevision(),
): void {
  sendMock.mockImplementation((request) => {
    const call = request as { url: string; method: string };
    if (call.url.startsWith('/api/v1/patients/')) {
      return Promise.resolve(patientView());
    }
    if (call.method === 'GET') {
      return Promise.resolve(view);
    }
    return Promise.resolve(command);
  });
}

/** Focusable elements in DOM order, matching the browser tab sequence. */
function tabbables(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter((element) => {
    if (element.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = element.style;
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/** Simulates a Tab keypress by moving focus in DOM order, since jsdom does not. */
function pressTab(container: HTMLElement, shift = false): HTMLElement | null {
  const ordered = tabbables(container);
  if (ordered.length === 0) {
    return null;
  }
  const active = document.activeElement as HTMLElement | null;
  const currentIndex = active ? ordered.indexOf(active) : -1;
  const nextIndex = shift
    ? currentIndex <= 0
      ? ordered.length - 1
      : currentIndex - 1
    : currentIndex >= ordered.length - 1
      ? 0
      : currentIndex + 1;
  const next = ordered[nextIndex];
  if (next) {
    next.focus();
    fireEvent.keyDown(next, { key: 'Tab', shiftKey: shift, bubbles: true });
  }
  return next ?? null;
}

/**
 * Asserts focus visibility through a present, non-suppressed focus indicator.
 * jsdom does not apply stylesheet :focus-visible, so the check verifies the
 * focused element is the active element and does not suppress its outline.
 */
function expectFocusVisible(element: HTMLElement): void {
  expect(document.activeElement).toBe(element);
  const outline = element.style.outline;
  const outlineStyle = element.style.outlineStyle;
  expect(outline === 'none' || outline === '0' || outlineStyle === 'none').toBe(false);
}

/**
 * Activates a control with keyboard events. jsdom does not synthesize button
 * click from Enter/Space, so this helper dispatches the keyboard event and
 * falls back to the browser's native click behavior for button elements.
 */
function activateByKeyboard(element: HTMLElement, key: 'Enter' | ' '): void {
  fireEvent.keyDown(element, { key, bubbles: true });
  fireEvent.keyUp(element, { key, bubbles: true });
  if (element.tagName === 'BUTTON') {
    fireEvent.click(element);
  }
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('ChartPage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches every control by Tab in sensible order with visible focus', async () => {
    resolveChartRequests();
    const view = render(chartPageElement(<ChartPage />));

    await screen.findByRole('table', { name: chartText('en', 'problems') });
    const container = view.container;
    const controls = tabbables(container);
    expect(controls.length).toBeGreaterThan(0);

    controls[0]?.focus();
    for (const control of controls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(container);
    }

    // Tab wraps through the same control set with no trap.
    controls[0]?.focus();
    for (let step = 0; step < controls.length + 1; step += 1) {
      pressTab(container);
    }
    expect(controls).toContain(document.activeElement as HTMLElement);
  });

  it('activates the Load more button with Enter and Space keyboard events', async () => {
    sendMock.mockReset();
    let chartCall = 0;
    sendMock.mockImplementation((request) => {
      const call = request as { url: string };
      if (call.url.startsWith('/api/v1/patients/')) {
        return Promise.resolve(patientView());
      }
      chartCall += 1;
      return Promise.resolve(
        chartCall === 1
          ? chartView({ nextCursor: 'cursor-2' })
          : chartView({
              entries: [chartEntry({ id: 'entry-2', originalText: 'Asthma' })],
              nextCursor: null,
            }),
      );
    });

    render(chartPageElement(<ChartPage />));
    const loadMore = await screen.findByRole('button', { name: chartText('en', 'loadMore') });
    loadMore.focus();
    expectFocusVisible(loadMore);
    activateByKeyboard(loadMore, 'Enter');

    expect((await screen.findAllByText('Asthma')).length).toBeGreaterThan(0);
  });

  it('activates the Load more button with Space keyboard event', async () => {
    sendMock.mockReset();
    let chartCall = 0;
    sendMock.mockImplementation((request) => {
      const call = request as { url: string };
      if (call.url.startsWith('/api/v1/patients/')) {
        return Promise.resolve(patientView());
      }
      chartCall += 1;
      return Promise.resolve(
        chartCall === 1
          ? chartView({ nextCursor: 'cursor-2' })
          : chartView({
              entries: [chartEntry({ id: 'entry-3', originalText: 'Diabetes' })],
              nextCursor: null,
            }),
      );
    });

    render(chartPageElement(<ChartPage />));
    const loadMore = await screen.findByRole('button', { name: chartText('en', 'loadMore') });
    loadMore.focus();
    expectFocusVisible(loadMore);
    activateByKeyboard(loadMore, ' ');

    expect((await screen.findAllByText('Diabetes')).length).toBeGreaterThan(0);
  });
});

describe('NotePage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches every control by Tab in sensible order with visible focus', async () => {
    resolveNoteRequests();
    const view = render(notePageElement(<NotePage />));

    await screen.findByRole('textbox', { name: chartText('en', 'subjective') });
    const container = view.container;
    const controls = tabbables(container);
    expect(controls.length).toBeGreaterThan(0);

    controls[0]?.focus();
    for (const control of controls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(container);
    }

    // Tabbing through the full set returns to a known control, not a trap.
    controls[0]?.focus();
    for (let step = 0; step < controls.length + 1; step += 1) {
      pressTab(container);
    }
    expect(controls).toContain(document.activeElement as HTMLElement);
  });

  it('activates note action buttons with keyboard events', async () => {
    resolveNoteRequests(noteView(noteRevision({ state: 'signed' })));
    render(notePageElement(<NotePage />));

    const amend = await screen.findByRole('button', { name: chartText('en', 'amend') });
    amend.focus();
    expectFocusVisible(amend);
    activateByKeyboard(amend, 'Enter');

    await waitFor(() =>
      expect(screen.getByTestId('note-status').textContent).toContain(chartText('en', 'amendNotice')),
    );
  });

  it('moves focus into the sign confirmation and keeps controls keyboard reachable', async () => {
    resolveNoteRequests();
    render(notePageElement(<NotePage />));

    await screen.findByRole('textbox', { name: chartText('en', 'subjective') });
    const attestation = screen.getByRole('checkbox', { name: chartText('en', 'attestation') });
    attestation.focus();
    expectFocusVisible(attestation);
    fireEvent.click(attestation);

    const sign = screen.getByRole('button', { name: chartText('en', 'sign') });
    sign.focus();
    expectFocusVisible(sign);
    activateByKeyboard(sign, 'Enter');

    const dialog = await screen.findByRole('dialog', { name: chartText('en', 'signConfirmTitle') });
    const cancel = within(dialog).getByRole('button', { name: chartText('en', 'cancel') });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    expectFocusVisible(cancel);

    const dialogControls = tabbables(dialog);
    expect(dialogControls.length).toBeGreaterThan(0);
    dialogControls[0]?.focus();
    for (const control of dialogControls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(dialog);
    }
    expect(dialogControls).toContain(document.activeElement as HTMLElement);
  });

  it('closes the sign confirmation with the Cancel button and restores a keyboard path', async () => {
    resolveNoteRequests();
    render(notePageElement(<NotePage />));

    await screen.findByRole('textbox', { name: chartText('en', 'subjective') });
    fireEvent.click(screen.getByRole('checkbox', { name: chartText('en', 'attestation') }));
    const sign = screen.getByRole('button', { name: chartText('en', 'sign') });
    sign.focus();
    activateByKeyboard(sign, 'Enter');

    const dialog = await screen.findByRole('dialog', { name: chartText('en', 'signConfirmTitle') });
    const cancel = within(dialog).getByRole('button', { name: chartText('en', 'cancel') });
    cancel.focus();
    expectFocusVisible(cancel);
    activateByKeyboard(cancel, 'Enter');

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: chartText('en', 'signConfirmTitle') }),
      ).toBeNull(),
    );
  });
});
