import { describe, expect, it } from 'vitest';
import { routes } from './routes';

interface LazyComponent {
  _init: (payload: { _result: unknown; _status: number }) => unknown;
  _payload: { _result: unknown; _status: number };
}

describe('orders routes', () => {
  it('declares the worklist and detail routes', () => {
    expect(routes.map((route) => route.pattern)).toEqual(['/orders', '/orders/:id']);
  });

  it('resolves lazy loaders to the page components', async () => {
    for (const route of routes) {
      const lazyComp = route.component as unknown as LazyComponent;
      // Trigger React.lazy's loader; it throws the promise on first init.
      try {
        lazyComp._init(lazyComp._payload);
      } catch {
        // Suspense throws the pending promise on first call.
      }
      const result = lazyComp._payload._result as Promise<{ default: unknown }> | { default: unknown };
      const mod = result instanceof Promise ? await result : result;
      expect(typeof mod.default).toBe('function');
    }
  });
});
