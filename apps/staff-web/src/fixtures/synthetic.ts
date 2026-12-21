/**
 * Synthetic staff-web fixtures for tests and local UI composition. All values are
 * deliberately fake: no real patient, staff, tenant, facility, credential, or production
 * identifier. Fixed values keep assertions deterministic.
 */
import type { Facility, StaffMember } from '../api/client';
import type { PersonName } from '../i18n/format';

/** A clearly synthetic tenant identity used in selection and display tests; never a real organization identifier. */
export interface SyntheticOrganization {
  /** Stable synthetic tenant identifier; not a real organization id. */
  id: string;
  /** Human-readable synthetic tenant name. */
  name: string;
}

/** Two distinct synthetic tenants for tenant-list and tenant-switch coverage, in deterministic order. */
export const syntheticOrganizations: readonly SyntheticOrganization[] = [
  { id: '11111111-1111-1111-1111-111111111111', name: 'Synthetic Alpha Clinic' },
  { id: '22222222-2222-2222-2222-222222222222', name: 'Synthetic Beta Lab' },
];

/** Display-relevant facility fields aligned with the generated Facility contract for fixture type safety. */
export type SyntheticFacility = Required<Pick<Facility, 'organizationId' | 'code' | 'name'>>;

/** Deterministic synthetic facility belonging to the alpha tenant for facility display tests. */
export const syntheticFacility: SyntheticFacility = {
  organizationId: '11111111-1111-1111-1111-111111111111',
  code: 'MAIN',
  name: 'Synthetic Main Facility',
};

/** Active synthetic reception staff member with contract-shaped fields; no real account. */
export const syntheticStaff: StaffMember = {
  subject: 'synthetic.reception',
  displayName: 'Synthetic Reception',
  status: 'active',
  roles: ['reception'],
};

/** Synthetic person name with Latin and local-script forms to exercise mixed-script name formatting. */
export const syntheticPerson: PersonName = {
  latinName: 'Layla Haddad',
  localName: 'ليلى حداد',
};

/** Synthetic mixed Arabic/Latin label for bidirectional rendering and wrapping tests. */
export const mixedScriptLabel = 'ليلى Haddad · MAIN';

/** Fixed UTC instant for deterministic date/time formatting tests (no current time). */
export const syntheticInstant = '2026-03-08T06:30:00Z';

/** Fixed ISO civil date (date-only, no time zone) for date rendering tests. */
export const syntheticCivilDate = '2026-02-28';

/** Fixed IANA time zone for deterministic instant-to-local formatting across environments. */
export const syntheticTimeZone = 'America/New_York';
