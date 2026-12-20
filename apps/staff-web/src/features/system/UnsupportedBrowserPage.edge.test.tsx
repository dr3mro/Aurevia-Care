import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import type { Breakpoint } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { systemMessages } from './messages';
import { UnsupportedBrowserPage } from './UnsupportedBrowserPage';

const BREAKPOINTS: readonly Breakpoint[] = ['compact', 'medium', 'expanded'];

/**
 * Install a deterministic `matchMedia` stand-in for one layout band.
 *
 * `useBreakpoint` reads only the two `min-width` queries, so an absent query
 * never matches. This keeps the layout band stable in jsdom without measuring
 * pixels (WEB-07).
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

/** Render the unsupported-browser page under the providers the entry point supplies. */
function renderPage(locale: Locale, breakpoint: Breakpoint) {
  installMatchMedia(breakpoint);
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <UnsupportedBrowserPage />
      </I18nProvider>
    </ThemeProvider>,
  );
}

/** The responsive page wrapper that owns layout and safe-area padding. */
function pageWrapper(): HTMLElement {
  const wrapper = document.querySelector('div.page[data-breakpoint]');
  if (!(wrapper instanceof HTMLElement)) {
    throw new Error('UnsupportedBrowserPage has no responsive page wrapper');
  }
  return wrapper;
}

const originalLocation = window.location;

afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
  vi.unstubAllGlobals();
});

describe('UnsupportedBrowserPage edge cases (WEB-07, WEB-09, UX-01)', () => {
  it('renders Arabic text in every visible field under RTL with wrapping guards and no direction override', () => {
    renderPage('ar', 'compact');

    // Document direction comes from the i18n provider; no subtree override.
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    // Every visible field renders the real Arabic string (title, detail, action).
    const heading = screen.getByRole('heading', {
      level: 1,
      name: systemMessages.ar.unsupportedTitle,
    });
    const detail = screen.getByText(systemMessages.ar.unsupportedDetail);
    const action = screen.getByRole('button', { name: systemMessages.ar.goHome });
    expect(heading).toBeTruthy();
    expect(detail).toBeTruthy();
    expect(action).toBeTruthy();

    // The page wrapper keeps long/mixed-script text inside the inline space
    // with logical properties (no physical left/right padding or margin).
    const wrapper = pageWrapper();
    const wrapperStyle = wrapper.getAttribute('style') ?? '';
    expect(wrapperStyle).toContain('overflow-wrap: anywhere');
    expect(wrapperStyle).toContain('text-align: start');
    expect(wrapperStyle).toContain('min-inline-size: 0');
    expect(wrapperStyle).not.toMatch(/padding-left|padding-right|margin-left|margin-right/);
    expect(wrapperStyle).not.toContain('direction: rtl');
    expect(wrapperStyle).not.toContain('direction:ltr');
    expect(wrapper.getAttribute('dir')).toBeNull();

    // The inner content wrapper also carries the same wrapping guards.
    const inner = wrapper.querySelector('div[style]');
    if (!(inner instanceof HTMLElement)) {
      throw new Error('UnsupportedBrowserPage has no inner content wrapper');
    }
    const innerStyle = inner.getAttribute('style') ?? '';
    expect(innerStyle).toContain('overflow-wrap: anywhere');
    expect(innerStyle).toContain('text-align: start');
    expect(innerStyle).toContain('min-inline-size: 0');

    // The notice heading and detail keep normal wrapping (no ellipsis/nowrap clip).
    const headingStyle = heading.getAttribute('style') ?? '';
    const detailStyle = detail.getAttribute('style') ?? '';
    expect(headingStyle).toContain('overflow-wrap: anywhere');
    expect(headingStyle).toContain('white-space: normal');
    expect(detailStyle).toContain('overflow-wrap: anywhere');
    expect(detailStyle).toContain('white-space: normal');
  });

  it('keeps wrapping guards on every visible field across breakpoints for the fixed long/mixed strings', () => {
    // The page renders fixed messages (no user input). These assertions prove the
    // real CSS guards that prevent horizontal overflow for long English/Arabic
    // strings at each layout band (WEB-07, UX-01).
    for (const breakpoint of BREAKPOINTS) {
      const view = renderPage('en', breakpoint);
      const wrapper = pageWrapper();
      expect(wrapper.getAttribute('data-breakpoint')).toBe(breakpoint);

      const heading = screen.getByRole('heading', {
        level: 1,
        name: systemMessages.en.unsupportedTitle,
      });
      const detail = screen.getByText(systemMessages.en.unsupportedDetail);
      const action = screen.getByRole('button', { name: systemMessages.en.goHome });

      for (const element of [wrapper, heading, detail]) {
        const style = element.getAttribute('style') ?? '';
        expect(style).toContain('overflow-wrap: anywhere');
      }
      expect(wrapper.getAttribute('style') ?? '').toContain('text-align: start');
      expect((heading.getAttribute('style') ?? '')).toContain('white-space: normal');
      expect((detail.getAttribute('style') ?? '')).toContain('white-space: normal');

      // Single action only; no form/request/navigation controls.
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(action.tagName).toBe('BUTTON');
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(screen.queryByRole('link')).toBeNull();
      expect(wrapper.querySelector('form')).toBeNull();

      view.unmount();
      vi.unstubAllGlobals();
    }
  });

  it('double-clicking Go home calls the document-load action twice (no dedupe/request guard exists)', () => {
    const assign = vi.fn<(url: string | URL) => void>();
    // Replace location with a minimal object exposing only assign, so the test
    // controls the real document-load seam without spreading the Location instance.
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { assign },
    });
    installMatchMedia('compact');

    render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <UnsupportedBrowserPage />
        </I18nProvider>
      </ThemeProvider>,
    );

    const action = screen.getByRole('button', { name: systemMessages.en.goHome });
    fireEvent.click(action);
    fireEvent.click(action);

    // Actual behavior: assignHomeLocation has no dedupe, so each click triggers a document load.
    expect(assign).toHaveBeenCalledTimes(2);
    expect(assign).toHaveBeenNthCalledWith(1, '/');
    expect(assign).toHaveBeenNthCalledWith(2, '/');
  });
});
