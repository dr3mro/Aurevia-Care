import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const SchedulingAdminPage = lazy(() =>
  import('./SchedulingAdminPage').then(({ SchedulingAdminPage: Page }) => ({ default: Page })),
);

/**
 * Routes owned by the scheduling-administration feature (CLN-01, ADM-01).
 * Kept in the feature so the admin scheduling screen can evolve without touching
 * the shared route registry.
 */
export const routes: AppRoute[] = [
  { pattern: '/admin/scheduling', component: SchedulingAdminPage },
];
