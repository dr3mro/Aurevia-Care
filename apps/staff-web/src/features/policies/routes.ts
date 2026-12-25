import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const PolicyPage = lazy(() =>
  import('./PolicyPage').then(({ PolicyPage: Page }) => ({ default: Page })),
);

/** Route for templates, field dictionaries and release policies (ADM-01, CLN-04). */
export const routes: AppRoute[] = [{ pattern: '/admin/policies', component: PolicyPage }];
