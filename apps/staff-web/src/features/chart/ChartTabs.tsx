import { useState } from 'react';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import type { ChartMessageKey } from './messages';
import { chartText } from './messages';

/** The routed chart sections, in reading order (CLN-03, WEB-09). */
export const CHART_TABS: readonly ChartMessageKey[] = [
  'overview',
  'notes',
  'orders',
  'prescriptions',
  'results',
  'documents',
];

/** A tab key that can be selected in the chart workspace. */
export type ChartTabKey = (typeof CHART_TABS)[number];

/** Props for the chart section row. */
export interface ChartTabsProps {
  locale: Locale;
  /** Controlled active tab; omit for local uncontrolled state. */
  active?: ChartTabKey;
  /** Called when a tab is selected; omit for local uncontrolled state. */
  onSelect?: (tab: ChartTabKey) => void;
}

/**
 * Present the routed chart section row. When controlled by the chart page the
 * selection drives which tab panel is mounted; uncontrolled it keeps local UI
 * state so synthetic previews remain operable without a route.
 */
export function ChartTabs({ locale, active: controlledActive, onSelect }: ChartTabsProps) {
  const { tokens } = useTheme();
  const [localActive, setLocalActive] = useState<ChartTabKey>('overview');
  const active = controlledActive ?? localActive;
  return (
    <nav
      className="page"
      aria-label={chartText(locale, 'chartTabs')}
      data-part="chart-tabs"
      style={{
        maxInlineSize: 'none',
        display: 'flex',
        flexWrap: 'wrap',
        gap: tokens.spacing.md,
        background: tokens.background,
        color: tokens.foreground,
      }}
    >
      {CHART_TABS.map((key) => {
        const current = active === key;
        return (
          <button
            key={key}
            type="button"
            className="touch"
            aria-current={current ? 'page' : undefined}
            onClick={() => {
              setLocalActive(key);
              onSelect?.(key);
            }}
            style={{
              border: 'none',
              borderBlockEnd: current ? `3px solid ${tokens.accent}` : `1px solid ${tokens.border}`,
              background: tokens.background,
              color: current ? tokens.accent : tokens.foreground,
              paddingBlock: tokens.spacing.sm,
              paddingInline: tokens.spacing.md,
              cursor: 'pointer',
              textAlign: 'start',
            }}
          >
            {chartText(locale, key)}
          </button>
        );
      })}
    </nav>
  );
}
