import { lazy } from 'react';
import type { AppRoute } from '../../app/routes';

/** Loads the prescribing page module for route-level code splitting. */
export function loadPrescriptionPage() {
  return import('./PrescriptionPage').then(({ PrescriptionPage: Page }) => ({ default: Page }));
}

const PrescriptionPage = lazy(loadPrescriptionPage);

/** Routes owned by the prescribing feature. */
export const routes: AppRoute[] = [
  { pattern: '/pharmacy/prescriptions/:id', component: PrescriptionPage },
];
