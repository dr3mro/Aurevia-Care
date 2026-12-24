/**
 * MSG-07 domain types for messaging audit, retention, legal hold, provenance,
 * copy requests and revocation effects.
 *
 * Every type is a non-sensitive governance projection of the server contract.
 * No field carries a message body, attachment bytes or a clinical finding. The
 * client relies on server-side authorization; these types only describe the
 * data shown to an authorized patient or unit reviewer.
 */

/** MSG-07 action vocabulary, mirroring the server audit action enum. */
export type MessagingAuditAction =
  | 'open'
  | 'view'
  | 'send'
  | 'assign'
  | 'download'
  | 'acknowledge'
  | 'file'
  | 'correct'
  | 'restrict'
  | 'export'
  | 'hold_place'
  | 'hold_release'
  | 'chart_link'
  | 'copy_request'
  | 'retention_apply'
  | 'audit_read';

/** Recorded outcome of an audited messaging action. */
export type MessagingAuditOutcome = 'success' | 'denied' | 'not_found' | 'conflict';

/**
 * One append-only, non-sensitive audit fact.
 *
 * The event captures who/why/what happened metadata for governance review but
 * intentionally excludes message content and clinical payloads.
 */
export interface MessagingAuditEvent {
  /** Stable audit event identifier. */
  readonly id: string;
  /** Tenant that owns the audited resource. */
  readonly organizationId: string;
  /** Subject that performed or attempted the action. */
  readonly subject: string;
  /** Purpose/care context recorded for the action. */
  readonly purpose: string;
  /** Action category from the MSG-07 vocabulary. */
  readonly action: MessagingAuditAction;
  /** Resource the action targeted. */
  readonly resourceId: string;
  /** Unit scope associated with the action. */
  readonly unitId: string;
  /** Correlation identifier for tracing related requests. */
  readonly correlationId: string;
  /** Outcome of the action attempt. */
  readonly outcome: MessagingAuditOutcome;
  /** ISO-8601 time the action was recorded. */
  readonly occurredAt: string;
}

/** Tenant-approved retention window for one resource family. */
export interface RetentionPolicy {
  /** Tenant that owns the policy. */
  readonly organizationId: string;
  /** Resource family the policy applies to. */
  readonly resourceType: string;
  /** Minimum/defined retention window length in civil days. */
  readonly retentionDays: number;
}

/** A synthetic messaging resource tracked for retention and holds. */
export interface MessagingResource {
  /** Resource identifier. */
  readonly id: string;
  /** Tenant that owns the resource. */
  readonly organizationId: string;
  /** Resource family used for retention-policy lookup. */
  readonly resourceType: string;
  /** ISO-8601 creation time used to evaluate retention age. */
  readonly createdAt: string;
}

/**
 * A legal hold that suspends retention for one resource.
 *
 * An active hold blocks disposal even when the retention window has passed.
 */
export interface LegalHold {
  /** Hold identifier. */
  readonly id: string;
  /** Tenant that owns the hold. */
  readonly organizationId: string;
  /** Resource whose retention is suspended by this hold. */
  readonly resourceId: string;
  /** Human-reviewed reason for the hold. */
  readonly reason: string;
  /** Whether the hold is currently in effect. */
  readonly active: boolean;
  /** Subject that placed the hold. */
  readonly placedBy: string;
  /** ISO-8601 time the hold was placed. */
  readonly placedAt: string;
  /** Subject that released the hold, when released. */
  readonly releasedBy?: string;
  /** ISO-8601 time the hold was released, when released. */
  readonly releasedAt?: string;
}

/** Verified record-access policy used after a connection is revoked. */
export interface RecordAccessPolicy {
  /** Tenant that owns the policy. */
  readonly organizationId: string;
  /** Whether earlier conversations remain readable after revocation. */
  readonly priorConversationsReadable: boolean;
  /** Policy version used for auditability of the decision. */
  readonly policyVersion: string;
}

/**
 * A tenant-scoped connection reference used for revocation effects.
 *
 * Revocation is represented by `revokedAt`; an absent value means the
 * connection is still active for access checks.
 */
export interface MessagingConnection {
  /** Connection identifier. */
  readonly id: string;
  /** Tenant that owns the connection. */
  readonly organizationId: string;
  /** Unit the patient connection is scoped to. */
  readonly unitId: string;
  /** ISO-8601 revocation time; absent while active. */
  readonly revokedAt?: string;
}

/** Provenance of a clinically relevant message or instruction filed in a chart. */
export interface ProvenanceLink {
  /** Provenance link identifier. */
  readonly id: string;
  /** Tenant that owns the link. */
  readonly organizationId: string;
  /** Conversation containing the source message. */
  readonly conversationId: string;
  /** Source message identifier. */
  readonly messageId: string;
  /** Source object type (for example message/instruction). */
  readonly sourceType: string;
  /** Source reference used by the chart/filed record. */
  readonly sourceReference: string;
  /** Source revision captured at filing time. */
  readonly revision: string;
  /** Authorized subject that filed/linked the source. */
  readonly linkedBy: string;
  /** ISO-8601 time the link was recorded. */
  readonly linkedAt: string;
}

/** The recorded consequences of revoking a patient-unit connection. */
export interface RevocationEffect {
  /** Effect record identifier. */
  readonly id: string;
  /** Tenant that owns the effect record. */
  readonly organizationId: string;
  /** Connection whose revocation produced this effect. */
  readonly connectionId: string;
  /** Whether new messaging is blocked after revocation. */
  readonly messagingBlocked: boolean;
  /** Whether future attachment access is blocked after revocation. */
  readonly attachmentAccessBlocked: boolean;
  /** Whether prior conversations remain readable under policy. */
  readonly priorConversationsReadable: boolean;
  /** Record-access basis/policy reference for readability decision. */
  readonly recordAccessBasis: string;
  /** ISO-8601 time the effect was recorded. */
  readonly recordedAt: string;
}

/** A request for copies routed to the site's record-access procedure. */
export interface CopyRequest {
  /** Copy request identifier. */
  readonly id: string;
  /** Tenant that owns the request. */
  readonly organizationId: string;
  /** Resource requested for copy/access workflow. */
  readonly resourceId: string;
  /** Subject that requested the copy. */
  readonly requestedBy: string;
  /** Purpose supplied for the request routing/audit trail. */
  readonly purpose: string;
  /** Current routing/status label. */
  readonly status: string;
  /** ISO-8601 time the request was created. */
  readonly createdAt: string;
}

/**
 * Synthetic fixture for the in-memory MSG-07 governance client.
 *
 * The fixture is deterministic (fixed `now`/`newId`) so tests can assert audit
 * ordering and IDs without real services or patient data.
 */
export interface GovernanceFixture {
  /** Tenant that owns all fixture records. */
  readonly organizationId: string;
  /** Deterministic current time used by the fixture. */
  readonly now: string;
  /** Existing audit events visible to the fixture. */
  readonly auditEvents: readonly MessagingAuditEvent[];
  /** Resources available for retention/hold evaluation. */
  readonly resources: readonly MessagingResource[];
  /** Retention policies scoped by tenant and resource type. */
  readonly retentionPolicies: readonly RetentionPolicy[];
  /** Legal holds that may suspend retention. */
  readonly legalHolds: readonly LegalHold[];
  /** Record-access policy applied after revocation. */
  readonly recordAccessPolicy: RecordAccessPolicy;
  /** Connection references used for attachment access checks. */
  readonly connections: readonly MessagingConnection[];
  /** Provenance links filed by authorized staff, shown read-only to the patient. */
  readonly provenanceLinks: readonly ProvenanceLink[];
  /** Deterministic ID generator for events/requests created by the client. */
  readonly newId: () => string;
}

/**
 * Typed boundary for MSG-07 governance reads and patient commands.
 *
 * Filing or linking material to the chart is an authorized staff action and is
 * therefore a read-only projection here; the server enforces CHART_LINK
 * authorization before any provenance link is created.
 */
export interface GovernanceClient {
  /**
   * Read audit events, optionally filtered to one resource.
   *
   * @param resourceId resource to filter by; omit for the full visible trail
   * @returns audit events in the client's current order
   */
  auditTrail(resourceId?: string): readonly MessagingAuditEvent[];
  /**
   * Check whether a connection may access attachments.
   *
   * @param connectionId connection used for the access
   * @returns true only when the connection is active in the tenant
   */
  canAccessAttachment(connectionId: string): boolean;
  /**
   * Record and route a copy request for a resource.
   *
   * @param resourceId resource to copy
   * @param purpose human/audit purpose for the request
   * @returns the routed copy request record
   */
  requestCopy(resourceId: string, purpose: string): CopyRequest;
  /**
   * Read provenance links for a message.
   *
   * @param messageId message whose chart provenance links are requested
   * @returns matching provenance links, or an empty list
   */
  provenanceLinks(messageId: string): readonly ProvenanceLink[];
}
