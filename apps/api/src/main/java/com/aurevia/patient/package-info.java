/**
 * Patient registration domain: effective patient projections and the
 * registration/search workflow.
 *
 * <p>This package owns issuer-scoped medical record registration, normalized
 * name search and likely-duplicate warnings for the active organization. It
 * must not depend on web or transport types beyond the shared API boundary,
 * and it must not perform cross-tenant reads or writes; tenant scoping is
 * enforced through {@link com.aurevia.tenant.TenantContext} and
 * row-level-secured persistence.</p>
 */
package com.aurevia.patient;
