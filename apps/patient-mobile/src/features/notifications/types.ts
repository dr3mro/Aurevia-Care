/**
 * Shared types for the patient push-notification feature (PAT-01, MSG-05).
 *
 * This module owns no clinical data. It reuses the tenant-scoped device and
 * generic-notice types from the appointments domain so notification behaviour
 * stays consistent with the slice that owns push registration state.
 */

import type {
  DeviceToken,
  GenericNotice,
  InvalidTokenEvent,
  InvalidTokenReason,
  LocalId,
  OrganizationId,
} from '../appointments/types';

export type {
  DeviceToken,
  GenericNotice,
  InvalidTokenEvent,
  InvalidTokenReason,
  LocalId,
  OrganizationId,
};

/**
 * Host-owned source of device registrations for the signed-in patient session.
 *
 * The host (identity/account layer) owns the authoritative device registry; the
 * patient shell must not invent or fall back to synthetic registrations. The
 * shell projects registrations through tenant- and patient-scoped eligibility
 * helpers (`commandForSession`/`applyRegistration` then `eligibleTokens`) so a
 * foreign-tenant, foreign-patient or inactive device is never offered as a
 * revocation target or delivery recipient.
 */
export interface DeviceRegistrationSource {
  /** Registrations known to the host for projection into the tenant registry. */
  readonly registrations: readonly DeviceToken[];
}

/**
 * A verified session transition that can change push registration.
 *
 * Only a verified sign-in or sign-out may register or revoke a device; the
 * organization and device come from the authenticated session, never from an
 * untrusted push payload.
 */
export type SessionEvent =
  | {
      /** The patient has completed sign-in on this device. */
      readonly kind: 'signed_in';
      /** Tenant that owns the session and the device registration. */
      readonly organizationId: OrganizationId;
      /** Device token to register for the verified patient. */
      readonly device: DeviceToken;
    }
  | {
      /** The patient has signed out; the device must stop receiving push. */
      readonly kind: 'signed_out';
      /** Tenant that owns the session and the device registration. */
      readonly organizationId: OrganizationId;
      /** Device token to revoke so no signed-out delivery is possible. */
      readonly device: DeviceToken;
    };

/**
 * The registration side effect the app must perform for a session transition.
 *
 * Commands carry the tenant id explicitly so the registry update can be scoped
 * to one organization and never touch another tenant's devices.
 */
export type RegistrationCommand =
  | {
      /** Register the device after a verified sign-in. */
      readonly kind: 'register';
      /** Tenant that owns the registration. */
      readonly organizationId: OrganizationId;
      /** Device to register for the signed-in patient. */
      readonly device: DeviceToken;
    }
  | {
      /** Revoke the device after a verified sign-out. */
      readonly kind: 'unregister';
      /** Tenant that owns the registration. */
      readonly organizationId: OrganizationId;
      /** Device to revoke; identity is scoped to tenant and patient. */
      readonly device: DeviceToken;
    };

/**
 * Provider disposition for one delivery attempt, without the provider token.
 *
 * The token value is intentionally absent so logging and tests can record the
 * outcome without leaking a credential that could be replayed.
 */
export type DeliveryDisposition =
  | { /** The provider accepted the notice for delivery. */ readonly kind: 'accepted' }
  | {
      /** The provider rejected the token as unusable. */
      readonly kind: 'invalid';
      /** Provider-reported reason used to invalidate the local registration. */
      readonly reason: InvalidTokenReason;
    };

/**
 * Injected push boundary; expected failures are dispositions, never throws.
 *
 * Keeping the gateway behind an interface lets tests inject deterministic
 * outcomes and keeps the delivery logic free of provider SDK details.
 */
export interface PushGateway {
  /**
   * Send a generic notice to one provider token.
   *
   * @param token provider device token; never logged or persisted by callers
   * @param notice fixed generic notice that carries no clinical content
   * @returns the provider disposition for this attempt
   */
  send(token: string, notice: GenericNotice): Promise<DeliveryDisposition>;
}

/**
 * Non-sensitive sink for invalid-token log events.
 *
 * Implementations must record only the event's safe fields (tenant, device id,
 * reason, timestamp) and must never include the provider token or PHI.
 */
export interface NoticeLogger {
  /**
   * Record that a provider rejected a device token.
   *
   * @param event sanitized invalid-token event with no provider token
   */
  invalidToken(event: InvalidTokenEvent): void;
}

/**
 * An item kept in the authenticated inbox until the patient opens it.
 *
 * Inbox items survive delivery failures so a missed push does not hide the
 * update; the detail is resolved only after authentication via `detailRef`.
 */
export interface InboxItem {
  /** Stable local inbox item identifier. */
  readonly id: LocalId;
  /** Opaque tenant-scoped reference resolved only after authentication. */
  readonly detailRef: string;
}

/**
 * One delivery attempt and its outcome; carries no clinical payload.
 *
 * Outcomes are keyed by device id (not token) so audit/debug views can confirm
 * which registration was attempted without exposing the provider credential.
 */
export interface DeliveryOutcome {
  /** Local device registration id that was targeted. */
  readonly deviceId: LocalId;
  /** Provider disposition for this device attempt. */
  readonly disposition: DeliveryDisposition;
}

/**
 * Result of dispatching one generic notice to a patient's devices.
 *
 * The registry is returned so callers can persist invalidation decisions; the
 * inbox is returned unchanged to make the "never filtered by delivery" invariant
 * explicit at the call site.
 */
export interface DispatchResult {
  /** Updated tenant-keyed device registry after any invalidation. */
  readonly devices: Map<string, DeviceToken>;
  /** The inbox is unchanged by delivery, successful or failed (ARC-07). */
  readonly inbox: readonly InboxItem[];
  /** Per-device outcomes in dispatch order. */
  readonly outcomes: readonly DeliveryOutcome[];
}
