import { lazy } from 'react';

import type { AppRoute } from '../../app/routes';

const ReleasePageLazy = lazy(() =>
  import('./ReleasePage').then(({ ReleasePage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the laboratory release feature.
 * The bare route renders an empty state without issuing empty-ID requests.
 */
export const routes: AppRoute[] = [
  {
    pattern: '/lab/release/:id',
    component: ReleasePageLazy,
  },
  {
    pattern: '/lab/release',
    component: ReleasePageLazy,
  },
];
