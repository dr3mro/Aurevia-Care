import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { navigate } from '../../app/router';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SessionExpiredPage } from './SessionExpiredPage';

vi.mock('../../app/router', () => ({ navigate: vi.fn() }));

const navigateMock = vi.mocked(navigate);

/** Renders the page inside the same provider harness as other staff-web edge tests. */
function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  navigateMock.mockReset();
});

describe('SessionExpiredPage edge cases (WEB-09, UX-01)', () => {
  it('renders Arabic session-expired content in RTL with a semantic alert (not colour-only)', () => {
    wrap(<SessionExpiredPage />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: stateViewText('ar', 'sessionExpired') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('ar', 'sessionExpiredDetail'))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: stateViewText('ar', 'signIn') }),
    ).toBeTruthy();
  });

  it('renders English session-expired content as a worded alert state', () => {
    wrap(<SessionExpiredPage />, 'en');

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: stateViewText('en', 'sessionExpired') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: stateViewText('en', 'signIn') }),
    ).toBeTruthy();
  });

  it('routes sign-in activation to home (real page behavior)', () => {
    wrap(<SessionExpiredPage />, 'en');

    const signIn = screen.getByRole('button', { name: stateViewText('en', 'signIn') });
    fireEvent.click(signIn);

    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenCalledWith('/');
  });
});
