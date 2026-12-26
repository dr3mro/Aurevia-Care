import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const ClinicVisitPage = lazy(() =>
  import('./ClinicVisitPage').then(({ ClinicVisitPage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the clinic visit feature.
 *
 * The `/checkin` entry is already present in the staff navigation; this module
 * makes the route reachable without editing the shared route registry.
 */
export const routes: AppRoute[] = [{ pattern: '/checkin', component: ClinicVisitPage }];
