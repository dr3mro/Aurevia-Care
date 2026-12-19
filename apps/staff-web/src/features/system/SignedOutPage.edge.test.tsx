import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { must } from '../../../tests/must';
import { SignedOutPage } from './SignedOutPage';
import { systemText } from './messages';

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

/** Install a deterministic matchMedia stand-in for the requested band. */
function installMatchMedia(band: 'compact' | 'expanded'): void {
  const answers: Record<string, boolean> = {
    [BREAKPOINT_MEDIA_QUERIES.medium]: band !== 'compact',
    [BREAKPOINT_MEDIA_QUERIES.expanded]: band === 'expanded',
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: answers[query] ?? false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
  window.history.pushState(null, '', '/');
});

describe('SignedOutPage edge cases', () => {
  it('renders Arabic text in every field and sets RTL direction', () => {
    installMatchMedia('expanded');
    wrap(<SignedOutPage />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    const title = systemText('ar', 'signedOutTitle');
    const detail = systemText('ar', 'signedOutDetail');
    const action = systemText('ar', 'signIn');

    // All three fields render the Arabic copy (title, detail, action).
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(screen.getByText(detail)).toBeTruthy();
    expect(screen.getByRole('button', { name: action })).toBeTruthy();

    // The notice region is labelled by the same Arabic title.
    expect(screen.getByRole('region', { name: title })).toBeTruthy();
  });

  it('renders English fields and exposes wrap-safe layout markers', () => {
    installMatchMedia('expanded');
    wrap(<SignedOutPage />, 'en');

    const title = systemText('en', 'signedOutTitle');
    const detail = systemText('en', 'signedOutDetail');
    const action = systemText('en', 'signIn');

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(screen.getByText(detail)).toBeTruthy();
    expect(screen.getByRole('button', { name: action })).toBeTruthy();

    // Layout/breakpoint markers present on the page and notice (jsdom cannot
    // evaluate width media queries, so the attribute is the observable contract).
    const page = must(document.querySelector('[data-breakpoint="expanded"].page'));
    expect(page.getAttribute('data-breakpoint')).toBe('expanded');

    const notice = screen.getByRole('region', { name: title });
    expect(notice.getAttribute('data-breakpoint')).toBe('expanded');
    expect(notice.className).toContain('page');
    expect(notice.className).toContain('stack');

    // Wrap-safe inline styles keep long/mixed-script strings inside the inline
    // space (long-text-safe behavior present today, WEB-07/UX-01).
    expect(notice.style.overflowWrap).toBe('anywhere');
    expect(notice.style.minInlineSize).toBe('0');
    expect(notice.style.textAlign).toBe('start');

    const heading = screen.getByRole('heading', { level: 1, name: title });
    expect(heading.style.overflowWrap).toBe('anywhere');
    expect(heading.style.whiteSpace).toBe('normal');

    const detailEl = screen.getByText(detail);
    expect(detailEl.style.overflowWrap).toBe('anywhere');
    expect(detailEl.style.whiteSpace).toBe('normal');
  });

  it('navigates home on a single sign-in action', () => {
    installMatchMedia('expanded');
    window.history.pushState(null, '', '/signed-out');
    wrap(<SignedOutPage />, 'en');

    fireEvent.click(screen.getByRole('button', { name: systemText('en', 'signIn') }));

    expect(window.location.pathname).toBe('/');
  });
});
