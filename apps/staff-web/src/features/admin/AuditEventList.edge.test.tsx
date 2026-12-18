import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { formatInstant } from '../../i18n/format';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { AuditEventList } from './AuditEventList';
import type { AuditEvent } from './domain';
import { alphaOrganizationId } from './fixtures';
import { adminText } from './messages';
import { must } from '../../../tests/must';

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

const longMixed =
  'Synthetic audit value مريض-١٢٣ ليلى Haddad ' +
  'very-long-field-'.repeat(20) +
  ' نهاية-النص';

function eventWithLongFields(): AuditEvent {
  return {
    organizationId: alphaOrganizationId,
    sequence: 99,
    actor: `actor ${longMixed}`,
    purpose: `purpose ${longMixed}`,
    scope: `scope ${longMixed}`,
    correlationId: `corr-${longMixed}`,
    action: `ACTION_${longMixed}`,
    resourceId: `resource-${longMixed}`,
    outcome: 'SUCCESS',
    occurredAt: '2026-03-08T06:30:00Z',
    previousHash: '',
    hash: '',
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AuditEventList edge cases', () => {
  it('renders very long Arabic/mixed-script text in every string field', () => {
    const event = eventWithLongFields();
    wrap(
      <AuditEventList
        events={[event]}
        organizationId={alphaOrganizationId}
        showChain={false}
      />,
    );

    expect(screen.getByRole('table', { name: adminText('en', 'auditEvents') })).toBeTruthy();
    expect(screen.getByText(event.actor)).toBeTruthy();
    expect(screen.getByText(event.purpose)).toBeTruthy();
    expect(screen.getByText(event.scope)).toBeTruthy();
    expect(screen.getByText(event.correlationId)).toBeTruthy();
    expect(screen.getByText(event.action)).toBeTruthy();
    expect(screen.getByText(event.resourceId)).toBeTruthy();
  });

  it('renders Arabic locale with RTL direction and Arabic labels', () => {
    const event = eventWithLongFields();
    wrap(
      <AuditEventList events={[event]} organizationId={alphaOrganizationId} showChain={false} />,
      'ar',
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('table', { name: adminText('ar', 'auditEvents') })).toBeTruthy();
    expect(screen.getByText(adminText('ar', 'outcomeSuccess'))).toBeTruthy();
    // Mixed-script value is still rendered under Arabic locale.
    expect(screen.getByText(event.actor)).toBeTruthy();
    expect(screen.getByText(event.purpose)).toBeTruthy();
  });

  it('shows word labels and glyphs for every outcome, not color only', () => {
    const base: Omit<AuditEvent, 'sequence' | 'outcome' | 'correlationId'> = {
      organizationId: alphaOrganizationId,
      actor: 'Synthetic actor',
      purpose: 'Synthetic purpose',
      scope: 'Synthetic scope',
      action: 'CONFIG_CREATE',
      resourceId: 'synthetic-config',
      occurredAt: '2026-03-08T06:30:00Z',
      previousHash: '',
      hash: '',
    };
    const events: AuditEvent[] = [
      { ...base, sequence: 1, outcome: 'SUCCESS', correlationId: 'corr-success' },
      { ...base, sequence: 2, outcome: 'DENIED', correlationId: 'corr-denied' },
      { ...base, sequence: 3, outcome: 'NOT_FOUND', correlationId: 'corr-not-found' },
      { ...base, sequence: 4, outcome: 'CONFLICT', correlationId: 'corr-conflict' },
    ];

    wrap(<AuditEventList events={events} organizationId={alphaOrganizationId} showChain={false} />);

    // Word labels (not color-only) for each outcome.
    expect(screen.getByText(adminText('en', 'outcomeSuccess'))).toBeTruthy();
    expect(screen.getByText(adminText('en', 'outcomeDenied'))).toBeTruthy();
    expect(screen.getByText(adminText('en', 'outcomeNotFound'))).toBeTruthy();
    expect(screen.getByText(adminText('en', 'outcomeConflict'))).toBeTruthy();

    // Shape/glyph cues accompany the words.
    expect(screen.getByText('✓')).toBeTruthy();
    expect(screen.getByText('×')).toBeTruthy();
    expect(screen.getByText('?')).toBeTruthy();
    expect(screen.getByText('!')).toBeTruthy();
  });

  it('reveals UTC instant on keyboard focus and hides it on blur', () => {
    const events: AuditEvent[] = [
      {
        organizationId: alphaOrganizationId,
        sequence: 1,
        actor: 'Synthetic actor',
        purpose: 'Synthetic purpose',
        scope: 'Synthetic scope',
        correlationId: 'synthetic-corr',
        action: 'CONFIG_CREATE',
        resourceId: 'synthetic-config',
        outcome: 'SUCCESS',
        occurredAt: '2026-03-08T06:30:00Z',
        previousHash: '',
        hash: '',
      },
      {
        organizationId: alphaOrganizationId,
        sequence: 2,
        actor: 'Synthetic actor 2',
        purpose: 'Synthetic purpose 2',
        scope: 'Synthetic scope 2',
        correlationId: 'synthetic-corr-2',
        action: 'CONFIG_APPROVE',
        resourceId: 'synthetic-config-2',
        outcome: 'NOT_FOUND',
        occurredAt: '',
        previousHash: '',
        hash: '',
      },
    ];

    wrap(<AuditEventList events={events} organizationId={alphaOrganizationId} showChain={false} />);

    const visible = formatInstant('2026-03-08T06:30:00Z', 'UTC', 'en');
    const time = screen.getByText(visible);
    expect(screen.queryByText(`UTC: ${visible}`)).toBeNull();

    fireEvent.focus(time);
    const hint = screen.getByText(`UTC: ${visible}`);
    expect(hint).toBeTruthy();
    expect(time.getAttribute('aria-describedby')).toBe('audit-utc-1');

    fireEvent.blur(time);
    expect(screen.queryByText(`UTC: ${visible}`)).toBeNull();
    expect(time.getAttribute('aria-describedby')).toBeNull();

    // Unknown instant renders the neutral "unknown" label (no invented time).
    const unknown = screen.getAllByText(adminText('en', 'unknown'));
    expect(unknown.length).toBeGreaterThan(0);
    const unknownTime = must(unknown[0]);
    fireEvent.focus(unknownTime);
    expect(screen.getByText(`UTC: ${adminText('en', 'unknown')}`)).toBeTruthy();
    fireEvent.blur(unknownTime);
  });

  it('shows neutral no-events state without a tamper claim', () => {
    wrap(<AuditEventList events={[]} organizationId={alphaOrganizationId} />);

    expect(screen.getByText(adminText('en', 'noEvents'))).toBeTruthy();
    expect(screen.getByText(adminText('en', 'chainNotApplicable'))).toBeTruthy();
    expect(screen.queryByText(adminText('en', 'chainNotVerified'))).toBeNull();
    expect(screen.queryByText(adminText('en', 'chainBrokenHint'))).toBeNull();
  });
});

describe('AuditEventList edge cases (compact layout)', () => {
  it('renders the compact card layout with long mixed-script values and UTC focus hint', () => {
    installMatchMedia('compact');
    const deniedEvent: AuditEvent = { ...eventWithLongFields(), outcome: 'DENIED', sequence: 99 };
    const successEvent: AuditEvent = {
      ...eventWithLongFields(),
      outcome: 'SUCCESS',
      sequence: 100,
      correlationId: `corr-success-${longMixed}`,
      occurredAt: '2026-03-08T07:00:00Z',
    };
    wrap(
      <AuditEventList
        events={[deniedEvent, successEvent]}
        organizationId={alphaOrganizationId}
        showChain={false}
      />,
    );

    // Compact layout renders the card list (no table).
    expect(screen.queryByRole('table', { name: adminText('en', 'auditEvents') })).toBeNull();
    const list = screen.getByRole('list', { name: adminText('en', 'auditEvents') });
    expect(list).toBeTruthy();

    // Every string field is present in the card layout.
    expect(screen.getAllByText(deniedEvent.actor).length).toBeGreaterThan(0);
    expect(screen.getAllByText(deniedEvent.purpose).length).toBeGreaterThan(0);
    expect(screen.getAllByText(deniedEvent.scope).length).toBeGreaterThan(0);
    expect(screen.getByText(deniedEvent.correlationId)).toBeTruthy();
    expect(screen.getAllByText(deniedEvent.action).length).toBeGreaterThan(0);
    expect(screen.getAllByText(deniedEvent.resourceId).length).toBeGreaterThan(0);

    // Outcome shows word + glyph (not color only) in card layout for both tone branches.
    expect(screen.getByText(adminText('en', 'outcomeDenied'))).toBeTruthy();
    expect(screen.getByText('×')).toBeTruthy();
    expect(screen.getByText(adminText('en', 'outcomeSuccess'))).toBeTruthy();
    expect(screen.getByText('✓')).toBeTruthy();

    // UTC hint remains keyboard-reachable in compact layout.
    const visible = formatInstant(deniedEvent.occurredAt, 'UTC', 'en');
    const time = screen.getAllByText(visible)[0];
    expect(time).toBeTruthy();
    fireEvent.focus(must(time));
    expect(screen.getByText(`UTC: ${visible}`)).toBeTruthy();
    fireEvent.blur(must(time));
    expect(screen.queryByText(`UTC: ${visible}`)).toBeNull();
  });

  it('shows neutral empty state in compact card layout', () => {
    installMatchMedia('compact');
    wrap(<AuditEventList events={[]} organizationId={alphaOrganizationId} />);

    expect(screen.getByRole('list', { name: adminText('en', 'auditEvents') })).toBeTruthy();
    expect(screen.getByText(adminText('en', 'noEvents'))).toBeTruthy();
    expect(screen.getByText(adminText('en', 'chainNotApplicable'))).toBeTruthy();
    expect(screen.queryByText(adminText('en', 'chainNotVerified'))).toBeNull();
  });
});
