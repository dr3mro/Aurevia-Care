/**
 * Lazy-loaded route table for care-unit service-profile administration (MSG-06).
 * Kept in the feature so routing can evolve without editing the shared registry.
 */
import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const UnitsPage = lazy(() =>
  import('./UnitsPage').then(({ UnitsPage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the units feature. The feature-route glob discovers this
 * module automatically.
 */
export const routes: AppRoute[] = [{ pattern: '/admin/units', component: UnitsPage }];
