/**
 * Route definitions for the laboratory result-entry feature.
 */
import { lazy } from 'react';

import type { AppRoute } from '../../app/routes';
export const routes: AppRoute[] = [
  {
    pattern: '/lab/results/entry',
    component: lazy(() =>
      import('./ResultEntryPage').then(({ ResultEntryPage: Page }) => ({ default: Page })),
    ),
  },
];
