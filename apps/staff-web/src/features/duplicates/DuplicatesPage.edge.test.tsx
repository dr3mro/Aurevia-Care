import type { ReactElement } from 'react';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { DuplicatesPage } from './DuplicatesPage';
import {
  alphaOrganizationId,
  reviewOpen,
  secondReviewerSubject,
  syntheticDetail,
  syntheticPair,
} from './fixtures';
import { duplicatesText } from './messages';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

/** Long Arabic/mixed-script value that exercises wrapping without truncation. */
const longArabicMixed =
  'ليلى-حداد-سجل-مريض-طويل-جداً-مع-نص-English-123-وترقيم-٠١٢-وبيانات-مختلطة-'.repeat(4);

function page(currentSubject?: string) {
  return currentSubject === undefined ? (
    <DuplicatesPage />
  ) : (
    <DuplicatesPage currentSubject={currentSubject} />
  );
}

function wrap(ui: ReactElement, organizationId = alphaOrganizationId, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function transportFailure(
  kind: ConstructorParameters<typeof TransportError>[0],
  code?: string,
  correlationId = `corr-${kind}`,
) {
  return new TransportError(kind, {
    correlationId,
    code,
    retryAfterSeconds: undefined,
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Load the worklist, then select the synthetic pair and await its detail. */
async function reachDetail(detail = syntheticDetail, subject?: string, locale: Locale = 'en') {
  sendMock.mockResolvedValueOnce([syntheticPair]);
  sendMock.mockResolvedValueOnce(detail);
  wrap(page(subject), alphaOrganizationId, locale);
  const open = await screen.findByRole('button', {
    name: /Review pair patient-survivor and patient-duplicate|مراجعة الزوج/,
  });
  fireEvent.click(open);
  await screen.findByRole('region', { name: duplicatesText(locale, 'survivor') });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('DuplicatesPage edge cases (WEB-09, UX-01)', () => {
  it('renders very long Arabic/mixed-script values in worklist and detail fields', async () => {
    const longPair = {
      ...syntheticPair,
      survivorName: `Survivor ${longArabicMixed}`,
      duplicateName: `Duplicate ${longArabicMixed}`,
    };
    const longDetail = {
      ...syntheticDetail,
      survivor: {
        ...syntheticDetail.survivor,
        displayName: `Survivor ${longArabicMixed}`,
        mrn: `MRN-${longArabicMixed}`,
        language: `en-${longArabicMixed}`,
      },
      duplicate: {
        ...syntheticDetail.duplicate,
        displayName: `Duplicate ${longArabicMixed}`,
        mrn: `MRN2-${longArabicMixed}`,
        language: `ar-${longArabicMixed}`,
      },
      conflicts: [
        {
          field: `field-${longArabicMixed}`,
          survivorValue: `survivor-${longArabicMixed}`,
          duplicateValue: `duplicate-${longArabicMixed}`,
        },
      ],
      dependencies: [
        { id: 'dep-long', kind: 'ORDER', reference: `ref-${longArabicMixed}`, ambiguous: false, resolved: false },
      ],
      dryRun: `Dry run ${longArabicMixed}`,
      review: {
        ...reviewOpen,
        id: `review-${longArabicMixed}`,
        openedBySubject: `subject-${longArabicMixed}`,
      },
    };

    sendMock.mockResolvedValueOnce([longPair]);
    sendMock.mockResolvedValueOnce(longDetail);
    wrap(page());

    // Worklist renders long/mixed-script names.
    expect(await screen.findByText(`Survivor ${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`Duplicate ${longArabicMixed}`)).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', {
        name: /Review pair patient-survivor and patient-duplicate/,
      }),
    );

    // Detail renders long/mixed-script values across visible fields.
    expect(await screen.findByText(`Survivor ${longArabicMixed}`)).toBeTruthy();
    expect(screen.getAllByText(`Duplicate ${longArabicMixed}`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(`MRN-${longArabicMixed}@SYNTHETIC`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(`MRN2-${longArabicMixed}@SYNTHETIC`).length).toBeGreaterThan(0);
    expect(screen.getByText(`en-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`ar-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`field-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`survivor-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`duplicate-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`ref-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`Dry run ${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`review-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`subject-${longArabicMixed}`)).toBeTruthy();
  });

  it('keeps the page in RTL layout with Arabic content in the detail view', async () => {
    await reachDetail(syntheticDetail, secondReviewerSubject, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('heading', { name: 'مراجعة المرضى المكررين' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'تفاصيل المراجعة' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'السجل الباقي' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'السجل المكرر' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'الموافقة على الدمج' })).toBeTruthy();
  });

  it.each([
    ['session-expired', 'sessionExpired', 'sessionExpiredDetail'],
    ['forbidden', 'forbidden', 'forbiddenDetail'],
    ['conflict', 'conflict', 'conflictDetail'],
    ['server', 'error', 'errorDetail'],
  ] as const)(
    'shows the %s worklist state with worded detail and alert role (not colour-only)',
    async (kind, messageKey, detailKey) => {
      // Existing tests assert the heading/correlation for these kinds; this
      // adds the missing 409/conflict worklist case and proves the worded
      // explanation + alert role (semantic, not colour-only) for each mapping.
      sendMock.mockRejectedValueOnce(transportFailure(kind));
      wrap(page());

      expect(await screen.findByRole('heading', { name: stateViewText('en', messageKey) })).toBeTruthy();
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(stateViewText('en', detailKey))).toBeTruthy();

      if (kind === 'server') {
        expect(screen.getByText('corr-server')).toBeTruthy();
      }
    },
  );

  it('ignores a late worklist response after unmount (no rendered state change, no warning)', async () => {
    const pending = deferred<(typeof syntheticPair)[]>();
    sendMock.mockReturnValueOnce(pending.promise);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    try {
      const view = wrap(page());
      expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

      view.unmount();

      await act(async () => {
        pending.resolve([syntheticPair]);
        await Promise.resolve();
        await Promise.resolve();
      });

      // No stale content rendered after unmount, and no React warning/state-update noise.
      expect(view.container.innerHTML).toBe('');
      const messages = [...consoleError.mock.calls, ...consoleWarn.mock.calls].filter((args) =>
        args.some((value) => {
          const text = String(value).toLowerCase();
          return (
            text.includes('not wrapped in act') ||
            text.includes('unmounted') ||
            text.includes('state update')
          );
        }),
      );
      expect(messages).toEqual([]);
    } finally {
      consoleError.mockRestore();
      consoleWarn.mockRestore();
    }
  });
});
