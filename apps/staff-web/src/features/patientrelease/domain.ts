/**
 * Wire shapes and pure rules for patient report release decisions (XCH-06, PAT-02).
 *
 * Release state, kind, visibility and history come from the server; this module
 * only types those projections, parses them defensively, and evaluates which
 * actions the current state allows. It never derives clinical meaning and never
 * decides authorization on the client. All data is synthetic in tests.
 */

/** Release timing policy selected at authorization (XCH-06). */
export type ReleaseKind = 'IMMEDIATE' | 'TIMED' | 'HOLD';

/** Lifecycle state of one patient release authorization (XCH-06). */
export type ReleaseState = 'HELD' | 'AUTHORIZED' | 'WITHDRAWN' | 'CORRECTED';

/** Known release kinds in wire order. */
export const RELEASE_KINDS: readonly ReleaseKind[] = ['IMMEDIATE', 'TIMED', 'HOLD'];

/** Known release states. */
export const RELEASE_STATES: readonly ReleaseState[] = [
  'HELD',
  'AUTHORIZED',
  'WITHDRAWN',
  'CORRECTED',
];

/**
 * Immutable projection of one patient release authorization as returned by the
 * releases API. Fields mirror `com.aurevia.exchange.release.PatientRelease`.
 */
export interface PatientRelease {
  /** Opaque tenant-local release identifier. */
  id: string;
  /** Owning tenant identifier (server-derived). */
  organizationId: string;
  /** Patient whose chart the revision belongs to. */
  patientId: string;
  /** Immutable report revision identifier. */
  revisionId: string;
  /** Version of the referenced revision. */
  revisionVersion: number;
  /** Organization that issued the report revision. */
  issuingOrganizationId: string;
  /** Approved release policy version applied. */
  policyVersion: number;
  /** Timing policy: immediate, timed or hold. */
  kind: ReleaseKind;
  /** Current lifecycle state. */
  state: ReleaseState;
  /** Instant from which the release may be visible (ISO-8601). */
  effectiveFrom: string;
  /** Non-blank reason when the kind is HOLD; otherwise null. */
  holdReason: string | null;
  /** Review deadline for a hold (ISO-8601); otherwise null. */
  holdExpiresAt: string | null;
  /** User who lifted a hold; null when not lifted. */
  reviewedBy: string | null;
  /** Instant a hold was lifted; null when not lifted. */
  reviewedAt: string | null;
  /** Release replaced by this one after a correction; null when none. */
  supersedesId: string | null;
  /** Optimistic-concurrency version. */
  version: number;
  /** User who authorized the release. */
  createdBy: string;
  /** Instant the release was authorized (ISO-8601). */
  createdAt: string;
}

/**
 * Append-only decision record for one release as returned by the releases API.
 * Fields mirror `com.aurevia.exchange.release.ReleaseEvent`.
 */
export interface ReleaseEvent {
  /** Opaque tenant-local event identifier. */
  id: string;
  /** Release the event describes. */
  releaseId: string;
  /** Decision action key (e.g. AUTHORIZED, WITHDRAWN). */
  action: string;
  /** State before the decision, or null on authorization. */
  fromState: string | null;
  /** State after the decision. */
  toState: string;
  /** Non-sensitive reason supplied for the decision; null when none. */
  reason: string | null;
  /** Authenticated actor identifier (server-derived). */
  actorId: string;
  /** Instant the decision was committed (ISO-8601). */
  occurredAt: string;
}

/** Whether a free-text reason/note carries a non-blank explanation. */
export function hasReason(value: string): boolean {
  return value.trim() !== '';
}

/** Narrow an unknown wire value to a non-empty string. */
function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Narrow an unknown wire value to a nullable string (null passes through). */
function asNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return typeof value === 'string' ? value : undefined;
}

/** Narrow an unknown wire value to a finite integer number. */
function asInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/** Parse a wire kind; returns null when the value is not a known kind. */
export function parseReleaseKind(value: unknown): ReleaseKind | null {
  if (typeof value !== 'string') {
    return null;
  }
  const upper = value.toUpperCase();
  if (upper === 'IMMEDIATE' || upper === 'TIMED' || upper === 'HOLD') {
    return upper;
  }
  return null;
}

/** Parse a wire state; returns null when the value is not a known state. */
export function parseReleaseState(value: unknown): ReleaseState | null {
  if (typeof value !== 'string') {
    return null;
  }
  const upper = value.toUpperCase();
  if (upper === 'HELD' || upper === 'AUTHORIZED' || upper === 'WITHDRAWN' || upper === 'CORRECTED') {
    return upper;
  }
  return null;
}

interface ReleaseRequired {
  id: string; organizationId: string; patientId: string; revisionId: string; revisionVersion: number;
  issuingOrganizationId: string; policyVersion: number; kind: ReleaseKind; state: ReleaseState;
  effectiveFrom: string; version: number; createdBy: string; createdAt: string;
}

function parseReleaseStrings(r: Record<string, unknown>) {
  const id = asString(r.id); const organizationId = asString(r.organizationId); const patientId = asString(r.patientId);
  const revisionId = asString(r.revisionId); const issuingOrganizationId = asString(r.issuingOrganizationId);
  const effectiveFrom = asString(r.effectiveFrom); const createdBy = asString(r.createdBy); const createdAt = asString(r.createdAt);
  if (id === null || organizationId === null || patientId === null || revisionId === null || issuingOrganizationId === null || effectiveFrom === null || createdBy === null || createdAt === null) { return null; }
  return { id, organizationId, patientId, revisionId, issuingOrganizationId, effectiveFrom, createdBy, createdAt };
}

function parseReleaseRequired(r: Record<string, unknown>): ReleaseRequired | null {
  const kind = parseReleaseKind(r.kind);
  const state = parseReleaseState(r.state);
  if (kind === null || state === null) { return null; }
  const strings = parseReleaseStrings(r);
  if (strings === null) { return null; }
  const revisionVersion = asInteger(r.revisionVersion); const policyVersion = asInteger(r.policyVersion); const version = asInteger(r.version);
  if (revisionVersion === null || policyVersion === null || version === null) { return null; }
  return { ...strings, revisionVersion, policyVersion, version, kind, state };
}

/**
 * Parse a release projection from an unknown wire payload.
 *
 * @param value - unknown JSON value from the releases API
 * @returns a typed {@link PatientRelease}, or null when required fields are missing/invalid
 */
export function parsePatientRelease(value: unknown): PatientRelease | null {
  if (typeof value !== 'object' || value === null) { return null; }
  const r = value as Record<string, unknown>;
  const req = parseReleaseRequired(r);
  if (req === null) { return null; }
  const holdReason = asNullableString(r.holdReason);
  const holdExpiresAt = asNullableString(r.holdExpiresAt);
  const reviewedBy = asNullableString(r.reviewedBy);
  const reviewedAt = asNullableString(r.reviewedAt);
  const supersedesId = asNullableString(r.supersedesId);
  if (holdReason === undefined || holdExpiresAt === undefined || reviewedBy === undefined || reviewedAt === undefined || supersedesId === undefined) {
    return null;
  }
  return { ...req, holdReason, holdExpiresAt, reviewedBy, reviewedAt, supersedesId };
}

/**
 * Parse a release event from an unknown wire payload.
 *
 * @param value - unknown JSON value
 * @returns a typed {@link ReleaseEvent}, or null when required fields are missing/invalid
 */
export function parseReleaseEvent(value: unknown): ReleaseEvent | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const id = asString(record.id);
  const releaseId = asString(record.releaseId);
  const action = asString(record.action);
  const fromState = asNullableString(record.fromState);
  const toState = asString(record.toState);
  const reason = asNullableString(record.reason);
  const actorId = asString(record.actorId);
  const occurredAt = asString(record.occurredAt);
  if (
    id === null ||
    releaseId === null ||
    action === null ||
    fromState === undefined ||
    toState === null ||
    reason === undefined ||
    actorId === null ||
    occurredAt === null
  ) {
    return null;
  }
  return { id, releaseId, action, fromState, toState, reason, actorId, occurredAt };
}

/**
 * Parse a history response (an array of events) defensively.
 *
 * @param value - unknown JSON value from GET /releases/{id}/history
 * @returns the list of valid events (invalid entries are dropped, never fabricated)
 */
export function parseReleaseHistory(value: unknown): ReleaseEvent[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const events: ReleaseEvent[] = [];
  for (const item of value) {
    const parsed = parseReleaseEvent(item);
    if (parsed !== null) {
      events.push(parsed);
    }
  }
  return events;
}

/** Whether a release is in a terminal state (no further transitions). */
export function isTerminal(state: ReleaseState): boolean {
  return state === 'WITHDRAWN' || state === 'CORRECTED';
}

/** Whether a held release can be lifted (HELD -> AUTHORIZED). */
export function canLiftHold(state: ReleaseState): boolean {
  return state === 'HELD';
}

/** Whether a release can be withdrawn (HELD or AUTHORIZED). */
export function canWithdraw(state: ReleaseState): boolean {
  return state === 'HELD' || state === 'AUTHORIZED';
}

/** Whether a release can be corrected (AUTHORIZED only). */
export function canCorrect(state: ReleaseState): boolean {
  return state === 'AUTHORIZED';
}

/**
 * Whether the release is currently visible to the patient, mirroring server logic.
 *
 * @param release - the release projection
 * @param now - current instant as milliseconds since epoch
 * @returns true only for an AUTHORIZED release whose effectiveFrom is not in the future
 */
export function visibleNow(release: PatientRelease, now: number): boolean {
  if (release.state !== 'AUTHORIZED') {
    return false;
  }
  const effective = Date.parse(release.effectiveFrom);
  if (Number.isNaN(effective)) {
    return false;
  }
  return effective <= now;
}

/** Revision identifier syntax enforced by `ReleaseService.java`. */
const REVISION_ID_PATTERN = /^[A-Za-z0-9._:-]{3,128}$/;

/** Strict ISO-8601 UTC instant syntax matching Java `Instant.parse`. */
const UTC_INSTANT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?Z$/;

/** Whether a calendar date exists in UTC without silent month/day rollover. */
function isValidUtcDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Parse a trimmed ISO-8601 UTC instant string, or return null when invalid. */
function parseUtcInstant(raw: string): number | null {
  const trimmed = raw.trim();
  const match = UTC_INSTANT_PATTERN.exec(trimmed);
  if (match === null) {
    return null;
  }
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  if (!isValidUtcDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
    return null;
  }
  return Date.parse(trimmed);
}

/** Draft fields collected when authorizing a release. */
export interface AuthorizeDraft {
  kind: ReleaseKind;
  effectiveFrom: string;
  holdReason: string;
  holdExpiresAt: string;
}

/** Validation result for an authorize form. */
export type AuthorizeValidation =
  | { ok: true }
  | {
      ok: false;
      error:
        | 'missingEffectiveFrom'
        | 'invalidEffectiveFrom'
        | 'missingHoldReason'
        | 'missingHoldExpiresAt'
        | 'invalidHoldExpiresAt'
        | 'holdExpiresInPast';
    };

/**
 * Validate an authorize-release draft against XCH-06 kind and backend instant rules.
 *
 * @param draft - authorize form values (trimmed before validation)
 * @param now - current instant as milliseconds since epoch
 * @returns ok or a specific validation error key
 */
export function validateAuthorizeDraft(draft: AuthorizeDraft, now: number): AuthorizeValidation {
  if (draft.kind === 'TIMED') {
    if (!hasReason(draft.effectiveFrom)) {
      return { ok: false, error: 'missingEffectiveFrom' };
    }
    if (parseUtcInstant(draft.effectiveFrom) === null) {
      return { ok: false, error: 'invalidEffectiveFrom' };
    }
  }
  if (draft.kind === 'HOLD') {
    if (!hasReason(draft.holdReason)) {
      return { ok: false, error: 'missingHoldReason' };
    }
    if (!hasReason(draft.holdExpiresAt)) {
      return { ok: false, error: 'missingHoldExpiresAt' };
    }
    const expiry = parseUtcInstant(draft.holdExpiresAt);
    if (expiry === null) {
      return { ok: false, error: 'invalidHoldExpiresAt' };
    }
    if (expiry <= now) {
      return { ok: false, error: 'holdExpiresInPast' };
    }
  }
  return { ok: true };
}

/** Validation result for a correction form. */
export type CorrectValidation =
  | { ok: true }
  | {
      ok: false;
      error:
        | 'missingCorrectedRevisionId'
        | 'invalidCorrectedRevisionId'
        | 'sameCorrectedRevisionId'
        | 'missingCorrectedRevisionVersion'
        | 'missingCorrectionReason';
    };

/**
 * Validate a correction draft against backend format and distinctness rules.
 *
 * @param correctedRevisionId - replacement revision identifier
 * @param correctedRevisionVersion - replacement revision version (positive integer)
 * @param reason - non-sensitive correction reason
 * @param currentRevisionId - current release revision identifier to prevent self-correction
 * @returns ok or a specific validation error key
 */
export function validateCorrectDraft(
  correctedRevisionId: string,
  correctedRevisionVersion: number,
  reason: string,
  currentRevisionId?: string,
): CorrectValidation {
  const trimmedId = correctedRevisionId.trim();
  if (trimmedId === '') {
    return { ok: false, error: 'missingCorrectedRevisionId' };
  }
  if (!REVISION_ID_PATTERN.test(trimmedId)) {
    return { ok: false, error: 'invalidCorrectedRevisionId' };
  }
  if (trimmedId === currentRevisionId?.trim()) {
    return { ok: false, error: 'sameCorrectedRevisionId' };
  }
  if (!Number.isInteger(correctedRevisionVersion) || correctedRevisionVersion < 1) {
    return { ok: false, error: 'missingCorrectedRevisionVersion' };
  }
  if (!hasReason(reason)) {
    return { ok: false, error: 'missingCorrectionReason' };
  }
  return { ok: true };
}
