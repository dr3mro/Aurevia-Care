/**
 * Lazy-loaded route table for governance administration (IAM-06, MSG-07, OPS-07).
 * Kept in the feature so routing can evolve without editing the shared registry.
 */
import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const GovernancePage = lazy(() =>
  import('./GovernancePage').then(({ GovernancePage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the governance feature. The feature-route glob discovers this
 * module automatically.
 *
 * @returns feature route entries registered by this module
 */
export const routes: AppRoute[] = [{ pattern: '/admin/governance', component: GovernancePage }];
