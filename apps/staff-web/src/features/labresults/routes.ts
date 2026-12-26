/**
 * Route definitions for the laboratory result-entry feature.
 */
import { lazy } from 'react';

import type { AppRoute } from '../../app/routes';
const ResultEntryPageLazy = lazy(() =>
  import('./ResultEntryPage').then(({ ResultEntryPage: Page }) => ({ default: Page })),
);

/**
 * Parameterized and bare routes for the laboratory result-entry feature.
 * The bare route renders an empty state without issuing empty-ID requests.
 */
export const routes: AppRoute[] = [
  {
    pattern: '/lab/results/entry/:id',
    component: ResultEntryPageLazy,
  },
  {
    pattern: '/lab/results/entry',
    component: ResultEntryPageLazy,
  },
];
