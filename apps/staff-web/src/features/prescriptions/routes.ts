import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

const PrescriptionPage = lazy(() =>
  import('./PrescriptionPage').then(({ PrescriptionPage: Page }) => ({ default: Page })),
);

/** Routes owned by the prescribing feature. */
export const routes: AppRoute[] = [
  { pattern: '/pharmacy/prescriptions/:id', component: PrescriptionPage },
];
