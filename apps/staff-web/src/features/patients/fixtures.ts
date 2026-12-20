/**
 * Synthetic patient fixtures for tests and local development.
 *
 * All values are invented and tenant-scoped; identical local MRNs across tenants
 * exist on purpose so tests can prove isolation rather than accidental matches.
 */
import { defined } from '../../components/invariant';
import { syntheticOrganizations } from '../../fixtures/synthetic';
import type { PatientResponse, PatientViewResponse, RegistrationDraft } from './domain';

/** Alpha tenant id used by patient fixtures to model one active organization context. */
export const alphaOrganizationId = defined(syntheticOrganizations[0], 'alpha organization').id;
/** Beta tenant id used by fixtures to prove cross-tenant isolation with colliding MRNs. */
export const betaOrganizationId = defined(syntheticOrganizations[1], 'beta organization').id;

/** Synthetic alpha-tenant patients covering mixed-script names and an unknown-date case. */
export const syntheticAlphaPatients: readonly PatientResponse[] = [
  {
    id: 'patient-a1',
    version: 1,
    mrn: 'MRN-1001',
    mrnIssuer: 'SYNTHETIC',
    displayName: 'Layla Haddad',
    normalizedName: 'layla haddad',
    dob: '1990-05-12',
    dobUnknownReason: null,
    language: 'en',
    contacts: '{}',
    identifiers: '[]',
    consents: '[]',
  },
  {
    id: 'patient-a2',
    version: 2,
    mrn: 'MRN-1002',
    mrnIssuer: 'SYNTHETIC',
    displayName: 'ليلى حداد',
    normalizedName: 'ليلى حداد',
    dob: null,
    dobUnknownReason: 'not_disclosed',
    language: 'ar',
    contacts: '{}',
    identifiers: '[]',
    consents: '[]',
  },
];

/** Synthetic beta-tenant patients that intentionally reuse alpha's issuer-scoped MRN. */
export const syntheticBetaPatients: readonly PatientResponse[] = [
  {
    id: 'patient-b1',
    version: 1,
    mrn: 'MRN-1001',
    mrnIssuer: 'SYNTHETIC',
    displayName: 'Synthetic Beta Patient',
    normalizedName: 'synthetic beta patient',
    dob: '1988-02-01',
    dobUnknownReason: null,
    language: 'en',
    contacts: '{}',
    identifiers: '[]',
    consents: '[]',
  },
];

/** Arabic-script patient fixture used to assert mixed-script rendering and language tagging. */
export const arabicPatientResponse: PatientResponse = defined(
  syntheticAlphaPatients[1],
  'second alpha patient',
);

/** Patient view fixture that includes a likely-duplicate warning for review flows. */
export const syntheticPatientView: PatientViewResponse = {
  patient: defined(syntheticAlphaPatients[0], 'alpha patient'),
  duplicates: [defined(syntheticAlphaPatients[1], 'second alpha patient')],
};

/** Patient view fixture with no duplicate warnings for the no-warning path. */
export const syntheticPatientViewNoDuplicates: PatientViewResponse = {
  patient: defined(syntheticAlphaPatients[0], 'alpha patient'),
  duplicates: [],
};

/** Valid registration draft fixture for form submission and API command tests. */
export const syntheticRegistrationDraft: RegistrationDraft = {
  displayName: 'Synthetic New Patient',
  mrn: 'MRN-2001',
  issuer: 'SYNTHETIC',
  dob: '1992-08-03',
  dobUnknownReason: '',
  language: 'en',
};
