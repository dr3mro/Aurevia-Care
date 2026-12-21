/**
 * Route definitions for the partner outage board feature.
 */
import { lazy } from 'react';

import type { AppRoute } from '../../app/routes';
export const routes: AppRoute[] = [
  {
    pattern: '/operations/partner-board',
    component: lazy(() =>
      import('./PartnerBoardPage').then(({ PartnerBoardPage: Page }) => ({ default: Page })),
    ),
  },
];
