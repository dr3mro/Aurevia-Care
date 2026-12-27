import { useEffect, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { useApi } from '../../api/useApi';
import { useSession } from '../../components/SessionContext';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { OrdersScreen } from './OrdersScreen';
import { listOrders, toOrderRow } from './api';
import type { OrderPageResponse } from './api';
import type { OrderRow } from './domain';

/**
 * API-backed order worklist for `/orders`. The status filter and the cursor
 * identify one request; pages are appended, and a tenant switch clears every
 * previously loaded row before the replacement request can respond (ARC-02).
 */
export function OrdersPage() {
  const organizationId = useActiveOrganization();
  const session = useSession();
  const [status, setStatus] = useState('');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<readonly OrderRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [lastPage, setLastPage] = useState<OrderPageResponse | undefined>(undefined);
  const [prevOrg, setPrevOrg] = useState(organizationId);

  const result = useApi<OrderPageResponse>(
    () => listOrders({ status: status === '' ? undefined : status, cursor }, organizationId),
    [status, cursor],
  );

  useEffect(() => {
    if (result.status === 'error' && result.error.kind === 'session-expired') {
      session.onSessionExpired();
    }
  });

  // A tenant switch invalidates every accumulated page and the active cursor.
  if (organizationId !== prevOrg) {
    setPrevOrg(organizationId);
    setCursor(undefined);
    setRows([]);
    setNextCursor(undefined);
    setLastPage(undefined);
  }

  // Append each resolved page once.
  if (result.status === 'ready' && result.data !== lastPage) {
    setLastPage(result.data);
    setRows((current) => [...current, ...(result.data.items ?? []).map((item) => toOrderRow(item))]);
    setNextCursor(result.data.nextCursor ?? undefined);
  }

  function handleStatusChange(value: string) {
    setStatus(value);
    setCursor(undefined);
    setRows([]);
    setNextCursor(undefined);
    setLastPage(undefined);
  }

  function handleLoadMore() {
    // A failed load-more keeps the same cursor; reload retries the same request.
    if (cursor === nextCursor && result.status === 'error') {
      result.reload();
      return;
    }
    setLastPage(undefined);
    setCursor(nextCursor);
  }

  // Loaded rows stay on screen while the next page is requested or a later
  // refresh fails, so pagination never blanks a worklist under the user.
  if (rows.length > 0) {
    return (
      <>
        {result.status === 'error' ? (
          <div data-testid="orders-page-error">
            {StateView.forTransportError(result.error, {
              onRetry: result.reload,
              onReload: result.reload,
              onSignIn: session.onSignIn,
            })}
          </div>
        ) : null}
        <OrdersScreen
          rows={rows}
          status={status}
          onStatusChange={handleStatusChange}
          hasMore={nextCursor !== undefined}
          onLoadMore={handleLoadMore}
        />
      </>
    );
  }
  if (result.status === 'loading') {
    return <LoadingState />;
  }
  if (result.status === 'error') {
    return (
      <div>
        {StateView.forTransportError(result.error, {
          onRetry: result.reload,
          onReload: result.reload,
          onSignIn: session.onSignIn,
        })}
      </div>
    );
  }
  return <EmptyState />;
}
