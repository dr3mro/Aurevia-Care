/**
 * Messaging governance for audit, retention, legal hold, export, provenance,
 * copy requests, and revocation effects.
 *
 * <p>This package owns tenant-scoped governance facts and commands that control
 * how messaging material is audited, retained, held, exported, linked to charts,
 * and restricted after revocation. Governance records carry identifiers and
 * non-sensitive metadata, not clinical payload bodies.
 *
 * <p>It must not depend on enrollment or flow presentation packages, and it
 * must not duplicate conversation/message delivery ownership; it records and
 * enforces governance decisions around those resources.
 */
package com.aurevia.messaging.governance;
