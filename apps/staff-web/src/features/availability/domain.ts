/**
 * Domain types and validation for scheduling administration (CLN-01, ADM-01).
 * Values are validated as local wall-clock inputs; this module never converts
 * availability times to UTC or Date objects so DST wall-clock windows are kept
 * exactly as entered.
 */
import type { AvailabilityMessageKey } from './messages';

/** Supported protected resource kinds (contract enum). */
export type ResourceKind = 'clinician' | 'room';

/** Draft for creating a schedulable resource. */
export interface ResourceDraft {
  facilityCode: string;
  kind: ResourceKind;
  code: string;
  displayName: string;
}

/** Draft for creating a weekly availability window. */
export interface AvailabilityDraft {
  resourceCode: string;
  weekday: string;
  startLocal: string;
  endLocal: string;
}

/** Draft for creating a visit type. */
export interface VisitTypeDraft {
  code: string;
  durationMinutes: string;
}

/** A facility code that was explicitly loaded. */
export interface AppliedFacility {
  facilityCode: string;
}

/** ISO-8601 weekday numbers (1=Monday ... 7=Sunday). */
export const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** Weekday label key lookup by ISO-8601 number. */
const weekdayMessageKey: Record<number, AvailabilityMessageKey> = {
  1: 'monday',
  2: 'tuesday',
  3: 'wednesday',
  4: 'thursday',
  5: 'friday',
  6: 'saturday',
  7: 'sunday',
};

/** Label key for an ISO weekday number (1-7). */
export function weekdayLabelKey(day: number): AvailabilityMessageKey {
  const key = weekdayMessageKey[day];
  if (key !== undefined) {
    return key;
  }
  return 'monday';
}

/** Trim a code-like value for validation/submission. */
export function normalizeCode(value: string): string {
  return value.trim();
}

/**
 * True when a facility/resource/visit-type code matches the backend format:
 * 2-32 uppercase letters, digits, underscore, or hyphen.
 */
export function isValidCode(value: string): boolean {
  return /^[A-Z0-9_-]{2,32}$/.test(normalizeCode(value));
}

/**
 * True when a local wall-clock time is HH:MM or HH:MM:SS (24-hour). The string
 * is validated as text only; it is never parsed into a Date.
 */
export function isValidLocalTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value.trim());
}

/**
 * Parse a duration minutes field; returns undefined when invalid. Backend
 * accepts 5-480 minutes (SchedulingInputs.duration).
 */
export function parseDurationMinutes(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const number = Number(trimmed);
  if (number < 5 || number > 480) {
    return undefined;
  }
  return number;
}

/** Parse a weekday number; returns undefined when invalid. */
export function parseWeekday(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const number = Number(trimmed);
  if (number < 1 || number > 7) {
    return undefined;
  }
  return number;
}

/** Field errors for the resource creation form. */
export type ResourceErrors = Partial<Record<keyof ResourceDraft, AvailabilityMessageKey>>;

/** Maximum display name length enforced by SchedulingAdminService.MAX_NAME. */
const MAX_DISPLAY_NAME_LENGTH = 200;

/** Normalize a validated local time string (HH:MM or HH:MM:SS) to HH:MM:SS for comparison. */
function normalizeLocalTime(value: string): string {
  const trimmed = value.trim();
  return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
}

/** Validate a resource draft; returns an empty object when valid. */
export function validateResourceDraft(draft: ResourceDraft): ResourceErrors {
  const errors: ResourceErrors = {};
  if (normalizeCode(draft.facilityCode) === '') {
    errors.facilityCode = 'fieldRequired';
  } else if (!isValidCode(draft.facilityCode)) {
    errors.facilityCode = 'invalidCode';
  }
  if (normalizeCode(draft.code) === '') {
    errors.code = 'fieldRequired';
  } else if (!isValidCode(draft.code)) {
    errors.code = 'invalidCode';
  }
  const displayName = draft.displayName.trim();
  if (displayName === '') {
    errors.displayName = 'fieldRequired';
  } else if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    errors.displayName = 'displayNameTooLong';
  }
  return errors;
}

/** Field errors for the availability form. */
export type AvailabilityErrors = Partial<Record<keyof AvailabilityDraft, AvailabilityMessageKey>>;

/** Validate an availability draft; returns an empty object when valid. */
export function validateAvailabilityDraft(draft: AvailabilityDraft): AvailabilityErrors {
  const errors: AvailabilityErrors = {};
  if (normalizeCode(draft.resourceCode) === '') {
    errors.resourceCode = 'fieldRequired';
  }
  if (parseWeekday(draft.weekday) === undefined) {
    errors.weekday = 'invalidWeekday';
  }
  if (draft.startLocal.trim() === '') {
    errors.startLocal = 'fieldRequired';
  } else if (!isValidLocalTime(draft.startLocal)) {
    errors.startLocal = 'invalidLocalTime';
  }
  if (draft.endLocal.trim() === '') {
    errors.endLocal = 'fieldRequired';
  } else if (!isValidLocalTime(draft.endLocal)) {
    errors.endLocal = 'invalidLocalTime';
  }
  if (
    errors.startLocal === undefined &&
    errors.endLocal === undefined &&
    normalizeLocalTime(draft.endLocal) <= normalizeLocalTime(draft.startLocal)
  ) {
    errors.endLocal = 'invalidWindow';
  }
  return errors;
}

/** Field errors for the visit type form. */
export type VisitTypeErrors = Partial<Record<keyof VisitTypeDraft, AvailabilityMessageKey>>;

/** Validate a visit type draft; returns an empty object when valid. */
export function validateVisitTypeDraft(draft: VisitTypeDraft): VisitTypeErrors {
  const errors: VisitTypeErrors = {};
  if (normalizeCode(draft.code) === '') {
    errors.code = 'fieldRequired';
  } else if (!isValidCode(draft.code)) {
    errors.code = 'invalidCode';
  }
  if (parseDurationMinutes(draft.durationMinutes) === undefined) {
    errors.durationMinutes = 'invalidDuration';
  }
  return errors;
}

/** True when an errors object has no entries. */
export function hasErrors(errors: Record<string, unknown>): boolean {
  return Object.keys(errors).length > 0;
}
