import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { TransportError } from '../../src/api/transport';
import { ApiPage } from '../../src/components/ApiPage';
import { SessionContext } from '../../src/components/SessionContext';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import type { Locale } from '../../src/i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../src/theme/breakpoints';
import type { Breakpoint } from '../../src/theme/breakpoints';
import { ThemeProvider } from '../../src/theme/ThemeProvider';

const BREAKPOINTS: readonly Breakpoint[] = ['compact', 'medium', 'expanded'];

/**
 * Install a deterministic `matchMedia` stand-in for one layout class. The hook
 * only reads these two `min-width` queries, so an absent query never matches.
 */
function installMatchMedia(breakpoint: Breakpoint): void {
  const matches: Record<string, boolean> = {
    [BREAKPOINT_MEDIA_QUERIES.medium]: breakpoint !== 'compact',
    [BREAKPOINT_MEDIA_QUERIES.expanded]: breakpoint === 'expanded',
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: matches[query] ?? false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
}

function resource(label: string, value: readonly string[]) {
  return { label, load: () => Promise.resolve(value), deps: [] };
}

function wrap(
  view: ReactNode,
  options: {
    locale?: Locale;
    sessionExpired?: () => void;
    onSignIn?: () => void;
  } = {},
) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={options.locale ?? 'en'}>
        <SessionContext.Provider
          value={{
            onSessionExpired: options.sessionExpired ?? (() => undefined),
            onSignIn: options.onSignIn ?? (() => undefined),
          }}
        >
          {view}
        </SessionContext.Provider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

function rows(value: readonly string[]) {
  return <p data-testid="rows">{value.join(', ')}</p>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('responsive ApiPage', () => {
  it.each(BREAKPOINTS)(
    'uses the page wrapper and keeps the labelled region at %s',
    async (breakpoint) => {
      installMatchMedia(breakpoint);

      wrap(
        <ApiPage resource={resource('Synthetic rows', ['SYN-0001', 'SYN-0002'])}>{rows}</ApiPage>,
      );

      const region = await screen.findByRole('region', { name: 'Synthetic rows' });
      expect(region.classList.contains('page')).toBe(true);
      expect(region.getAttribute('data-breakpoint')).toBe(breakpoint);
      expect(region.getAttribute('aria-label')).toBe('Synthetic rows');
      // The region also exists while loading; wait for the resolved rows before
      // asserting their text.
      await within(region).findByText('SYN-0001, SYN-0002');
      expect(region.textContent).toContain('SYN-0001, SYN-0002');
      expect(region.classList.contains('hide-compact')).toBe(false);
      expect(region.getAttribute('style')).toBeNull();
    },
  );

  it.each(BREAKPOINTS)('keeps every state inside the page wrapper at %s', async (breakpoint) => {
    installMatchMedia(breakpoint);

    const empty = wrap(
      <ApiPage
        resource={resource('Synthetic rows', [] as readonly string[])}
        isEmpty={(value) => value.length === 0}
      >
        {rows}
      </ApiPage>,
    );
    const emptyMessage = await screen.findByText('Nothing to show');
    const emptyRegion = emptyMessage.closest('section.page');
    expect(emptyRegion).not.toBeNull();
    expect(emptyRegion?.getAttribute('data-breakpoint')).toBe(breakpoint);
    expect(screen.queryByTestId('rows')).toBeNull();
    empty.unmount();

    const failing = {
      label: 'Synthetic rows',
      load: () => Promise.reject(new Error('synthetic offline')),
      deps: [],
    };
    const error = wrap(<ApiPage resource={failing}>{rows}</ApiPage>);
    const errorMessage = await screen.findByText('Something went wrong');
    const errorRegion = errorMessage.closest('section.page');
    expect(errorRegion).not.toBeNull();
    expect(errorRegion?.getAttribute('data-breakpoint')).toBe(breakpoint);
    error.unmount();

    let resolveRows!: (value: readonly string[]) => void;
    const pending = new Promise<readonly string[]>((onResolve) => {
      resolveRows = onResolve;
    });
    const loading = wrap(
      <ApiPage resource={{ label: 'Synthetic rows', load: async () => pending, deps: [] }}>
        {rows}
      </ApiPage>,
    );
    const loadingMessage = await screen.findByText('Loading…');
    const loadingRegion = loadingMessage.closest('section.page');
    expect(loadingRegion).not.toBeNull();
    expect(loadingRegion?.getAttribute('data-breakpoint')).toBe(breakpoint);
    resolveRows(['SYN-0003']);
    await pending;
    loading.unmount();
  });

  it('keeps child controls in DOM order for keyboard users at every breakpoint', async () => {
    for (const breakpoint of BREAKPOINTS) {
      installMatchMedia(breakpoint);
      const view = wrap(
        <ApiPage resource={resource('Synthetic rows', ['SYN-0004'])}>
          {(data) => (
            <>
              <button type="button">{`Open ${data[0]}`}</button>
              <button type="button">Retry</button>
            </>
          )}
        </ApiPage>,
      );

      const region = await screen.findByRole('region', { name: 'Synthetic rows' });
      const buttons = screen.getAllByRole('button');
      expect(buttons.map((button) => button.textContent)).toEqual(['Open SYN-0004', 'Retry']);
      for (const button of buttons) {
        expect(region.contains(button)).toBe(true);
        expect(button.getAttribute('tabindex')).toBeNull();
      }
      view.unmount();
      vi.unstubAllGlobals();
    }
  });

  it('keeps the logical page region and Arabic runs in right-to-left direction', async () => {
    installMatchMedia('compact');

    wrap(
      <ApiPage resource={resource('صفوف تجريبية', ['SYN-0005', 'اسم طويل جدًا باللغة العربية'])}>
        {rows}
      </ApiPage>,
      { locale: 'ar' },
    );

    expect(document.documentElement.dir).toBe('rtl');
    const region = await screen.findByRole('region', { name: 'صفوف تجريبية' });
    expect(region.classList.contains('page')).toBe(true);
    expect(region.getAttribute('data-breakpoint')).toBe('compact');
    expect(region.getAttribute('style')).toBeNull();
    expect(region.textContent).toContain('اسم طويل جدًا باللغة العربية');
  });
});

describe('responsive ApiPage recovery wiring (WEB-09, SPEC-WEB-09-C03)', () => {
  it('maps Retry to a real reload that issues a new request instead of showing cached render', async () => {
    installMatchMedia('compact');
    const load = vi
      .fn<() => Promise<readonly string[]>>()
      .mockRejectedValueOnce(
        new TransportError('timeout', {
          correlationId: 'SYN-CORR-TIMEOUT',
          code: undefined,
          retryAfterSeconds: undefined,
        }),
      )
      .mockResolvedValueOnce(['SYN-FRESH-1']);

    wrap(<ApiPage resource={{ label: 'Synthetic rows', load, deps: [] }}>{rows}</ApiPage>);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy());
    expect(load).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.getByTestId('rows').textContent).toBe('SYN-FRESH-1'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('prefers an explicit Retry action over the reload fallback', async () => {
    installMatchMedia('compact');
    const load = vi
      .fn<() => Promise<readonly string[]>>()
      .mockRejectedValue(
        new TransportError('server', {
          correlationId: 'SYN-CORR-SERVER',
          code: undefined,
          retryAfterSeconds: undefined,
        }),
      );
    const onRetry = vi.fn();

    wrap(
      <ApiPage resource={{ label: 'Synthetic rows', load, deps: [] }} actions={{ onRetry }}>
        {rows}
      </ApiPage>,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy());
    expect(load).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('wires conflict Compare/Reload/Copy to distinct handlers and preserves typed draft text', async () => {
    installMatchMedia('medium');
    const onCompare = vi.fn();
    const onCopy = vi.fn();
    const onReload = vi.fn();

    wrap(
      <>
        <label htmlFor="draft">Draft note</label>
        <input id="draft" aria-label="Draft note" defaultValue="typed-local-draft" />
        <ApiPage
          resource={{
            label: 'Synthetic rows',
            load: () =>
              Promise.reject(
                new TransportError('conflict', {
                  correlationId: 'SYN-CORR-CONFLICT',
                  code: undefined,
                  retryAfterSeconds: undefined,
                }),
              ),
            deps: [],
          }}
          actions={{ onCompare, onCopy, onReload }}
        >
          {rows}
        </ApiPage>
      </>,
    );

    await waitFor(() => expect(screen.getByText('This record changed')).toBeTruthy());
    const draft = screen.getByLabelText('Draft note');
    expect(draft).toHaveProperty('value', 'typed-local-draft');

    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();
    expect(onCopy).not.toHaveBeenCalled();
    expect(draft).toHaveProperty('value', 'typed-local-draft');

    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();
    expect(draft).toHaveProperty('value', 'typed-local-draft');

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenCalledTimes(1);
    // Draft remains in the DOM after compare/copy/reload actions; only the
    // owning screen decides when to replace it after an explicit reload.
    expect(draft).toHaveProperty('value', 'typed-local-draft');
  });

  it('calls onSessionExpired once per error instance and onSignIn once per click without re-notifying', async () => {
    installMatchMedia('compact');
    const onSessionExpired = vi.fn();
    const onSignIn = vi.fn();
    const error = new TransportError('session-expired', {
      correlationId: 'SYN-CORR-SESSION',
      code: undefined,
      retryAfterSeconds: undefined,
    });

    const view = wrap(
      <ApiPage
        resource={{ label: 'Synthetic rows', load: () => Promise.reject(error), deps: [] }}
      >
        {rows}
      </ApiPage>,
      { sessionExpired: onSessionExpired, onSignIn },
    );

    await waitFor(() => expect(screen.getByText('Your session has expired')).toBeTruthy());
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    // Re-render with the same error instance must not notify again.
    view.rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <SessionContext.Provider value={{ onSessionExpired, onSignIn }}>
            <ApiPage
              resource={{ label: 'Synthetic rows', load: () => Promise.reject(error), deps: [] }}
            >
              {rows}
            </ApiPage>
          </SessionContext.Provider>
        </I18nProvider>
      </ThemeProvider>,
    );

    await waitFor(() => expect(screen.getByText('Your session has expired')).toBeTruthy());
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('prefers an explicit onSignIn action over SessionContext while keeping expiry notification single', async () => {
    installMatchMedia('expanded');
    const onSessionExpired = vi.fn();
    const contextSignIn = vi.fn();
    const explicitSignIn = vi.fn();

    wrap(
      <ApiPage
        resource={{
          label: 'Synthetic rows',
          load: () =>
            Promise.reject(
              new TransportError('session-expired', {
                correlationId: 'SYN-CORR-SESSION-2',
                code: undefined,
                retryAfterSeconds: undefined,
              }),
            ),
          deps: [],
        }}
        actions={{ onSignIn: explicitSignIn }}
      >
        {rows}
      </ApiPage>,
      { sessionExpired: onSessionExpired, onSignIn: contextSignIn },
    );

    await waitFor(() => expect(screen.getByText('Your session has expired')).toBeTruthy());
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(explicitSignIn).toHaveBeenCalledTimes(1);
    expect(contextSignIn).not.toHaveBeenCalled();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });
});
