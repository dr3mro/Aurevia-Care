/**
 * Browser entry point for the staff web. It mounts the supported application or a
 * plain unsupported-client notice, and re-evaluates support when the viewport changes.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isSupportedBrowser } from './features/system/browserSupport';
import { UnsupportedBrowserPage } from './features/system/UnsupportedBrowserPage';
import { I18nProvider } from './i18n/I18nProvider';
import { ThemeProvider } from './theme/ThemeProvider';
import './theme/responsive.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root is required');
}

const root = createRoot(container);

/**
 * Choose the entry tree for the current client.
 *
 * A supported browser mounts the full application. An unsupported client receives only
 * the translated plain notice wrapped in theme and i18n providers, never application
 * data or authenticated screens, so unsupported browsers fail closed.
 *
 * This function is also the resize/orientation handler. Support is decided by
 * {@link isSupportedBrowser} (user-agent policy and the 320 px minimum width floor), so
 * the decision is re-evaluated when the viewport changes. A tablet can report transient
 * intermediate widths while rotating; re-rendering keeps the supported app mounted unless
 * the width actually falls below the supported floor, so a transient width change does
 * not swap the app for the unsupported page.
 */
const renderEntry = (): void => {
  const content = isSupportedBrowser(navigator.userAgent, window.innerWidth) ? (
    <App />
  ) : (
    <ThemeProvider>
      <I18nProvider>
        <UnsupportedBrowserPage />
      </I18nProvider>
    </ThemeProvider>
  );
  root.render(<StrictMode>{content}</StrictMode>);
};

// Check before the first mount and again whenever the viewport can change. The
// 320 px support floor means a tablet rotating through intermediate widths stays
// supported, so a transient width never swaps the app for the unsupported page.
renderEntry();
window.addEventListener('resize', renderEntry);
window.addEventListener('orientationchange', renderEntry);
