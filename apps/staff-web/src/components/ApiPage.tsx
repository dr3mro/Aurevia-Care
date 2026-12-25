import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { TransportError } from '../api/transport';
import { useApi } from '../api/useApi';
import type { ApiLoader } from '../api/useApi';
import { useBreakpoint } from '../theme/useBreakpoint';
import { useSession } from './SessionContext';
import type { SessionContextValue } from './SessionContext';
import { EmptyState, LoadingState, StateView } from './StateViews';
import type { StateViewActions } from './StateViews';

/**
 * Resolves recovery actions for a transport error view. Reload and Retry
 * default to the request reload (a new request, not a cached render) so a
 * failed fetch is re-issued instead of reusing stale data. Sign in defaults to
 * the session owner. Compare/Copy remain screen-owned because they depend on
 * draft state only the screen holds.
 */
function resolveErrorActions(
  actions: StateViewActions | undefined,
  reload: () => void,
  session: SessionContextValue,
): StateViewActions {
  return {
    onReload: actions?.onReload ?? reload,
    onSignIn: actions?.onSignIn ?? session.onSignIn,
    onCompare: actions?.onCompare,
    onCopy: actions?.onCopy,
    onRetry: actions?.onRetry ?? reload,
  };
}

/** A loader and the values that identify one request for the page. */
export interface ApiResource<T> {
  /** Accessible region name; callers pass a message in the active locale. */
  label: string;
  /** Request loader passed to `useApi`; receives an abort signal. */
  load: ApiLoader<T>;
  /** Dependency values that identify the request and trigger refetch when changed. */
  deps: readonly unknown[];
}

/** Props for the shared data-loading page wrapper. */
export interface ApiPageProps<T> {
  /** Resource definition (label, loader, deps) for the page. */
  resource: ApiResource<T>;
  /** Renders ready data. */
  children: (data: T) => ReactNode;
  /** Optional predicate that selects the empty state for ready data. */
  isEmpty?: ((data: T) => boolean) | undefined;
  /** Owning recovery actions for the mapped error state, when the screen defines them. */
  actions?: StateViewActions | undefined;
}

/**
 * Render the required screen states for one resource (WEB-09) from a single
 * `useApi` call: loading, empty, a mapped transport error, or the loaded data.
 * A `session-expired` failure is reported once to the owning `SessionContext`
 * for the exact error instance, so a re-render never repeats the notification.
 *
 * Every state shares one labelled `page` region. That class owns the maximum
 * reading width, the logical safe-area padding and the single-column grid that
 * lets long values wrap (WEB-07, UX-01); the resolved layout class is exposed
 * as `data-breakpoint` so structure can be asserted in jsdom, where media
 * queries cannot be evaluated. Direction stays with the document — no subtree
 * overrides it, so the same markup mirrors under right-to-left.
 *
 * The error view reuses request and session owners already in scope: Reload
 * and Retry default to `useApi`'s `reload` (a new request, not a cached
 * render) and Sign in to the session context's `onSignIn`. Compare and Copy
 * run only when a caller supplies them because they depend on screen-owned
 * draft state. Reporting expiry stays in the effect above, so clicking Sign in
 * never emits a second `onSessionExpired` notification.
 */
export function ApiPage<T>({ resource, children, isEmpty, actions }: ApiPageProps<T>) {
  const result = useApi<T>(resource.load, resource.deps);
  const breakpoint = useBreakpoint();
  const session = useSession();
  const handledError = useRef<TransportError | undefined>(undefined);

  // The latest callback is read on every run, while the error identity is the
  // deduplication key, so StrictMode's second effect run cannot notify twice.
  useEffect(() => {
    if (result.status === 'error') {
      if (handledError.current !== result.error) {
        handledError.current = result.error;
        if (result.error.kind === 'session-expired') {
          session.onSessionExpired();
        }
      }
    } else {
      handledError.current = undefined;
    }
  });

  if (result.status === 'loading') {
    return (
      <section className="page" data-breakpoint={breakpoint} aria-label={resource.label}>
        <LoadingState />
      </section>
    );
  }
  if (result.status === 'error') {
    return (
      <section className="page" data-breakpoint={breakpoint} aria-label={resource.label}>
        {StateView.forTransportError(result.error, resolveErrorActions(actions, result.reload, session))}
      </section>
    );
  }
  const data = result.data;
  if (isEmpty?.(data) === true) {
    return (
      <section className="page" data-breakpoint={breakpoint} aria-label={resource.label}>
        <EmptyState />
      </section>
    );
  }
  return (
    <section className="page" data-breakpoint={breakpoint} aria-label={resource.label}>
      {children(data)}
    </section>
  );
}
