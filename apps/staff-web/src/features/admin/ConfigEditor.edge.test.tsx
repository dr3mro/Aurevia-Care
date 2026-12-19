import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ConfigEditor } from './ConfigEditor';
import {
  adminAnchorCivilDate,
  adminConfigurationKey,
  alphaOrganizationId,
  syntheticConfigurations,
} from './fixtures';
import { adminText } from './messages';

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

describe('ConfigEditor edge cases', () => {
  const baseProps = {
    entries: syntheticConfigurations,
    organizationId: alphaOrganizationId,
    configKey: adminConfigurationKey,
    anchorCivilDate: adminAnchorCivilDate,
  };

  it('shows long and Arabic/mixed-script values in every editable field and table content under RTL', () => {
    const longMixedValue = 'سجل-موظف-ألفا/' + 'LONG-'.repeat(20) + 'ערך-סופי/omega';
    const longMixedApprover = 'موافق-أول-' + 'A'.repeat(40) + '-س';
    const entries = [
      {
        organizationId: alphaOrganizationId,
        key: adminConfigurationKey,
        facilityCode: 'MAIN',
        version: 1,
        value: longMixedValue,
        effectiveFrom: '2026-03-01',
        approved: true,
        approver: longMixedApprover,
      },
    ];

    wrap(<ConfigEditor {...baseProps} entries={entries} onPropose={vi.fn()} />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('region', { name: adminText('ar', 'configurationEditor') }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: adminText('ar', 'propose') })).toBeTruthy();
    expect(screen.getByText(longMixedValue)).toBeTruthy();
    expect(screen.getByText(longMixedApprover)).toBeTruthy();

    const proposedValue = screen.getByLabelText<HTMLInputElement>(adminText('ar', 'proposedValue'));
    const effectiveFrom = screen.getByLabelText<HTMLInputElement>(adminText('ar', 'effectiveFrom'));
    const typedLongMixedValue = 'مقترح-جديد/' + 'X'.repeat(30) + '/final-نهاية';
    const typedLongMixedDate = '2026-07-01-مراجعة';

    fireEvent.change(proposedValue, { target: { value: typedLongMixedValue } });
    fireEvent.change(effectiveFrom, { target: { value: typedLongMixedDate } });

    expect(proposedValue.value).toBe(typedLongMixedValue);
    expect(effectiveFrom.value).toBe(typedLongMixedDate);
  });

  it('keeps a long mixed-script draft visible when propose returns false', () => {
    const onPropose = vi.fn(() => false);
    wrap(<ConfigEditor {...baseProps} onPropose={onPropose} />);

    const longMixedValue = 'اقتراح-طويل/' + 'MIX-'.repeat(25) + '/נוסח-סופי';
    const value = screen.getByLabelText<HTMLInputElement>(adminText('en', 'proposedValue'));
    const effectiveFrom = screen.getByLabelText<HTMLInputElement>(adminText('en', 'effectiveFrom'));

    fireEvent.change(value, { target: { value: `  ${longMixedValue}  ` } });
    fireEvent.change(effectiveFrom, { target: { value: '2026-07-01' } });
    fireEvent.click(screen.getByRole('button', { name: adminText('en', 'propose') }));

    expect(onPropose).toHaveBeenCalledWith({
      value: longMixedValue,
      effectiveFrom: '2026-07-01',
    });
    expect(value.value).toBe(`  ${longMixedValue}  `);
    expect(effectiveFrom.value).toBe('2026-07-01');
  });

  it('does not throw or log console.error when an async propose resolves after unmount', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      let resolvePropose!: (accepted: boolean) => void;
      const onPropose = vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            resolvePropose = resolve;
          }),
      );

      const { unmount } = wrap(<ConfigEditor {...baseProps} onPropose={onPropose} />);

      fireEvent.change(screen.getByLabelText(adminText('en', 'proposedValue')), {
        target: { value: 'Synthetic async draft' },
      });
      fireEvent.change(screen.getByLabelText(adminText('en', 'effectiveFrom')), {
        target: { value: '2026-07-01' },
      });
      fireEvent.click(screen.getByRole('button', { name: adminText('en', 'propose') }));

      expect(onPropose).toHaveBeenCalledTimes(1);

      unmount();

      await act(async () => {
        resolvePropose(true);
        await Promise.resolve();
      });

      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
