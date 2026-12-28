/**
 * Domain types and defensive parsers for the care-unit service-profile admin
 * screen (MSG-06). The backend is authoritative; this module only maps unknown
 * JSON into typed values and rejects malformed payloads so invalid data never
 * reaches the UI.
 */

/** Approval state of a service-profile version. */
export type ProfileStatus = 'draft' | 'approved';

/** One local service window as returned by the API. */
export interface ServiceWindow {
  /** Day of week name, e.g. MONDAY. */
  day: string;
  /** Local start time (HH:MM or HH:MM:SS). */
  start: string;
  /** Local end time; not after start means the window wraps past midnight. */
  end: string;
}

/** Service hours in the unit's IANA time zone. */
export interface ServiceHours {
  /** IANA time zone identifier. */
  zone: string;
  /** Local service windows. */
  windows: ServiceWindow[];
}

/** One approved piece of localized guidance copy. */
export interface LocalizedText {
  /** Language code for the text. */
  language: string;
  /** Localized guidance text. */
  value: string;
}

/** A versioned, named-approved service profile for one care unit. */
export interface ServiceProfile {
  id: string;
  organizationId: string;
  unitId: string;
  version: number;
  status: ProfileStatus;
  hours: ServiceHours;
  responseTargetMinutes: number;
  topics: string[];
  urgentInstructions: LocalizedText[];
  queueOwner: string;
  backupCoverage: string[];
  escalationChannel: string;
  urgentChannel: string;
  downtimeChannel: string;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalNote: string | null;
  effectiveFrom: string;
  createdAt: string;
}

/** Immutable version history of one unit's service profiles. */
export interface ProfileHistory {
  versions: ServiceProfile[];
}

/** Availability projection computed from service hours at one instant. */
export interface ServiceAvailability {
  open: boolean;
  nextHandlingAt: string | null;
  timeZone: string;
}

/** Derived supervisor counters for one unit at one instant. */
export interface SupervisorSnapshot {
  organizationId: string;
  unitId: string;
  backlog: number;
  unassigned: number;
  failedNotifications: number;
  overdueResponses: number;
  generatedAt: string;
}

/** Composite data loaded by the admin screen. */
export interface UnitAdminData {
  history: ProfileHistory;
  /** Null when no effective approved profile exists yet. */
  availability: ServiceAvailability | null;
  supervisor: SupervisorSnapshot;
}

/** Editable draft for publishing a new service-profile version. */
export interface PublishProfileDraft {
  timeZone: string;
  /** One window per line in DAY|HH:MM|HH:MM format. */
  windowsText: string;
  responseTargetMinutes: string;
  queueOwner: string;
  /** Comma-separated backup coverage names. */
  backupCoverageText: string;
  escalationChannel: string;
  urgentChannel: string;
  downtimeChannel: string;
  /** Comma-separated topics. */
  topicsText: string;
  /** One instruction per line as "language|text". */
  urgentInstructionsText: string;
  effectiveFrom: string;
  expectedVersion: number | null;
}

/** Validation outcome for a publish draft. */
export type PublishDraftReason =
  | 'missing-time-zone'
  | 'missing-windows'
  | 'invalid-response-target'
  | 'missing-queue-owner'
  | 'missing-escalation'
  | 'missing-urgent-channel'
  | 'missing-downtime-channel'
  | 'missing-effective-from';

export type DraftValidation = { ok: true } | { ok: false; reason: PublishDraftReason };

/** Validation outcome for an approval action. */
export type ApproveValidation = { ok: true } | { ok: false; reason: 'missing-note' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      return null;
    }
    out.push(item);
  }
  return out;
}

function parseWindow(value: unknown): ServiceWindow | null {
  if (!isRecord(value)) {
    return null;
  }
  const day = asString(value.day);
  const start = asString(value.start);
  const end = asString(value.end);
  if (day === null || start === null || end === null) {
    return null;
  }
  return { day, start, end };
}

function parseHours(value: unknown): ServiceHours | null {
  if (!isRecord(value)) {
    return null;
  }
  const zone = asString(value.zone);
  if (zone === null || !Array.isArray(value.windows)) {
    return null;
  }
  const windows: ServiceWindow[] = [];
  for (const item of value.windows) {
    const window = parseWindow(item);
    if (window === null) {
      return null;
    }
    windows.push(window);
  }
  return { zone, windows };
}

function parseLocalizedText(value: unknown): LocalizedText | null {
  if (!isRecord(value)) {
    return null;
  }
  const language = asString(value.language);
  const text = asString(value.value);
  if (language === null || text === null) {
    return null;
  }
  return { language, value: text };
}

function parseLocalizedTexts(value: unknown): LocalizedText[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const out: LocalizedText[] = [];
  for (const item of value) {
    const parsed = parseLocalizedText(item);
    if (parsed === null) {
      return null;
    }
    out.push(parsed);
  }
  return out;
}

function parseStatus(value: unknown): ProfileStatus | null {
  return value === 'draft' || value === 'approved' ? value : null;
}

interface ProfileStrings {
  id: string;
  organizationId: string;
  unitId: string;
  queueOwner: string;
  escalationChannel: string;
  urgentChannel: string;
  downtimeChannel: string;
  createdBy: string;
  effectiveFrom: string;
  createdAt: string;
}

function parseProfileStrings(value: Record<string, unknown>): ProfileStrings | null {
  const id = asString(value.id);
  const organizationId = asString(value.organizationId);
  const unitId = asString(value.unitId);
  const queueOwner = asString(value.queueOwner);
  const escalationChannel = asString(value.escalationChannel);
  const urgentChannel = asString(value.urgentChannel);
  const downtimeChannel = asString(value.downtimeChannel);
  const createdBy = asString(value.createdBy);
  const effectiveFrom = asString(value.effectiveFrom);
  const createdAt = asString(value.createdAt);
  if (
    id === null ||
    organizationId === null ||
    unitId === null ||
    queueOwner === null ||
    escalationChannel === null ||
    urgentChannel === null ||
    downtimeChannel === null ||
    createdBy === null ||
    effectiveFrom === null ||
    createdAt === null
  ) {
    return null;
  }
  return { id, organizationId, unitId, queueOwner, escalationChannel, urgentChannel, downtimeChannel, createdBy, effectiveFrom, createdAt };
}

function parseApproval(value: Record<string, unknown>): { approvedBy: string | null; approvedAt: string | null; approvalNote: string | null } | undefined {
  const approvedBy = asNullableString(value.approvedBy);
  const approvedAt = asNullableString(value.approvedAt);
  const approvalNote = asNullableString(value.approvalNote);
  if (approvedBy === undefined || approvedAt === undefined || approvalNote === undefined) { return undefined; }
  return { approvedBy, approvedAt, approvalNote };
}

/** Parse a service profile from an unknown API payload. */
export function parseServiceProfile(value: unknown): ServiceProfile | null {
  if (!isRecord(value)) { return null; }
  const strings = parseProfileStrings(value);
  const hours = parseHours(value.hours);
  const status = parseStatus(value.status);
  const version = asNumber(value.version);
  const responseTargetMinutes = asNumber(value.responseTargetMinutes);
  const topics = asStringArray(value.topics);
  const urgentInstructions = parseLocalizedTexts(value.urgentInstructions);
  const backupCoverage = asStringArray(value.backupCoverage);
  const approval = parseApproval(value);
  if (strings === null || hours === null || status === null || version === null || responseTargetMinutes === null || topics === null || urgentInstructions === null || backupCoverage === null || approval === undefined) {
    return null;
  }
  return { ...strings, version, status, hours, responseTargetMinutes, topics, urgentInstructions, backupCoverage, ...approval };
}

/** Parse a profile history from an unknown API payload. */
export function parseProfileHistory(value: unknown): ProfileHistory | null {
  if (!isRecord(value) || !Array.isArray(value.versions)) {
    return null;
  }
  const versions: ServiceProfile[] = [];
  for (const item of value.versions) {
    const parsed = parseServiceProfile(item);
    if (parsed === null) {
      return null;
    }
    versions.push(parsed);
  }
  return { versions };
}

/** Parse a service availability projection from an unknown API payload. */
export function parseServiceAvailability(value: unknown): ServiceAvailability | null {
  if (!isRecord(value)) {
    return null;
  }
  const open = asBoolean(value.open);
  const nextHandlingAt = asNullableString(value.nextHandlingAt);
  const timeZone = asString(value.timeZone);
  if (open === null || nextHandlingAt === undefined || timeZone === null) {
    return null;
  }
  return { open, nextHandlingAt, timeZone };
}

/** Parse a supervisor snapshot from an unknown API payload. */
export function parseSupervisorSnapshot(value: unknown): SupervisorSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }
  const organizationId = asString(value.organizationId);
  const unitId = asString(value.unitId);
  const backlog = asNumber(value.backlog);
  const unassigned = asNumber(value.unassigned);
  const failedNotifications = asNumber(value.failedNotifications);
  const overdueResponses = asNumber(value.overdueResponses);
  const generatedAt = asString(value.generatedAt);
  if (
    organizationId === null ||
    unitId === null ||
    backlog === null ||
    unassigned === null ||
    failedNotifications === null ||
    overdueResponses === null ||
    generatedAt === null
  ) {
    return null;
  }
  return { organizationId, unitId, backlog, unassigned, failedNotifications, overdueResponses, generatedAt };
}

/** Split a comma-separated text field into trimmed non-empty entries. */
export function splitCommaList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Split newline-separated window lines into trimmed non-empty entries. */
export function splitWindowLines(value: string): string[] {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Parse "language|text" lines into localized instructions. Invalid lines are ignored. */
export function parseInstructionLines(value: string): LocalizedText[] {
  const out: LocalizedText[] = [];
  for (const line of value.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const separator = trimmed.indexOf('|');
    if (separator <= 0) {
      continue;
    }
    const language = trimmed.slice(0, separator).trim();
    const text = trimmed.slice(separator + 1).trim();
    if (language.length > 0 && text.length > 0) {
      out.push({ language, value: text });
    }
  }
  return out;
}

/** Format localized instructions as "language|text" lines for editing. */
export function formatInstructionLines(values: LocalizedText[]): string {
  return values.map((item) => `${item.language}|${item.value}`).join('\n');
}

/** Validate the publish draft before sending to the API. */
export function validatePublishDraft(draft: PublishProfileDraft): DraftValidation {
  if (draft.timeZone.trim().length === 0) {
    return { ok: false, reason: 'missing-time-zone' };
  }
  if (splitWindowLines(draft.windowsText).length === 0) {
    return { ok: false, reason: 'missing-windows' };
  }
  const minutes = Number(draft.responseTargetMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return { ok: false, reason: 'invalid-response-target' };
  }
  if (draft.queueOwner.trim().length === 0) {
    return { ok: false, reason: 'missing-queue-owner' };
  }
  if (draft.escalationChannel.trim().length === 0) {
    return { ok: false, reason: 'missing-escalation' };
  }
  if (draft.urgentChannel.trim().length === 0) {
    return { ok: false, reason: 'missing-urgent-channel' };
  }
  if (draft.downtimeChannel.trim().length === 0) {
    return { ok: false, reason: 'missing-downtime-channel' };
  }
  if (draft.effectiveFrom.trim().length === 0) {
    return { ok: false, reason: 'missing-effective-from' };
  }
  return { ok: true };
}

/** Validate an approval note before sending the approve command. */
export function validateApprovalNote(note: string): ApproveValidation {
  if (note.trim().length === 0) {
    return { ok: false, reason: 'missing-note' };
  }
  return { ok: true };
}

/** True when the history has no versions and there is no effective availability. */
export function isUnitAdminEmpty(data: UnitAdminData): boolean {
  return data.history.versions.length === 0 && data.availability === null;
}

/** Build an initial publish draft, optionally seeded from a profile. */
export function initialPublishDraft(profile: ServiceProfile | undefined, expectedVersion: number | null): PublishProfileDraft {
  if (profile === undefined) {
    return {
      timeZone: '',
      windowsText: '',
      responseTargetMinutes: '',
      queueOwner: '',
      backupCoverageText: '',
      escalationChannel: '',
      urgentChannel: '',
      downtimeChannel: '',
      topicsText: '',
      urgentInstructionsText: '',
      effectiveFrom: '',
      expectedVersion,
    };
  }
  return {
    timeZone: profile.hours.zone,
    windowsText: profile.hours.windows.map((window) => `${window.day}|${window.start}|${window.end}`).join('\n'),
    responseTargetMinutes: String(profile.responseTargetMinutes),
    queueOwner: profile.queueOwner,
    backupCoverageText: profile.backupCoverage.join(', '),
    escalationChannel: profile.escalationChannel,
    urgentChannel: profile.urgentChannel,
    downtimeChannel: profile.downtimeChannel,
    topicsText: profile.topics.join(', '),
    urgentInstructionsText: formatInstructionLines(profile.urgentInstructions),
    effectiveFrom: profile.effectiveFrom,
    expectedVersion,
  };
}
