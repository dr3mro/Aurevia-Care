/**
 * Patient identity proofing and account-to-chart linking domain.
 *
 * <p>This package owns site-verified patient accounts, single-use expiring
 * invitations, append-only chart link/unlink events and re-verification. It
 * must not depend on transport-specific types outside its controller adapter,
 * must not expose raw invitation tokens beyond the one-time issue response,
 * and must not allow cross-tenant or un-audited identity changes.</p>
 */
package com.aurevia.patient.identity;
