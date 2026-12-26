import { lazy } from 'react';

import type { AppRoute } from '../../app/routes';

/**
 * Routes owned by the laboratory release feature.
 */
export const routes: AppRoute[] = [
  {
    pattern: '/lab/release/:id',
    component: lazy(() =>
      import('./ReleasePage').then(({ ReleasePage: Page }) => ({ default: Page })),
    ),
  },
];
