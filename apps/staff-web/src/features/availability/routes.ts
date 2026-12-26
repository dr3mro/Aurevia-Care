import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const AvailabilityAdminPage = lazy(() =>
  import('./AvailabilityAdminPage').then(({ AvailabilityAdminPage: Page }) => ({ default: Page })),
);

/** Route for scheduling administration (CLN-01, ADM-01). */
export const routes: AppRoute[] = [
  { pattern: '/admin/scheduling', component: AvailabilityAdminPage },
];
