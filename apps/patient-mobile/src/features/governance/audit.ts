/**
 * Pure MSG-07 governance projections and a synthetic governance client.
 *
 * The functions here model tenant-scoped audit, retention, hold and revocation
 * decisions without side effects. The synthetic client appends audit events in
 * memory so tests can verify governance behavior without a backend or PHI.
 */
import type {
  CopyRequest,
  GovernanceClient,
  GovernanceFixture,
  LegalHold,
  MessagingAuditAction,
  MessagingAuditEvent,
  MessagingAuditOutcome,
  ProvenanceLink,
} from './types';

/** Milliseconds in one civil day, used for retention windows. */
const DAY_MS = 86_400_000;

/**
 * Find the active legal hold covering a resource in the current organization.
 *
 * Tenant scope is checked first-class: a hold in another organization must not
 * suspend or expose this tenant's resource.
 *
 * @param fixture synthetic governance fixture
 * @param resourceId resource to check
 * @returns the active hold, or undefined when none applies
 */
export function activeHold(fixture: GovernanceFixture, resourceId: string): LegalHold | undefined {
  return fixture.legalHolds.find((hold) =>
    hold.organizationId === fixture.organizationId
    && hold.resourceId === resourceId
    && hold.active);
}

/**
 * Decide whether a resource has passed its retention window without a hold.
 *
 * Missing resource/policy, a cross-tenant mismatch, or an active hold all make
 * the result false so callers fail closed and do not dispose governed records.
 *
 * @param fixture synthetic governance fixture
 * @param resourceId resource to check
 * @param now current instant as an ISO-8601 string
 * @returns true only when a policy exists, the window passed and no hold applies
 */
export function retentionEligible(
  fixture: GovernanceFixture,
  resourceId: string,
  now: string = fixture.now,
): boolean {
  const resource = fixture.resources.find((candidate) =>
    candidate.organizationId === fixture.organizationId && candidate.id === resourceId);
  if (resource === undefined || activeHold(fixture, resourceId) !== undefined) {
    return false;
  }
  const policy = fixture.retentionPolicies.find((candidate) =>
    candidate.organizationId === fixture.organizationId
    && candidate.resourceType === resource.resourceType);
  if (policy === undefined) {
    return false;
  }
  const expiresAt = new Date(resource.createdAt).getTime() + policy.retentionDays * DAY_MS;
  return expiresAt <= new Date(now).getTime();
}

/**
 * Check whether an attachment may be opened through a connection.
 *
 * A revoked connection blocks future attachment access even when the file bytes
 * still exist in mediated storage (MSG-07, ARC-07). Cross-tenant connections are
 * ignored for the same reason as holds: governance decisions are tenant-scoped.
 *
 * @param fixture synthetic governance fixture
 * @param connectionId connection used for the access
 * @returns true only for an active connection in the current organization
 */
export function canAccessAttachment(fixture: GovernanceFixture, connectionId: string): boolean {
  const connection = fixture.connections.find((candidate) =>
    candidate.organizationId === fixture.organizationId && candidate.id === connectionId);
  return connection !== undefined && connection.revokedAt === undefined;
}

/**
 * Read whether earlier conversations remain readable under the approved policy.
 *
 * @param fixture synthetic governance fixture
 * @returns the patient record-access readability decision
 */
export function priorConversationsReadable(fixture: GovernanceFixture): boolean {
  return fixture.recordAccessPolicy.organizationId === fixture.organizationId
    && fixture.recordAccessPolicy.priorConversationsReadable;
}

/**
 * Create a synthetic, deterministic governance client for MSG-07.
 *
 * It mirrors the server's audit and scoping rules so the patient flow can be
 * exercised without a backend or patient data. Production clients must rely on
 * server-side authorization for every action.
 *
 * The client keeps audit events in local memory only (copied from the fixture)
 * and appends one event per observed action so tests can assert audit behavior.
 *
 * @param fixture synthetic governance data with a deterministic clock and ID generator
 * @returns a typed governance client
 */
export function createSyntheticGovernanceClient(fixture: GovernanceFixture): GovernanceClient {
  let events: readonly MessagingAuditEvent[] = [...fixture.auditEvents];

  /**
   * Append a non-sensitive audit event for a governance action.
   *
   * @param action audited action kind
   * @param resourceId resource targeted by the action
   * @param outcome action outcome to record
   */
  function append(action: MessagingAuditAction, resourceId: string, outcome: MessagingAuditOutcome): void {
    events = [...events, {
      id: fixture.newId(),
      organizationId: fixture.organizationId,
      subject: 'patient-user',
      purpose: 'MSG_GOVERNANCE',
      action,
      resourceId,
      unitId: 'MESSAGING',
      correlationId: 'corr-1',
      outcome,
      occurredAt: fixture.now,
    }];
  }

  return {
    /**
     * Return the visible audit trail and record the read as an audit event.
     *
     * @param resourceId optional resource filter
     * @returns matching audit events (copy) in current order
     */
    auditTrail(resourceId?: string): readonly MessagingAuditEvent[] {
      const resource = resourceId ?? 'AUDIT';
      append('audit_read', resource, 'success');
      const result = resourceId === undefined
        ? events
        : events.filter((event) => event.resourceId === resourceId);
      // Return a copy so callers cannot mutate the client's audit log.
      return [...result];
    },

    /**
     * Evaluate attachment access for a connection and audit the decision.
     *
     * @param connectionId connection used for the access attempt
     * @returns true when access is allowed
     */
    canAccessAttachment(connectionId: string): boolean {
      const allowed = canAccessAttachment(fixture, connectionId);
      append('download', connectionId, allowed ? 'success' : 'denied');
      return allowed;
    },

    /**
     * Create a routed copy request and audit it.
     *
     * @param resourceId resource to copy
     * @param purpose reason for the copy request
     * @returns the created copy request
     */
    requestCopy(resourceId: string, purpose: string): CopyRequest {
      const request: CopyRequest = {
        id: fixture.newId(),
        organizationId: fixture.organizationId,
        resourceId,
        requestedBy: 'patient-user',
        purpose,
        status: 'ROUTED',
        createdAt: fixture.now,
      };
      append('copy_request', resourceId, 'success');
      return request;
    },

    /**
     * Return tenant-scoped provenance links for a message and audit the view.
     *
     * @param messageId message whose provenance links are requested
     * @returns matching provenance links
     */
    provenanceLinks(messageId: string): readonly ProvenanceLink[] {
      const links = fixture.provenanceLinks.filter((link) =>
        link.organizationId === fixture.organizationId && link.messageId === messageId);
      append('view', messageId, links.length === 0 ? 'not_found' : 'success');
      return [...links];
    },
  };
}
