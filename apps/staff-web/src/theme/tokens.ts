/** Available presentation themes. */
export type ThemeMode = 'light' | 'dark';

/** One status tone: reinforcement only, never the sole carrier of meaning. */
export interface StatusTone {
  surface: string;
  border: string;
  text: string;
}

/** Visible design tokens shared by the staff-web primitives. */
export interface ThemeTokens {
  background: string;
  foreground: string;
  border: string;
  accent: string;
  focusRing: string;
  /**
   * Status tones from the token contract (3.3). Every surface using these
   * must also carry a text label and a distinct glyph (WCAG 1.4.1).
   */
  status: {
    critical: StatusTone;
    warning: StatusTone;
    success: StatusTone;
    info: StatusTone;
  };
  spacing: { sm: string; md: string; lg: string };
}

const light: ThemeTokens = {
  background: '#ffffff',
  foreground: '#152033',
  border: '#6b7280',
  accent: '#0b5cab',
  focusRing: '0 0 0 3px #ffbf47',
  status: {
    critical: { surface: '#fdecea', border: '#b3261e', text: '#a4271f' },
    warning: { surface: '#fff4d6', border: '#8a6100', text: '#6b4a00' },
    success: { surface: '#e8f7ee', border: '#1f7a44', text: '#14532d' },
    info: { surface: '#e8f1fb', border: '#1b5fa8', text: '#103f77' },
  },
  spacing: { sm: '4px', md: '8px', lg: '16px' },
};

const dark: ThemeTokens = {
  background: '#111827',
  foreground: '#f3f6fb',
  border: '#7c8ca3',
  accent: '#7db3ff',
  focusRing: '0 0 0 3px #ffbf47',
  status: {
    critical: { surface: '#3b1714', border: '#ff897d', text: '#ffb4ab' },
    warning: { surface: '#332506', border: '#e0a800', text: '#ffd88a' },
    success: { surface: '#0e2a19', border: '#52c07c', text: '#9fe3b4' },
    info: { surface: '#0f2137', border: '#6ba6ea', text: '#a9cdf7' },
  },
  spacing: { sm: '4px', md: '8px', lg: '16px' },
};

/** Resolve a consistent token set for the requested theme mode. */
export function themeTokens(mode: ThemeMode): ThemeTokens {
  return mode === 'light' ? light : dark;
}
