/**
 * Temporary role source for the pre-login shell. It returns a synthetic signed-in
 * role so navigation can be scoped before real session/OIDC wiring exists.
 */
import { defined } from '../components/invariant';
import { syntheticStaff } from '../fixtures/synthetic';
import type { Role } from './navigation';

/**
 * Signed-in role for the pre-login shell. The real OIDC login flow will replace
 * this synthetic source with the authenticated session's role. The role is
 * never read from the URL, query string or browser storage.
 */
const signedInRole: Role = defined(syntheticStaff.roles?.[0], 'synthetic staff role') as Role;

/** Window global used only by the synthetic E2E harness to pick an authorized role. */
export const E2E_ROLE_GLOBAL = '__AUREVIA_E2E_ROLE__';

/** Known staff roles accepted by the E2E harness override. */
const KNOWN_ROLES: readonly Role[] = [
  'staff',
  'reception',
  'clinician',
  'lab',
  'radiology',
  'therapist',
  'pharmacy',
  'finance',
  'operator',
  'unit_staff',
  'tenant_admin',
  'privacy_auditor',
];

/** Type guard for known staff roles. */
function isKnownRole(candidate: unknown): candidate is Role {
  return typeof candidate === 'string' && KNOWN_ROLES.some((role) => role === candidate);
}

/**
 * Resolve the role for the shell. A valid E2E-only window global overrides the
 * default synthetic role; invalid or absent values fall back to the default.
 * The role is never read from the URL, query string or browser storage.
 *
 * @param candidate - untrusted value read from the E2E global
 * @returns a known staff role
 */
export function resolveRole(candidate: unknown): Role {
  if (isKnownRole(candidate)) {
    return candidate;
  }
  return signedInRole;
}

/** Return the role used to scope the navigation rail today. */
export function useRole(): Role {
  const candidate = (globalThis as unknown as Record<string, unknown>)[E2E_ROLE_GLOBAL];
  return resolveRole(candidate);
}
