import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { RouterProvider } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { NotePage } from './NotePage';
import type { ClinicalNoteRevisionResponse, NoteViewResponse, PatientViewResponse } from './api';
import { chartText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function revision(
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
  current = revision(),
  history: readonly ClinicalNoteRevisionResponse[] = [],
): NoteViewResponse {
  return { current, history };
}

function patientView(): PatientViewResponse {
  return { patient: { id: 'patient-1', displayName: 'Layla Haddad', mrn: 'MRN-1', mrnIssuer: 'ISSUER', dob: null, dobUnknownReason: null, language: 'en' }, duplicates: [] };
}

function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  correlationId = 'corr-1',
) {
  return new TransportError(kind, { correlationId, code: undefined, retryAfterSeconds: undefined });
}

/** Route load reads to their response shape and writes to the command response. */
function resolveByRequest(
  view: NoteViewResponse = noteView(),
  command: ClinicalNoteRevisionResponse = revision(),
): void {
  sendMock.mockImplementation((request) => {
    const call = request;
    if (call.url.startsWith('/api/v1/patients/')) {
      return Promise.resolve(patientView());
    }
    if (call.method === 'GET') {
      return Promise.resolve(view);
    }
    return Promise.resolve(command);
  });
}

const notePatterns = ['/patients/:id/notes/:noteId'];

function element(
  ui: ReactElement,
  organizationId = 'org-a',
  locale: 'en' | 'ar' = 'en',
  path = '/patients/patient-1/notes/note-1',
) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={notePatterns} initialPath={path}>
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('NotePage edge cases', () => {
  it('accepts very long Arabic and Latin mixed text in every SOAP field under RTL layout', async () => {
    const longArabic = 'شكوى المريض الرئيسية مع تاريخ طويل جدًا '.repeat(20);
    const longLatin = 'Persistent concern with detailed history '.repeat(10);
    const mixed = `${longArabic}${longLatin} mixed-نص-123`;
    resolveByRequest(noteView(revision({ content: mixed })));
    render(element(<NotePage />, 'org-a', 'ar'));

    const subjective = await screen.findByRole('textbox', { name: chartText('ar', 'subjective') });
    const objective = screen.getByRole('textbox', { name: chartText('ar', 'objective') });
    const assessment = screen.getByRole('textbox', { name: chartText('ar', 'assessment') });
    const plan = screen.getByRole('textbox', { name: chartText('ar', 'plan') });

    expect(document.documentElement.dir).toBe('rtl');
    // The page root carries the breakpoint/layout marker in the live DOM.
    expect(document.querySelector('[data-note-page-view]')).not.toBeNull();

    // Subjective is prefilled from the API content; the other three fields are
    // edited to prove every SOAP field accepts and displays long mixed script.
    expect((subjective as HTMLTextAreaElement).value).toBe(mixed);

    fireEvent.change(objective, { target: { value: mixed } });
    fireEvent.change(assessment, { target: { value: mixed } });
    fireEvent.change(plan, { target: { value: mixed } });

    expect((objective as HTMLTextAreaElement).value).toBe(mixed);
    expect((assessment as HTMLTextAreaElement).value).toBe(mixed);
    expect((plan as HTMLTextAreaElement).value).toBe(mixed);
  });

  it.each([
    {
      status: 401,
      kind: 'session-expired' as const,
      heading: 'sessionExpired' as const,
      detail: 'sessionExpiredDetail' as const,
      actions: ['signIn'] as const,
    },
    {
      status: 403,
      kind: 'forbidden' as const,
      heading: 'forbidden' as const,
      detail: 'forbiddenDetail' as const,
      actions: [] as const,
    },
    {
      status: 409,
      kind: 'conflict' as const,
      heading: 'conflict' as const,
      detail: 'conflictDetail' as const,
      actions: ['compare', 'reload', 'copyMyChanges'] as const,
    },
    {
      status: 500,
      kind: 'server' as const,
      heading: 'error' as const,
      detail: 'errorDetail' as const,
      actions: ['retry'] as const,
    },
  ])(
    'shows a worded $status load state with named actions (not color only)',
    async ({ kind, heading, detail, actions }) => {
      sendMock.mockRejectedValueOnce(transportFailure(kind, `corr-${kind}`));
      render(element(<NotePage />));

      expect(
        await screen.findByRole('heading', { name: stateViewText('en', heading) }),
      ).toBeTruthy();
      expect(screen.getByText(stateViewText('en', detail))).toBeTruthy();
      for (const action of actions) {
        expect(screen.getByRole('button', { name: stateViewText('en', action) })).toBeTruthy();
      }
    },
  );
});
