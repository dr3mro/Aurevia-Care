/**
 * MSG-01 / ARC-07 domain types for the patient care-unit directory.
 *
 * Every relationship here is independently verified by the server. Demographic
 * similarity, a shared phone number or a directory listing never establishes a
 * connection. These types are transport-safe projections of the API contract.
 */

/** Verified upstream relationship kinds that can authorize one connection. */
export type ConnectionContext =
  | 'care_relationship'
  | 'order'
  | 'referral'
  | 'prescription'
  | 'invitation';

/** A staffed care unit a verified patient may be eligible to contact (MSG-01). */
export interface CareUnit {
  /** Opaque unit identifier used in verified connection commands. */
  readonly id: string;
  /** Owning organization tenant; eligibility never crosses this boundary. */
  readonly organizationId: string;
  /** Facility within the organization where the unit is staffed. */
  readonly facilityId: string;
  /** Human-readable unit name shown in the directory. */
  readonly name: string;
  /** Display topics; informational only, not an authorization signal. */
  readonly topics: readonly string[];
  /** Only active units may be listed or connected to. */
  readonly active: boolean;
}

/** An independently verified relationship tying a patient to one unit. */
export interface VerifiedRelationship {
  /** Opaque relationship record identifier. */
  readonly id: string;
  /** Tenant that owns the relationship; must match the selected unit/patient. */
  readonly organizationId: string;
  /** Verified patient chart this relationship authorizes. */
  readonly patientId: string;
  /** Unit the patient may contact through this relationship. */
  readonly unitId: string;
  /** Upstream proof kind (care relationship/order/referral/prescription/invitation). */
  readonly context: ConnectionContext;
  /** Upstream reference that ties the proof to a concrete event or invitation. */
  readonly reference: string;
  /** Inactive relationships never authorize directory visibility or connection. */
  readonly active: boolean;
  /** Optional ISO-8601 expiry; an expired invitation cannot authorize contact. */
  readonly expiresAt?: string;
  /** Consumed invitations are single-use and cannot authorize another connection. */
  readonly consumed: boolean;
}

/** A verified, connection-scoped patient-unit relationship (ARC-07). */
export interface PatientUnitConnection {
  /** Opaque connection identifier returned after a verified connect command. */
  readonly id: string;
  /** Tenant that owns the connection. */
  readonly organizationId: string;
  /** Verified patient chart bound to the connection. */
  readonly patientId: string;
  /** Unit bound to the connection. */
  readonly unitId: string;
  /** Verified context that authorized the connection. */
  readonly context: ConnectionContext;
  /** Reference of the verified context used for idempotent matching. */
  readonly contextReference: string;
  /** Connection lifecycle state; only active connections represent access. */
  readonly state: 'active' | 'revoked';
  /** Audit actor that recorded the verification (synthetic in fixtures). */
  readonly verifiedBy: string;
  /** ISO-8601 time the connection was verified/recorded. */
  readonly verifiedAt: string;
}

/** Machine-readable reason a connection was not granted. */
export type ConnectDenialReason =
  | 'UNVERIFIED_CHART'
  | 'UNKNOWN_UNIT'
  | 'CROSS_TENANT_UNIT'
  | 'INACTIVE_UNIT'
  | 'NO_ELIGIBLE_RELATIONSHIP'
  | 'EXPIRED_INVITATION'
  | 'CONSUMED_INVITATION';

/** Result of a connect command: either one connection or a stable denial reason. */
export type ConnectResult =
  | { readonly ok: true; readonly connection: PatientUnitConnection }
  | { readonly ok: false; readonly reason: ConnectDenialReason };

/** Synthetic fixture input for the in-memory directory client. */
export interface DirectoryFixture {
  /** Active tenant used by the synthetic client for scoping checks. */
  readonly organizationId: string;
  /** Charts independently verified for this account (IAM-05). */
  readonly verifiedCharts: readonly string[];
  /** Care-unit directory records available to the synthetic client. */
  readonly units: readonly CareUnit[];
  /** Verified relationships evaluated for eligibility and connect commands. */
  readonly relationships: readonly VerifiedRelationship[];
  /** Current UTC instant used for invitation expiry, as an ISO-8601 string. */
  readonly now: string;
  /** Injected identifier generator so tests remain deterministic. */
  readonly newId: () => string;
}

/**
 * Typed boundary for the patient directory and connection commands.
 *
 * Production implementations use the generated API client and rely on
 * server-side authorization; this interface keeps the mobile flow testable
 * without exposing PHI or inferring eligibility from demographics.
 */
export interface CareUnitDirectoryClient {
  /**
   * List units a verified patient may contact.
   *
   * @param patientId independently verified chart identifier
   * @returns eligible same-tenant active units backed by an active, unconsumed,
   * unexpired verified relationship; empty for an unverified chart
   */
  listEligibleUnits(patientId: string): readonly CareUnit[];
  /**
   * Create or reuse a verified patient-unit connection for an eligible context.
   *
   * The command fails closed for unverified charts, unknown/cross-tenant/inactive
   * units, missing/expired/consumed relationships. It is idempotent for an
   * existing identical connection; invitation context is single-use.
   *
   * @param patientId independently verified chart identifier
   * @param unitId target care unit identifier
   * @param context verified relationship context authorizing the connection
   * @param reference upstream reference for the context
   * @returns the existing/new connection, or a stable denial reason
   */
  connect(
    patientId: string,
    unitId: string,
    context: ConnectionContext,
    reference: string,
  ): ConnectResult;
  /**
   * List connections created for a verified patient chart.
   *
   * @param patientId independently verified chart identifier
   * @returns connections for the chart, or empty when the chart is unverified
   */
  listConnections(patientId: string): readonly PatientUnitConnection[];
}
