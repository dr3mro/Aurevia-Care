import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { adminText } from './messages';
import { alphaOrganizationId } from './fixtures';
import { ConfigPage } from './ConfigPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);
const key = 'facility.MAIN.booking';

function entry(overrides: Record<string, unknown> = {}) {
  return {
    key,
    version: 2,
    value: 'Synthetic booking rule',
    status: 'approved',
    effectiveFrom: '2026-03-01T08:00:00Z',
    approvedBy: 'synthetic.approver',
    ...overrides,
  };
}

function history(entries: Record<string, unknown>[] = [entry()]) {
  return { key, entries };
}

function catalogEntry(code: string) {
  return { family: 'diagnosis', code, version: 1, value: `Synthetic ${code}` };
}

function element(ui: ReactElement, organizationId: string, locale: Locale = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function wrap(ui: ReactElement, organizationId = alphaOrganizationId, locale: Locale = 'en') {
  return render(element(ui, organizationId, locale));
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], code?: string) {
  return new TransportError(kind, {
    correlationId: `corr-${kind}`,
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

function lookup() {
  fireEvent.change(screen.getByLabelText(adminText('en', 'configurationKeyLookup')), {
    target: { value: key },
  });
  fireEvent.click(screen.getByRole('button', { name: adminText('en', 'configLookup') }));
}

/** Long mixed-script value that exercises wrapping and Arabic/Latin input acceptance. */
const longArabic =
  'قسم التكوين طويل جداً configuration-value '.repeat(6) + 'نهاية mixed-script';

beforeEach(() => {
  sendMock.mockReset();
});

describe('ConfigPage edge cases', () => {
  it('accepts long and Arabic text in every real field and renders mixed-script text', async () => {
    sendMock.mockResolvedValueOnce(
      history([
        entry({ version: 3, status: 'pending', approvedBy: null, value: longArabic }),
      ]),
    );
    sendMock.mockResolvedValueOnce([catalogEntry('SYN')]);

    wrap(<ConfigPage />);

    // Lookup field accepts mixed-script long text as a controlled value.
    const keyInput = screen.getByLabelText<HTMLInputElement>(
      adminText('en', 'configurationKeyLookup'),
    );
    fireEvent.change(keyInput, { target: { value: longArabic } });
    expect(keyInput.value).toBe(longArabic);
    // Use a valid key for the actual lookup so the rest of the form renders.
    fireEvent.change(keyInput, { target: { value: key } });
    fireEvent.click(screen.getByRole('button', { name: adminText('en', 'configLookup') }));
    expect(await screen.findByText(longArabic)).toBeTruthy();

    // Config editor fields accept mixed-script long text.
    const proposedValue = screen.getByLabelText<HTMLInputElement>(
      adminText('en', 'proposedValue'),
    );
    const effectiveFrom = screen.getByLabelText<HTMLInputElement>(
      adminText('en', 'effectiveFrom'),
    );
    fireEvent.change(proposedValue, { target: { value: longArabic } });
    fireEvent.change(effectiveFrom, { target: { value: longArabic } });
    expect(proposedValue.value).toBe(longArabic);
    expect(effectiveFrom.value).toBe(longArabic);

    // Catalog family field accepts mixed-script long text, then a valid family is used.
    const familyInput = screen.getByLabelText<HTMLInputElement>(
      adminText('en', 'catalogFamily'),
    );
    fireEvent.change(familyInput, { target: { value: longArabic } });
    expect(familyInput.value).toBe(longArabic);
    fireEvent.change(familyInput, { target: { value: 'diagnosis' } });
    fireEvent.click(screen.getByRole('button', { name: adminText('en', 'catalogFamilyLookup') }));
    expect(await screen.findByText('Synthetic SYN')).toBeTruthy();

    // Catalog definition fields accept mixed-script long text.
    const catalogCode = screen.getByLabelText<HTMLInputElement>(adminText('en', 'catalogCode'));
    const catalogValue = screen.getByLabelText<HTMLInputElement>(adminText('en', 'catalogValue'));
    const catalogEffective = screen.getByLabelText<HTMLInputElement>(
      adminText('en', 'catalogEffectiveFrom'),
    );
    fireEvent.change(catalogCode, { target: { value: longArabic } });
    fireEvent.change(catalogValue, { target: { value: longArabic } });
    fireEvent.change(catalogEffective, { target: { value: longArabic } });
    expect(catalogCode.value).toBe(longArabic);
    expect(catalogValue.value).toBe(longArabic);
    expect(catalogEffective.value).toBe(longArabic);

    // Approval note accepts mixed-script long text.
    fireEvent.click(screen.getByRole('button', { name: adminText('en', 'approve') }));
    const note = screen.getByLabelText<HTMLInputElement>(adminText('en', 'approvalNote'));
    fireEvent.change(note, { target: { value: longArabic } });
    expect(note.value).toBe(longArabic);
  });

  it('mirrors the page structure under RTL Arabic without overriding direction', async () => {
    sendMock.mockResolvedValueOnce(history());
    wrap(<ConfigPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText(adminText('ar', 'configLookupIntro'))).toBeTruthy();
    expect(
      screen.getByLabelText(adminText('ar', 'configurationKeyLookup')),
    ).toBeTruthy();

    const page = document.querySelector('div.page[data-coarse-pointer]');
    expect(page).not.toBeNull();
    expect(page?.getAttribute('data-breakpoint')).toBeTruthy();
    // Direction is owned by the document/i18n provider, not overridden on the page.
    expect((page as HTMLElement).getAttribute('dir')).toBeNull();

    fireEvent.change(screen.getByLabelText(adminText('ar', 'configurationKeyLookup')), {
      target: { value: key },
    });
    fireEvent.click(screen.getByRole('button', { name: adminText('ar', 'configLookup') }));
    expect(
      await screen.findByRole('table', { name: adminText('ar', 'configurationVersions') }),
    ).toBeTruthy();
  });

  it('keeps a closed page stable when a pending response resolves after unmount', async () => {
    const pending = deferred<ReturnType<typeof history>>();
    sendMock.mockReturnValueOnce(pending.promise);

    const view = wrap(<ConfigPage />);
    lookup();
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

    view.unmount();
    pending.resolve(history());
    await pending.promise;
    // Allow the resolved handler to settle; no state-update throw should occur.
    await Promise.resolve();
  });

  it('shows session-expired words for a 401 response, not only colour', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));
    wrap(<ConfigPage />);
    lookup();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'sessionExpired'));
    expect(alert.textContent).toContain(stateViewText('en', 'sessionExpiredDetail'));
    expect(screen.getByRole('button', { name: stateViewText('en', 'signIn') })).toBeTruthy();
  });

  it('shows forbidden words for a 403 response, not only colour', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));
    wrap(<ConfigPage />);
    lookup();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'forbidden'));
    expect(alert.textContent).toContain(stateViewText('en', 'forbiddenDetail'));
  });

  it('shows conflict words for a 409 response, not only colour', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('conflict'));
    wrap(<ConfigPage />);
    lookup();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'conflict'));
    expect(alert.textContent).toContain(stateViewText('en', 'conflictDetail'));
  });

  it('shows server-error words and correlation id for a 500 response, not only colour', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('server'));
    wrap(<ConfigPage />);
    lookup();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(stateViewText('en', 'error'));
    expect(alert.textContent).toContain(stateViewText('en', 'errorDetail'));
    expect(screen.getByText('corr-server')).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'retry') })).toBeTruthy();
  });

  it('moves focus to the safe dialog control when approval opens', async () => {
    sendMock.mockResolvedValueOnce(
      history([
        entry(),
        entry({ version: 3, status: 'pending', approvedBy: null, value: 'Synthetic pending rule' }),
      ]),
    );
    wrap(<ConfigPage />);
    lookup();
    await screen.findByText('Synthetic pending rule');

    fireEvent.click(screen.getByRole('button', { name: adminText('en', 'approve') }));
    expect(
      screen.getByRole('dialog', {
        name: adminText('en', 'approveTitle').replace('{key}', key).replace('{version}', '3'),
      }),
    ).toBeTruthy();

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: adminText('en', 'cancel') }),
      );
    });
  });
});
