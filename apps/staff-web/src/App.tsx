import { AppShell } from './app/AppShell';
import { RouterProvider } from './app/router';
import { routes } from './app/routes';
import { I18nProvider } from './i18n/I18nProvider';
import { ThemeProvider } from './theme/ThemeProvider';

const patterns = routes.map((route) => route.pattern);

/**
 * Staff web root component that composes the global providers around the routed shell.
 *
 * Provider order is intentional: theme tokens and CSS variables are supplied first, then
 * locale/direction/formatting context, then route matching, so every screen renders with
 * the active theme and translation context. The router receives the static route patterns
 * and mounts {@link AppShell} as the application shell and page outlet.
 *
 * @returns The provider-wrapped staff web application tree.
 */
export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <RouterProvider patterns={patterns}>
          <AppShell />
        </RouterProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
