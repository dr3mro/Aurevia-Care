import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate } from '../../app/router';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import type { Breakpoint } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { NotFoundPage } from './NotFoundPage';

vi.mock('../../app/router', () => ({ navigate: vi.fn() }));

/**
 * Install a deterministic `matchMedia` stand-in for one layout band. The
 * responsive hooks only read the two `min-width` queries and the coarse-pointer
 * query; an unlisted query never matches. No viewport is measured in jsdom.
 */
function installMatchMedia(breakpoint: Breakpoint): void {
  const matches: Record<string, boolean> = {
    [BREAKPOINT_MEDIA_QUERIES.medium]: breakpoint !== 'compact',
    [BREAKPOINT_MEDIA_QUERIES.expanded]: breakpoint === 'expanded',
    '(pointer: coarse)': breakpoint === 'compact',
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

/** Render the data-free notice under the providers it needs, in one locale. */
function renderNotice(locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <NotFoundPage />
      </I18nProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotFoundPage edge cases (WEB-09, UX-01)', () => {
  it('renders Arabic title, detail and action with RTL document direction and no local direction override', () => {
    installMatchMedia('compact');
    const view = renderNotice('ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    const region = screen.getByRole('region', { name: 'الصفحة غير موجودة' });
    expect(region).toBeTruthy();
    expect(region.getAttribute('style')).not.toContain('direction:');

    const heading = screen.getByRole('heading', { level: 1, name: 'الصفحة غير موجودة' });
    expect(heading.textContent).toBe('الصفحة غير موجودة');

    expect(
      screen.getByText('الصفحة التي طلبتها غير موجودة. عد إلى الصفحة الرئيسية للمتابعة.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'الصفحة الرئيسية' })).toBeTruthy();

    const page = heading.closest('.page')?.parentElement?.closest('.page');
    if (!page) {
      throw new Error('not-found notice is not inside a responsive page wrapper');
    }
    expect(page.getAttribute('style')).not.toContain('direction:');

    view.unmount();
  });

  it('keeps long text wrappable and start-aligned on the page, heading, detail and action', () => {
    installMatchMedia('compact');
    const view = renderNotice('en');

    const heading = screen.getByRole('heading', { level: 1, name: 'Page not found' });
    const page = heading.closest('.page')?.parentElement?.closest('.page');
    if (!page) {
      throw new Error('not-found notice is not inside a responsive page wrapper');
    }

    const pageStyle = page.getAttribute('style') ?? '';
    expect(pageStyle).toContain('overflow-wrap: anywhere');
    expect(pageStyle).toContain('text-align: start');

    const section = screen.getByRole('region', { name: 'Page not found' });
    const sectionStyle = section.getAttribute('style') ?? '';
    expect(sectionStyle).toContain('overflow-wrap: anywhere');
    expect(sectionStyle).toContain('text-align: start');

    const headingStyle = heading.getAttribute('style') ?? '';
    expect(headingStyle).toContain('overflow-wrap: anywhere');
    expect(headingStyle).toContain('white-space: normal');

    const detail = screen.getByText(
      'The page you requested does not exist. Go home to continue.',
    );
    const detailStyle = detail.getAttribute('style') ?? '';
    expect(detailStyle).toContain('overflow-wrap: anywhere');
    expect(detailStyle).toContain('white-space: normal');

    const action = screen.getByRole('button', { name: 'Go home' });
    const actionStyle = action.getAttribute('style') ?? '';
    expect(actionStyle).toContain('overflow-wrap: anywhere');
    expect(actionStyle).toContain('white-space: normal');

    view.unmount();
  });

  it('keeps the single Go home action keyboard-focusable and navigates home on activation', () => {
    installMatchMedia('compact');
    const view = renderNotice('en');

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);

    const home = buttons[0] as HTMLButtonElement;
    expect(home.getAttribute('tabindex')).toBeNull();
    expect(home.disabled).toBe(false);

    home.focus();
    expect(document.activeElement).toBe(home);

    fireEvent.click(home);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/');

    view.unmount();
  });
});
