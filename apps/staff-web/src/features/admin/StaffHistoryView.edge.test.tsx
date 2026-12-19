import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { I18nProvider } from '../../i18n/I18nProvider';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { must } from '../../../tests/must';
import { alphaOrganizationId } from './fixtures';
import { StaffHistoryView } from './StaffHistoryView';
import { adminText } from './messages';
import type { StaffHistoryEvent } from './domain';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Mount the view under the real providers with a chosen locale. */
function wrap(ui: ReactElement, locale: 'en' | 'ar' = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

/** Force the compact layout band by making both min-width queries fail. */
function forceCompact() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
  expect(BREAKPOINT_MEDIA_QUERIES.medium).toContain('768px');
}

const LONG_SUBJECT =
  'synthetic-subject-محمد-ألفا-very-long-mixed-script-value-'.repeat(4) + 'END';
const LONG_ACTOR = 'synthetic-actor-سارة-very-long-mixed-script-value-'.repeat(4) + 'END';
const LONG_ROLE = 'synthetic_role_محمد_long_mixed_script_'.repeat(4) + 'END';
const LONG_ARABIC_REASON =
  'سبب إنهاء طويل جدًا محمد mixed-script synthetic reason '.repeat(4) + 'نهاية';

/** Two synthetic events covering role-granted and deactivated rows with long/mixed-script fields. */
function longEvents(): readonly StaffHistoryEvent[] {
  return [
    {
      organizationId: alphaOrganizationId,
      subject: LONG_SUBJECT,
      sequence: 999999,
      kind: 'role_granted',
      actor: LONG_ACTOR,
      effectiveFrom: '2026-01-06T08:00:00Z',
      role: LONG_ROLE,
    },
    {
      organizationId: alphaOrganizationId,
      subject: LONG_SUBJECT,
      sequence: 1000000,
      kind: 'deactivated',
      actor: LONG_ACTOR,
      effectiveFrom: '2026-03-02T08:00:00Z',
      reason: LONG_ARABIC_REASON,
    },
  ];
}

describe('StaffHistoryView (edge cases)', () => {
  it('renders long mixed-script values in every field in the wide table with logical wrapping styles', () => {
    wrap(
      <StaffHistoryView
        events={longEvents()}
        organizationId={alphaOrganizationId}
        subject={LONG_SUBJECT}
        reasonLang="en"
      />,
    );

    const table = screen.getByRole('table', { name: adminText('en', 'staffHistory') });
    const rows = within(table).getAllByRole('row');
    const headerRow = must(rows[0]);
    const grantedRow = must(
      rows.find((row) => within(row).queryByRole('rowheader')?.textContent === '999999'),
    );
    const deactivatedRow = must(
      rows.find((row) => within(row).queryByRole('rowheader')?.textContent === '1000000'),
    );

    // Sequence (numeric field) renders correctly for large values.
    expect(within(grantedRow).getByRole('rowheader', { name: '999999' })).toBeTruthy();
    expect(within(deactivatedRow).getByRole('rowheader', { name: '1000000' })).toBeTruthy();

    // Subject, actor, grantor, role, reason carry the long/mixed-script values.
    expect(screen.getAllByText(LONG_SUBJECT).length).toBeGreaterThan(0);
    expect(within(grantedRow).getAllByText(LONG_ACTOR).length).toBeGreaterThan(0);
    // Grantor on a role_granted row is the actor.
    expect(within(grantedRow).getAllByText(LONG_ACTOR).length).toBeGreaterThan(1);
    expect(within(grantedRow).getByText(LONG_ROLE)).toBeTruthy();
    expect(within(deactivatedRow).getByText(LONG_ARABIC_REASON)).toBeTruthy();

    // Event labels render (localized, not long-text fields).
    expect(within(grantedRow).getByText(adminText('en', 'eventRoleGranted'))).toBeTruthy();
    expect(within(deactivatedRow).getByText(adminText('en', 'eventDeactivated'))).toBeTruthy();

    // Effective instant renders as a time element with machine-readable UTC datetime.
    expect(grantedRow.querySelector('time[datetime="2026-01-06T08:00:00Z"]')).toBeTruthy();
    expect(deactivatedRow.querySelector('time[datetime="2026-03-02T08:00:00Z"]')).toBeTruthy();

    // Deactivated row keeps not-applicable for grantor/role (coherent field mapping).
    expect(within(deactivatedRow).getAllByText(adminText('en', 'notApplicable')).length).toBe(2);

    // Logical wrapping styles are present on representative table cells/caption (RTL-safe).
    const headerCell = must(within(headerRow).getAllByRole('columnheader')[0]);
    expect(headerCell.style.overflowWrap).toBe('anywhere');
    expect(headerCell.style.whiteSpace).toBe('normal');
    expect(['0', '0px']).toContain(headerCell.style.minInlineSize);

    const dataCell = must(within(grantedRow).getAllByRole('cell')[0]);
    expect(dataCell.style.overflowWrap).toBe('anywhere');
    expect(dataCell.style.whiteSpace).toBe('normal');
    expect(['0', '0px']).toContain(dataCell.style.minInlineSize);

    const caption = must(table.querySelector('caption'));
    expect(caption.style.textAlign).toBe('start');
  });

  it('renders Arabic locale with RTL direction and Arabic/mixed-script deactivation reason', () => {
    wrap(
      <StaffHistoryView
        events={longEvents()}
        organizationId={alphaOrganizationId}
        subject={LONG_SUBJECT}
        reasonLang="ar"
      />,
      'ar',
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('table', { name: adminText('ar', 'staffHistory') })).toBeTruthy();

    // Arabic column labels render (representative uncovered delta over existing RTL test).
    expect(screen.getAllByText(adminText('ar', 'deactivationReason')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(adminText('ar', 'actor')).length).toBeGreaterThan(0);

    // Long Arabic/mixed-script reason renders under Arabic locale.
    expect(screen.getByText(LONG_ARABIC_REASON)).toBeTruthy();

    // Arabic not-applicable labels render for fields that do not apply on deactivated row.
    expect(screen.getAllByText(adminText('ar', 'notApplicable')).length).toBeGreaterThan(0);

    // Effective instant still carries machine-readable UTC datetime under RTL locale.
    expect(
      document.querySelector('time[datetime="2026-03-02T08:00:00Z"]'),
    ).toBeTruthy();
  });

  it('renders compact breakpoint as labelled card tables preserving all columns and values', () => {
    forceCompact();
    wrap(
      <StaffHistoryView
        events={longEvents()}
        organizationId={alphaOrganizationId}
        subject={LONG_SUBJECT}
        reasonLang="en"
      />,
    );

    const region = must(
      screen
        .getAllByRole('region', { name: adminText('en', 'staffHistory') })
        .find((element) => element.className.includes('card-list')),
    );
    expect(region.className).toContain('card-list');
    expect(
      must(screen.getByText(adminText('en', 'staffHistory')).closest('section')).getAttribute(
        'data-breakpoint',
      ),
    ).toBe('compact');

    // Compact renders per-event card tables, not the single wide table.
    expect(screen.queryByRole('table', { name: adminText('en', 'staffHistory') })).toBeNull();
    const cards = screen.getAllByRole('table');
    expect(cards).toHaveLength(2);

    // Each card caption names the sequence and event label.
    expect(
      screen.getByRole('table', {
        name: `${adminText('en', 'sequence')} 999999: ${adminText('en', 'eventRoleGranted')}`,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('table', {
        name: `${adminText('en', 'sequence')} 1000000: ${adminText('en', 'eventDeactivated')}`,
      }),
    ).toBeTruthy();

    // All 8 column labels are preserved as row headers in each card (8 x 2 events).
    const rowHeaders = screen.getAllByRole('rowheader');
    const labels = [
      adminText('en', 'sequence'),
      adminText('en', 'subject'),
      adminText('en', 'event'),
      adminText('en', 'actor'),
      adminText('en', 'grantor'),
      adminText('en', 'role'),
      adminText('en', 'effectiveAtUtc'),
      adminText('en', 'deactivationReason'),
    ];
    for (const label of labels) {
      expect(rowHeaders.filter((header) => header.textContent === label)).toHaveLength(2);
    }

    // Values remain visible in compact cards.
    expect(screen.getAllByText(LONG_SUBJECT).length).toBeGreaterThan(0);
    expect(screen.getAllByText(LONG_ACTOR).length).toBeGreaterThan(0);
    expect(screen.getByText(LONG_ROLE)).toBeTruthy();
    expect(screen.getByText(LONG_ARABIC_REASON)).toBeTruthy();
    expect(document.querySelector('time[datetime="2026-01-06T08:00:00Z"]')).toBeTruthy();
  });

  it('shows a defined empty state in the compact layout', () => {
    forceCompact();
    wrap(
      <StaffHistoryView
        events={[]}
        organizationId={alphaOrganizationId}
        subject="missing-subject"
      />,
    );

    expect(
      must(screen.getByText(adminText('en', 'staffHistory')).closest('section')).getAttribute(
        'data-breakpoint',
      ),
    ).toBe('compact');
    expect(screen.getByText(adminText('en', 'noHistory'))).toBeTruthy();
  });
});
