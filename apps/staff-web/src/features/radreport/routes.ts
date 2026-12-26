/**
 * Route table for the structured imaging report feature (RAD-01).
 * Self-registers the report screen without editing shared route config.
 */
import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const RadReportPage = lazy(() =>
  import('./RadReportPage').then(({ RadReportPage: Page }) => ({ default: Page })),
);

/** Routes owned by the radiology report feature. */
export const routes: AppRoute[] = [
  { pattern: '/radiology/reports/:orderId', component: RadReportPage },
];
