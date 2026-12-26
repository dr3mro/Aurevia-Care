/**
 * Domain types and pure rules for the clinic visit worklist screen.
 *
 * The types mirror the backend check-in/worklist records so the UI can render
 * and submit tenant-scoped commands without relying on untyped maps. The
 * helpers keep role gating and form validation deterministic and easy to test.
 */

/** Issuer-scoped or independently verified identifier categories (`WorkflowInputs.STRONG`). */
export const STRONG_IDENTIFIER_CATEGORIES = ['MRN', 'GOV_ID', 'PATIENT_ACCOUNT'] as const;

/** All identifier categories accepted at check-in (`WorkflowInputs.ALLOWED`). */
export const IDENTIFIER_CATEGORIES = [
  'MRN',
  'GOV_ID',
  'PATIENT_ACCOUNT',
  'DOB',
  'VISIT_DATE',
] as const;

/** One bounded identifier category accepted by `/api/v1/clinic/verifications`. */
export type IdentifierCategory = (typeof IDENTIFIER_CATEGORIES)[number];

/** Maximum number of identifier categories accepted by the backend. */
const MAX_IDENTIFIERS = 6;
/** Maximum length of an optional appointment reason (`SchedulingInputs.MAX_REASON`). */
const MAX_REASON_LENGTH = 200;
const ALLOWED_IDENTIFIER_SET: ReadonlySet<string> = new Set(IDENTIFIER_CATEGORIES);
const STRONG_IDENTIFIER_SET: ReadonlySet<string> = new Set(STRONG_IDENTIFIER_CATEGORIES);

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
  /** Opaque verification record identifier. */
  id: string;
  /** Verified appointment identifier. */
  appointmentId: string;
  /** Patient identifier tied to the appointment. */
  patientId: string;
  /** Facility code where verification occurred. */
  facilityCode: string;
  /** Verification method key. */
  method: string;
  /** Normalized identifier categories recorded for standard verification. */
  identifiers: readonly string[];
  /** Approved alternate workflow code, or null for standard verification. */
  alternateCode: string | null;
  /** Reason explaining the alternate process, or null for standard verification. */
  alternateReason: string | null;
  /** Subject identifier of the verifier. */
  verifier: string;
  /** Server timestamp when verification was recorded. */
  verifiedAt: string;
}

/** Appointment projection used for versioned clinic/appointment commands. */
export interface AppointmentSummary {
  /** Opaque appointment identifier. */
  id: string;
  /** Optimistic-concurrency version used for `If-Match`. */
  version: number;
  /** Patient identifier. */
  patientId: string;
  /** Facility code hosting the appointment. */
  facilityCode: string;
  /** Assigned clinician resource code, or null. */
  clinicianCode: string | null;
  /** Assigned room resource code, or null. */
  roomCode: string | null;
  /** Visit type code. */
  visitType: string;
  /** Scheduled start instant. */
  startsAt: string;
  /** Scheduled end instant. */
  endsAt: string;
  /** Current appointment lifecycle state. */
  state: string;
}

/** Identity verification form value. */
export interface VerifyIdentityInput {
  /** Appointment identifier to verify. */
  appointmentId: string;
  /** Selected identifier category codes. */
  identifiers: readonly string[];
  /** Verification method selected by staff. */
  method: 'two_identifiers' | 'documented_alternate';
  /** Site-approved alternate workflow code. */
  alternateCode: string;
  /** Explanation when using a documented alternate. */
  alternateReason: string;
}

/** Validation failure code returned by {@link validateVerification}. */
export type VerificationValidationError =
  | 'appointment-required'
  | 'alternate-required'
  | 'two-identifiers-required'
  | 'invalid-identifiers'
  | 'strong-identifier-required';

/** Walk-in intake form value. */
export interface IntakeInput {
  /** Facility code receiving the walk-in patient. */
  facilityCode: string;
  /** Patient identifier. */
  patientId: string;
  /** Intake reason text. */
  reason: string;
}

/** Vitals capture value with explicit units and measurement time (CLN-03). */
export interface VitalsInput {
  /** Patient identifier the measurement belongs to. */
  patientId: string;
  /** Measurement label (e.g. `pulse`). */
  kind: string;
  /** Raw measurement value entered by the user. */
  value: string;
  /** Measurement unit (e.g. `/min`). */
  unit: string;
  /** Raw measurement timestamp entered by the user. */
  measuredAt: string;
}

/** Command input for recording a clinician-observed vital sign (CLN-03). */
export interface RecordVitalsInput {
  /** Patient identifier the measurement belongs to. */
  patientId: string;
  /** Optional encounter/appointment identifier, or null when unlinked. */
  encounterId: string | null;
  /** Measurement description sent as `originalText`. */
  originalText: string;
  /** Measurement value formatted as text per the chart-entry contract. */
  value: string;
  /** Measurement unit (e.g. `/min`). */
  unit: string;
  /** Measurement instant as an ISO-8601 UTC timestamp. */
  measuredAt: string;
}

/** Vital chart entry returned by POST /api/v1/chart/records/entries (CLN-03). */
export interface VitalEntryRecord {
  /** Opaque chart-entry identifier. */
  id: string;
  /** Patient identifier the entry belongs to. */
  patientId: string;
  /** Optional encounter identifier. */
  encounterId: string | null;
  /** Chart-entry family; always `VITAL` for vitals capture. */
  type: 'VITAL';
  /** Human-readable measurement description. */
  originalText: string;
  /** Provenance source; always `CLINICIAN_OBSERVED` from this flow. */
  source: 'CLINICIAN_OBSERVED';
  /** Clinical assertion; always `PRESENT` for captured vitals. */
  presence: 'PRESENT';
  /** Verification lifecycle state; starts as `UNVERIFIED`. */
  verification: 'UNVERIFIED' | 'VERIFIED';
  /** Measurement instant as ISO-8601 UTC text. */
  measuredAt: string | null;
  /** Recorded measurement value text. */
  value: string | null;
  /** Recorded measurement unit. */
  unit: string | null;
  /** Accountable clinical author, or null until verified by a clinician. */
  clinicalAuthor: string | null;
  /** Server-derived authenticated data-entry actor. */
  dataEntryActor: string;
  /** Optimistic-concurrency version of the chart entry. */
  version: number;
  /** Server timestamp when the entry was recorded. */
  recordedAt: string;
}

/** Result of validating a vitals form. */
export type VitalsValidation =
  | {
      ok: true;
      value: { kind: string; value: number; unit: string; measuredAt: string; patientId: string };
    }
  | { ok: false; error: 'missing' | 'invalid-number' | 'invalid-time' };

/** Appointment reschedule form value. */
export interface RescheduleInput {
  /** Raw target start timestamp entered by the user. */
  startsAt: string;
  /** Optional reason required by the server only when overriding availability. */
  overrideReason: string;
}

/** Result of validating an appointment reschedule form. */
export type RescheduleValidation =
  | { ok: true; value: { startsAt: string; overrideReason: string | null } }
  | { ok: false; error: 'time-required' | 'invalid-time' | 'reason-too-long' };

/**
 * Returns true when the role may record vitals (CLN-02, CLN-03).
 *
 * Reception may run clerical workflow but must not record vitals; clinician
 * and clinical assistant roles may record vitals per `WorklistPolicy` and
 * `ChartActionPolicy`.
 */
export function canRecordVitals(role: string): boolean {
  return role === 'clinical_assistant' || role === 'clinician';
}

/**
 * Returns true when the role may open an encounter (`WorklistPolicy.ENCOUNTER_OPEN`).
 */
export function canOpenEncounter(role: string): boolean {
  return role === 'clinician';
}

/**
 * Returns true when the role may start or complete an appointment (`ActionPolicy`).
 */
export function canStartOrComplete(role: string): boolean {
  return role === 'clinician' || role === 'tenant_admin';
}

/**
 * Returns true when the role may perform reception check-in workflow actions
 * (`WorklistPolicy` clerical actions and `ActionPolicy` no-show/reschedule).
 */
export function canManageReception(role: string): boolean {
  return role === 'reception' || role === 'tenant_admin';
}

/**
 * Returns true when the role may hand off a worklist item (`WorklistPolicy.HANDOFF`).
 */
export function canHandoffRole(role: string): boolean {
  return role === 'reception' || role === 'tenant_admin' || role === 'clinical_assistant';
}

/**
 * Normalizes identifier categories by trimming, uppercasing, and dropping empties,
 * matching `WorkflowInputs.identifiers`.
 */
export function normalizeIdentifiers(values: readonly string[]): string[] {
  return values.map((value) => value.trim().toUpperCase()).filter((value) => value.length > 0);
}

/** Validate normalized identifier category rules against `WorkflowInputs.identifiers`. */
function validateIdentifierCategories(
  values: readonly string[],
): VerificationValidationError | null {
  const normalized = normalizeIdentifiers(values);
  if (normalized.length < 2) {
    return 'two-identifiers-required';
  }
  if (normalized.length > MAX_IDENTIFIERS) {
    return 'invalid-identifiers';
  }
  const unique = new Set<string>();
  let hasStrong = false;
  for (const category of normalized) {
    if (!ALLOWED_IDENTIFIER_SET.has(category) || unique.has(category)) {
      return 'invalid-identifiers';
    }
    unique.add(category);
    if (STRONG_IDENTIFIER_SET.has(category)) {
      hasStrong = true;
    }
  }
  return hasStrong ? null : 'strong-identifier-required';
}

/**
 * Validates identity verification input against `WorkflowInputs.java`.
 *
 * Standard verification requires 2–6 distinct allowed categories with at least
 * one issuer-scoped or independently verified category (`MRN`, `GOV_ID`, or
 * `PATIENT_ACCOUNT`). A documented alternate requires both code and reason.
 */
export function validateVerification(
  input: VerifyIdentityInput,
): VerificationValidationError | null {
  if (input.appointmentId.trim().length === 0) {
    return 'appointment-required';
  }
  if (input.method === 'documented_alternate') {
    if (input.alternateCode.trim().length === 0 || input.alternateReason.trim().length === 0) {
      return 'alternate-required';
    }
    return null;
  }
  return validateIdentifierCategories(input.identifiers);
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
 * Validates appointment reschedule input without throwing on invalid dates.
 *
 * Matches `AppointmentService.reschedule`: `startsAt` must parse as a valid
 * instant, while `overrideReason` is optional (blank becomes `null`) and
 * bounded to 200 characters when supplied.
 */
export function validateReschedule(input: RescheduleInput): RescheduleValidation {
  const startsAtText = input.startsAt.trim();
  if (startsAtText.length === 0) {
    return { ok: false, error: 'time-required' };
  }
  const timestamp = Date.parse(startsAtText);
  if (Number.isNaN(timestamp)) {
    return { ok: false, error: 'invalid-time' };
  }
  const trimmedReason = input.overrideReason.trim();
  if (trimmedReason.length > MAX_REASON_LENGTH) {
    return { ok: false, error: 'reason-too-long' };
  }
  return {
    ok: true,
    value: {
      startsAt: new Date(timestamp).toISOString(),
      overrideReason: trimmedReason.length > 0 ? trimmedReason : null,
    },
  };
}

/**
 * Validates vitals input. Units and measurement time are required.
 */
export function validateVitals(input: VitalsInput): VitalsValidation {
  const kind = input.kind.trim();
  const unit = input.unit.trim();
  const measuredAt = input.measuredAt.trim();
  const patientId = input.patientId.trim();
  if (
    kind.length === 0 ||
    unit.length === 0 ||
    measuredAt.length === 0 ||
    input.value.trim().length === 0 ||
    patientId.length === 0
  ) {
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
  return {
    ok: true,
    value: { kind, value, unit, measuredAt: new Date(time).toISOString(), patientId },
  };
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
export function worklistRowLabel(
  item: Pick<WorklistItem, 'patientId' | 'appointmentId' | 'id'>,
): string {
  return item.appointmentId ?? item.patientId;
}
