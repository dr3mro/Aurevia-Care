/**
 * Pure domain helpers for scheduling administration (CLN-01, ADM-01).
 *
 * The API owns persistence and authorization; these helpers keep the web
 * boundary small by validating drafts before a command is sent and by naming
 * the fixed booking rules the published API enforces.
 */

/** Supported protected resource kinds. */
export type SchedulingResourceKind = 'clinician' | 'room';

/** Draft for creating a clinician or room resource. */
export interface ResourceDraft {
  facilityCode: string;
  kind: SchedulingResourceKind;
  code: string;
  displayName: string;
}

/** Draft for defining one visit type. */
export interface VisitTypeDraft {
  code: string;
  durationMinutes: string;
}

/** Draft for adding one weekly local availability window. */
export interface AvailabilityDraft {
  weekday: string;
  startLocal: string;
  endLocal: string;
}

/** Field names validated on the resource form. */
export type ResourceField = keyof ResourceDraft;
/** Field names validated on the visit-type form. */
export type VisitTypeField = keyof VisitTypeDraft;
/** Field names validated on the availability form. */
export type AvailabilityField = keyof AvailabilityDraft;

/** Monday-first ISO weekday options used by the weekly availability form. */
export const WEEKDAY_OPTIONS: readonly { value: number; key: WeekdayKey }[] = [
  { value: 1, key: 'weekdayMonday' },
  { value: 2, key: 'weekdayTuesday' },
  { value: 3, key: 'weekdayWednesday' },
  { value: 4, key: 'weekdayThursday' },
  { value: 5, key: 'weekdayFriday' },
  { value: 6, key: 'weekdaySaturday' },
  { value: 7, key: 'weekdaySunday' },
];

/** Message keys for weekday labels. */
export type WeekdayKey =
  | 'weekdayMonday'
  | 'weekdayTuesday'
  | 'weekdayWednesday'
  | 'weekdayThursday'
  | 'weekdayFriday'
  | 'weekdaySaturday'
  | 'weekdaySunday';

/** Validation message keys for the scheduling admin forms. */
export type SchedulingValidationKey =
  | 'errorFacilityCode'
  | 'errorResourceKind'
  | 'errorResourceCode'
  | 'errorDisplayName'
  | 'errorVisitTypeCode'
  | 'errorDurationMinutes'
  | 'errorWeekday'
  | 'errorStartLocal'
  | 'errorEndLocal'
  | 'errorWindowOrder';

/** A field-keyed validation result. */
export type FieldErrors<Field extends string> = Partial<Record<Field, SchedulingValidationKey>>;

const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Return a trimmed string, or an empty string when the value is missing.
 *
 * @param value raw form value
 * @returns trimmed value safe for validation
 */
export function normalizeCode(value: string): string {
  return value.trim();
}

/**
 * Validate a resource create draft at the UI boundary.
 *
 * @param draft form values entered by the administrator
 * @returns field-keyed validation errors; empty when the draft is valid
 */
export function validateResourceDraft(draft: ResourceDraft): FieldErrors<ResourceField> {
  const errors: FieldErrors<ResourceField> = {};
  if (!CODE_PATTERN.test(normalizeCode(draft.facilityCode))) {
    errors.facilityCode = 'errorFacilityCode';
  }
  if (draft.kind !== 'clinician' && draft.kind !== 'room') {
    errors.resourceKind = 'errorResourceKind';
  }
  if (!CODE_PATTERN.test(normalizeCode(draft.code))) {
    errors.resourceCode = 'errorResourceCode';
  }
  if (draft.displayName.trim().length < 1 || draft.displayName.length > 200) {
    errors.displayName = 'errorDisplayName';
  }
  return errors;
}

/**
 * Parse and validate a visit-type duration.
 *
 * @param value raw duration field value
 * @returns the integer duration when valid, otherwise `undefined`
 */
export function parseDurationMinutes(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 5 || parsed > 480) {
    return undefined;
  }
  return parsed;
}

/**
 * Validate a visit-type create draft.
 *
 * @param draft form values entered by the administrator
 * @returns field-keyed validation errors; empty when the draft is valid
 */
export function validateVisitTypeDraft(draft: VisitTypeDraft): FieldErrors<VisitTypeField> {
  const errors: FieldErrors<VisitTypeField> = {};
  if (!CODE_PATTERN.test(normalizeCode(draft.code))) {
    errors.visitTypeCode = 'errorVisitTypeCode';
  }
  if (parseDurationMinutes(draft.durationMinutes) === undefined) {
    errors.durationMinutes = 'errorDurationMinutes';
  }
  return errors;
}

/**
 * Parse an ISO weekday number (1=Monday ... 7=Sunday).
 *
 * @param value raw weekday field value
 * @returns the weekday number when valid, otherwise `undefined`
 */
export function parseWeekday(value: string): number | undefined {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 7) {
    return undefined;
  }
  return parsed;
}

/**
 * Return whether a local wall-clock value is in 24-hour HH:mm form.
 *
 * @param value raw time field value
 * @returns `true` when the value is a valid local wall-clock time
 */
export function isValidLocalTime(value: string): boolean {
  return LOCAL_TIME_PATTERN.test(value.trim());
}

/**
 * Compare two HH:mm values. Callers must validate them first.
 *
 * @param startLocal window start
 * @param endLocal window end
 * @returns `true` when end is later than start
 */
export function isEndAfterStart(startLocal: string, endLocal: string): boolean {
  return endLocal.trim() > startLocal.trim();
}

/**
 * Validate an availability-window draft.
 *
 * @param draft form values entered by the administrator
 * @returns field-keyed validation errors; empty when the draft is valid
 */
export function validateAvailabilityDraft(
  draft: AvailabilityDraft,
): FieldErrors<AvailabilityField> {
  const errors: FieldErrors<AvailabilityField> = {};
  const weekday = parseWeekday(draft.weekday);
  if (weekday === undefined) {
    errors.weekday = 'errorWeekday';
  }
  const startValid = isValidLocalTime(draft.startLocal);
  const endValid = isValidLocalTime(draft.endLocal);
  if (!startValid) {
    errors.startLocal = 'errorStartLocal';
  }
  if (!endValid) {
    errors.endLocal = 'errorEndLocal';
  }
  if (startValid && endValid && !isEndAfterStart(draft.startLocal, draft.endLocal)) {
    errors.endLocal = 'errorWindowOrder';
  }
  return errors;
}

/**
 * Booking rules that the published scheduling administration API enforces.
 * The UI shows them as factual guidance, not as client-only policy.
 */
export const SUPPORTED_BOOKING_RULES = [
  'ruleVisitTypeDuration',
  'ruleWeeklyWindow',
  'ruleWindowOrder',
  'ruleFacilityLocalTime',
] as const;

/** Message key for one published booking rule. */
export type BookingRuleKey = (typeof SUPPORTED_BOOKING_RULES)[number];
