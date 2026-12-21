/**
 * Patient-access enrollment and verified-identity account commands.
 *
 * <p>This package owns single-use invitation redemption, recovery, lockout,
 * step-up re-authentication, support-case routing, and the tenant-scoped
 * persistence boundary for those account facts. It keeps verified identity,
 * authorization, and audit decisions on the server side and never stores raw
 * invitation codes, recovery tokens, or identity facts.
 *
 * <p>It must not depend on conversation, instruction, attachment, or clinical
 * content packages; those workflows consume only explicit account/access
 * decisions through this package's public contract.
 */
package com.aurevia.messaging.enrollment;
