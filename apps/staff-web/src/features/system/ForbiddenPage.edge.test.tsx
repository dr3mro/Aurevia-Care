import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ForbiddenPage } from './ForbiddenPage';
import { systemText } from './messages';

function element(ui: ReactElement, locale: Locale = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>
  );
}

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(element(ui, locale));
}

describe('ForbiddenPage edge cases', () => {
  it('renders the forbidden state in Arabic with right-to-left layout and visible words', () => {
    wrap(<ForbiddenPage />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('heading', { name: stateViewText('ar', 'forbidden') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('ar', 'forbiddenDetail'))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: systemText('ar', 'goHome') }),
    ).toBeTruthy();
  });

  it('renders the forbidden state in English with words, not only colour', () => {
    wrap(<ForbiddenPage />);

    expect(document.documentElement.lang).toBe('en');
    expect(
      screen.getByRole('heading', { name: stateViewText('en', 'forbidden') }),
    ).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: systemText('en', 'goHome') }),
    ).toBeTruthy();
  });

  it('navigates home when Go home is activated', () => {
    window.history.pushState(null, '', '/forbidden');
    wrap(<ForbiddenPage />);

    fireEvent.click(screen.getByRole('button', { name: systemText('en', 'goHome') }));

    expect(window.location.pathname).toBe('/');
  });
});
