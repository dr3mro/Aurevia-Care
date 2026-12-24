/**
 * Synthetic in-memory care-unit directory client for patient mobile (MSG-01, ARC-07).
 *
 * This module mirrors server-side verification and tenant scoping rules so the
 * patient flow can be exercised deterministically without a backend or patient
 * data. It is not an authorization source: production uses the generated API
 * client and server-side checks. The fixture is held in memory only; no
 * persistent clinical cache is written.
 */
import type {
  CareUnit,
  CareUnitDirectoryClient,
  ConnectResult,
  ConnectionContext,
  DirectoryFixture,
  PatientUnitConnection,
  VerifiedRelationship,
} from './types';

/**
 * Whether a relationship may currently authorize a connection (MSG-01, IAM-05).
 *
 * Consumed or expired invitations/relationships must not authorize contact so
 * access is single-use and time-bound (prevents replay/stale access).
 *
 * @param relationship verified upstream relationship
 * @param now current UTC instant as an ISO-8601 string
 * @returns true only while active, unconsumed and unexpired
 */
function isUsable(relationship: VerifiedRelationship, now: string): boolean {
  if (!relationship.active || relationship.consumed) {
    return false;
  }
  return relationship.expiresAt === undefined || relationship.expiresAt > now;
}

/**
 * Select the care units a verified patient may contact.
 *
 * A directory entry alone grants nothing: a unit appears only when an active
 * verified relationship ties that exact patient to that exact unit in the same
 * organization. This blocks arbitrary directory contact and cross-unit sharing.
 *
 * @param units all care units visible to the app
 * @param relationships verified relationships for the current account
 * @param patientId currently selected verified chart
 * @param now current UTC instant as an ISO-8601 string
 * @returns eligible units in directory order
 */
export function eligibleUnits(
  units: readonly CareUnit[],
  relationships: readonly VerifiedRelationship[],
  patientId: string,
  now: string,
): readonly CareUnit[] {
  return units.filter((candidate) =>
    candidate.active && relationships.some((relationship) =>
      relationship.patientId === patientId
      && relationship.unitId === candidate.id
      && relationship.organizationId === candidate.organizationId
      && isUsable(relationship, now)));
}

/**
 * Create a synthetic, deterministic directory client for MSG-01 / ARC-07.
 *
 * It mirrors the server's verification and scoping rules so the patient flow can
 * be exercised without a backend or patient data. The in-memory fixture is not a
 * patient record store and writes no persistent clinical cache. Production
 * clients must use the generated API client and rely on server-side
 * authorization.
 *
 * @param fixture synthetic units, relationships and deterministic clock
 * @returns a typed directory client
 */
export function createSyntheticCareUnitClient(fixture: DirectoryFixture): CareUnitDirectoryClient {
  let relationships: readonly VerifiedRelationship[] = fixture.relationships;
  let connections: readonly PatientUnitConnection[] = [];

  function findRelationship(
    patientId: string,
    unitId: string,
    context: ConnectionContext,
    reference: string,
  ): VerifiedRelationship | undefined {
    return relationships.find((candidate) =>
      candidate.patientId === patientId
      && candidate.unitId === unitId
      && candidate.context === context
      && candidate.reference === reference
      && candidate.organizationId === fixture.organizationId
      && candidate.active);
  }

  return {
    listEligibleUnits(patientId: string): readonly CareUnit[] {
      if (!fixture.verifiedCharts.includes(patientId)) {
        // Why: unverified charts must not see or probe directory eligibility.
        return [];
      }
      // A directory listing is never an authorization: constrain the visible
      // units to the active tenant before applying relationship eligibility.
      const inTenant = fixture.units.filter((candidate) => candidate.organizationId === fixture.organizationId);
      return eligibleUnits(inTenant, relationships, patientId, fixture.now);
    },

    connect(patientId: string, unitId: string, context: ConnectionContext, reference: string): ConnectResult {
      if (!fixture.verifiedCharts.includes(patientId)) {
        // Why: no unlinked/unverified account may create a connection.
        return { ok: false, reason: 'UNVERIFIED_CHART' };
      }
      const unit = fixture.units.find((candidate) => candidate.id === unitId);
      if (unit === undefined) {
        // Why: unknown targets fail closed (no implicit unit creation/trust).
        return { ok: false, reason: 'UNKNOWN_UNIT' };
      }
      if (unit.organizationId !== fixture.organizationId) {
        // Why: tenant boundary is enforced before any relationship check.
        return { ok: false, reason: 'CROSS_TENANT_UNIT' };
      }
      if (!unit.active) {
        // Why: inactive/unstaffed units must not accept new connections.
        return { ok: false, reason: 'INACTIVE_UNIT' };
      }
      const existing = connections.find((candidate) =>
        candidate.patientId === patientId
        && candidate.unitId === unitId
        && candidate.context === context
        && candidate.contextReference === reference);
      if (existing !== undefined) {
        return { ok: true, connection: existing };
      }
      const relationship = findRelationship(patientId, unitId, context, reference);
      if (relationship === undefined) {
        // Why: directory presence or demographics never authorize contact.
        return { ok: false, reason: 'NO_ELIGIBLE_RELATIONSHIP' };
      }
      if (relationship.expiresAt !== undefined && relationship.expiresAt <= fixture.now) {
        // Why: invitations are time-bound to prevent stale access.
        return { ok: false, reason: 'EXPIRED_INVITATION' };
      }
      if (relationship.consumed) {
        // Why: invitations are single-use to prevent replay.
        return { ok: false, reason: 'CONSUMED_INVITATION' };
      }
      if (context === 'invitation') {
        relationships = relationships.map((candidate) =>
          candidate.id === relationship.id ? { ...candidate, consumed: true } : candidate);
      }
      const connection: PatientUnitConnection = {
        id: fixture.newId(),
        organizationId: fixture.organizationId,
        patientId,
        unitId,
        context,
        contextReference: reference,
        state: 'active',
        verifiedBy: 'patient-user',
        verifiedAt: fixture.now,
      };
      connections = [...connections, connection];
      return { ok: true, connection };
    },

    listConnections(patientId: string): readonly PatientUnitConnection[] {
      if (!fixture.verifiedCharts.includes(patientId)) {
        return [];
      }
      return connections.filter((candidate) => candidate.patientId === patientId);
    },
  };
}
