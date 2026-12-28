import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

/**
 * Page route owned by the follow-up feature (CLN-06, WEB-09).
 *
 * The application shell discovers this module through the feature route glob
 * declared in `src/app/routes.tsx`, so no edit to that file is needed.
 */
export const routes: AppRoute[] = [
  {
    pattern: '/follow-ups',
    component: lazy(() =>
      import('./FollowUpsPage').then(({ FollowUpsPage: Page }) => ({ default: Page })),
    ),
  },
];
