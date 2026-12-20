/**
 * Lazy-loaded route table for the lab collection desk. Kept in the feature so
 * lab workflow routing can evolve without editing the shared route registry.
 */
import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const CollectionDeskPage = lazy(() =>
  import('./CollectionDeskPage').then(({ CollectionDeskPage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the lab collection feature. The feature-route glob discovers
 * this module, so the accession route needs no edit to the shared registry.
 */
export const routes: AppRoute[] = [{ pattern: '/lab/accessions', component: CollectionDeskPage }];
