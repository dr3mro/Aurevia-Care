/**
 * Route definitions for the patients feature.
 */
import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

/** Lazy-loaded patients list page so the route registry does not eagerly pull the feature bundle. */
const PatientsPage = lazy(() =>
  import('./PatientsPage').then(({ PatientsPage: Page }) => ({ default: Page })),
);

/** Lazy-loaded patient overview page, resolved only when a patient route is visited. */
const PatientOverviewPage = lazy(() =>
  import('./PatientOverviewPage').then(({ PatientOverviewPage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the patients feature. Keeping them here lets a worker change
 * a patient screen without touching the shared route registry.
 */
export const routes: AppRoute[] = [
  { pattern: '/patients', component: PatientsPage },
  { pattern: '/patients/:id', component: PatientOverviewPage },
];
