import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { directionFor, message } from './format';
import type { ScriptDirection } from './format';
import type { Locale, MessageKey } from './messages';

/** Locale state and translation helpers exposed to the staff shell. */
export interface I18nContextValue {
  /** Active locale. */
  locale: Locale;
  /** Text direction derived from the active locale (`rtl` for Arabic). */
  direction: ScriptDirection;
  /** Sets the active locale explicitly. */
  setLocale: (locale: Locale) => void;
  /** Toggles between supported locales for the shell language control. */
  toggleLocale: () => void;
  /** Resolves a message key for the active locale. */
  t: (key: MessageKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/** Owns the active locale and keeps the document language/direction in sync. */
export function I18nProvider({
  children,
  initialLocale = 'en',
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  useEffect(() => {
    // Keep the document root in sync so native controls, CSS direction, and
    // screen readers follow the active locale without per-component overrides.
    document.documentElement.lang = locale;
    document.documentElement.dir = directionFor(locale);
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      direction: directionFor(locale),
      setLocale,
      toggleLocale: () => setLocale((current) => (current === 'en' ? 'ar' : 'en')),
      t: (key) => message(locale, key),
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Read locale state; fails closed when no provider is mounted. */
export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return context;
}
