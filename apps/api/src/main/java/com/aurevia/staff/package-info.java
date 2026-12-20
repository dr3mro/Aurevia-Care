/**
 * Staff membership, role assignment and invitation lifecycle domain.
 *
 * <p>This package owns staff invitation issuance/acceptance, active-membership
 * checks, role grants and append-only staff history projections. It must not
 * depend on patient clinical domains and must not trust client-supplied
 * organization or actor identity; authorization is derived from the active
 * tenant context and authoritative membership records.</p>
 */
package com.aurevia.staff;
