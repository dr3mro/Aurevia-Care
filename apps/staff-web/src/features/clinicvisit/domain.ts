/**
 * Domain types and pure rules for the clinic visit worklist screen.
 *
 * The types mirror the backend check-in/worklist records so the UI can render
 * and submit tenant-scoped commands without relying on untyped maps. The
 * helpers keep role gating and form validation deterministic and easy to test.
 */

/** One worklist row returned by GET /api/v1/clinic/worklist. */
export interface WorklistItem {
  /** Opaque worklist entry identifier. */
  id: string;
  /** Scheduled appointment identifier, or null for a walk-in intake row. */
  appointmentId: string | null;
  /** Intake reason for a walk-in, or null for a scheduled booking. */
  intakeReason: string | null;
  /** Patient identifier the row belongs to. */
  patientId: string;
  /** Facility code that scopes the worklist. */
  facilityCode: string;
  /** Scheduled start instant, or null for a walk-in. */
  startsAt: string | null;
  /** Configured priority, higher sorts first within a time. */
  priority: number;
  /** Active member currently assigned, or null when unassigned. */
  assigneeSubject: string | null;
  /** Instant of the current assignment, or null when unassigned. */
  assignedAt: string | null;
  /** Optimistic-concurrency version of the worklist entry. */
  version: number;
}

/** Immutable identity verification evidence returned by the clinic API. */
export interface Verification {
  id: string;
  appointmentId: string;
  patientId: string;
  facilityCode: string;
  method: string;
  identifiers: readonly string[];
  alternateCode: string | null;
  alternateReason: string | null;
  verifier: string;
  verifiedAt: string;
}

/** Appointment projection used for versioned clinic/appointment commands. */
export interface AppointmentSummary {
  id: string;
  version: number;
  patientId: string;
  facilityCode: string;
  clinicianCode: string | null;
  roomCode: string | null;
  visitType: string;
  startsAt: string;
  endsAt: string;
  state: string;
}

/** Identity verification form value. */
export interface VerifyIdentityInput {
  appointmentId: string;
  identifiers: readonly string[];
  method: 'two_identifiers' | 'documented_alternate';
  alternateCode: string;
  alternateReason: string;
}

/** Walk-in intake form value. */
export interface IntakeInput {
  facilityCode: string;
  patientId: string;
  reason: string;
}

/** Vitals capture value with explicit units and measurement time (CLN-03). */
export interface VitalsInput {
  patientId: string;
  kind: string;
  value: string;
  unit: string;
  measuredAt: string;
}

/** Result of validating a vitals form. */
export type VitalsValidation =
  | { ok: true; value: { kind: string; value: number; unit: string; measuredAt: string; patientId: string } }
  | { ok: false; error: 'missing' | 'invalid-number' | 'invalid-time' };

/**
 * Returns true when the role may record vitals (CLN-02).
 *
 * Reception may run clerical workflow but must not record vitals; clinician
 * and clinical assistant roles may record vitals per backend WorklistPolicy.
 */
export function canRecordVitals(role: string): boolean {
  return role === 'clinical_assistant' || role === 'clinician';
}

/**
 * Returns true when the role may open an encounter (CLN-02).
 */
export function canOpenEncounter(role: string): boolean {
  return role === 'clinician';
}

/**
 * Returns true when the role may perform reception check-in workflow actions.
 */
export function canManageReception(role: string): boolean {
  return role === 'reception' || role === 'tenant_admin';
}

/**
 * Normalizes a list of identifier strings by trimming and dropping empties.
 */
export function normalizeIdentifiers(values: readonly string[]): string[] {
  return values.map((value) => value.trim()).filter((value) => value.length > 0);
}

/**
 * Validates identity verification input. Standard verification requires two
 * identifiers; a documented alternate requires code and reason.
 */
export function validateVerification(input: VerifyIdentityInput): string | null {
  if (input.appointmentId.trim().length === 0) {
    return 'appointment-required';
  }
  if (input.method === 'documented_alternate') {
    if (input.alternateCode.trim().length === 0 || input.alternateReason.trim().length === 0) {
      return 'alternate-required';
    }
    return null;
  }
  if (normalizeIdentifiers(input.identifiers).length < 2) {
    return 'two-identifiers-required';
  }
  return null;
}

/**
 * Validates walk-in intake input.
 */
export function validateIntake(input: IntakeInput): string | null {
  if (input.facilityCode.trim().length === 0) {
    return 'facility-required';
  }
  if (input.patientId.trim().length === 0) {
    return 'patient-required';
  }
  if (input.reason.trim().length === 0) {
    return 'reason-required';
  }
  return null;
}

/**
 * Validates vitals input. Units and measurement time are required.
 */
export function validateVitals(input: VitalsInput): VitalsValidation {
  const kind = input.kind.trim();
  const unit = input.unit.trim();
  const measuredAt = input.measuredAt.trim();
  const patientId = input.patientId.trim();
  if (kind.length === 0 || unit.length === 0 || measuredAt.length === 0 || input.value.trim().length === 0 || patientId.length === 0) {
    return { ok: false, error: 'missing' };
  }
  const value = Number(input.value);
  if (!Number.isFinite(value)) {
    return { ok: false, error: 'invalid-number' };
  }
  const time = Date.parse(measuredAt);
  if (Number.isNaN(time)) {
    return { ok: false, error: 'invalid-time' };
  }
  return { ok: true, value: { kind, value, unit, measuredAt: new Date(time).toISOString(), patientId } };
}

/**
 * Returns true when a handoff can proceed (row has an active assignee).
 */
export function canHandoff(item: Pick<WorklistItem, 'assigneeSubject'>): boolean {
  return item.assigneeSubject !== null && item.assigneeSubject.trim().length > 0;
}

/**
 * Formats a worklist row label for announcements.
 */
export function worklistRowLabel(item: Pick<WorklistItem, 'patientId' | 'appointmentId' | 'id'>): string {
  return item.appointmentId ?? item.patientId;
}
